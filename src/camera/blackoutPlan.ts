// Where to paint the black boxes on a scanned page, and the whole blackout flow with its parts passed in.
// Pure (no Firebase, no DOM), so it runs under `node --test`. blackout.ts plugs in the real redact() and canvas.
//
// Fail closed, everywhere:
// - Redaction blocked            -> status "blocked", nothing is painted, no text is returned.
// - Hidden text found in the words (exact, or with OCR look-alikes such as 0/O and 1/l, across line breaks)
//                                -> those words are painted over.
// - Found in the OCR text but not in the words -> its whole line is painted over, and the page needs review. The line
//   is matched to the words by its content, not its number (in tables the two numberings drift apart).
// - Not found anywhere, or a word box lies outside the image -> "blocked": we can't say where it is.
// - Words read with low confidence (under 60 by default) are flagged for review (their boxes only, never their text).
// - After painting, the copy is read again (recheck.ts): a hidden detail still readable is covered too, up to 2
//   rounds, and anything left after that blocks the page.
// - More than 15% of the words read with low confidence -> the copy is still made, but marked `unclear`: private
//   details in garbled words can't be found, so the screen warns that it may have missed some and is risky to use.
//   (The live preview just says it's too hard to read.)
//
// What may leave the laptop: only `redactedText` (placeholders, no real values). Never the image, never the boxes'
// words: a box carries a category and a position, nothing else.

import { categoryOfPrefix, type Category } from '../ai/placeholders.ts'
import { editDistance } from '../rules/fuzzy.ts'
import type { OcrResult, OcrWord } from './ocr.ts'
import type { RecheckResult } from './recheck.ts'

/** A rectangle in the image's own pixels. */
export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

/**
 * How a box was placed: "word" (the hidden text lines up with whole words), "partial" (it sits inside a longer
 * word, so the whole word is covered), "line" (found only in the OCR text, so its whole line is covered).
 */
export type BoxSource = 'word' | 'partial' | 'line' | 'recheck'

/** One black box. Never holds the hidden text. */
export interface BlackoutBox extends Rect {
  category: Category
  source: BoxSource
  /**
   * Which hidden detail the box covers: its placeholder ("[EMPLOYEE_1]"), never the text. A detail can take several
   * boxes (every mention, every line), so the screens count details by this, not by boxes.
   */
  detail?: string
}

/** The parts of a redaction result this file reads (RedactionResult in src/ai/redact.ts has them all). */
export interface RedactionLike {
  status: 'ok' | 'blocked'
  redactedText: string
  map: { originals: Record<string, string>; lookup: Record<string, string> }
  leaks: readonly unknown[]
  engine: string
  needsCarefulReview: boolean
}

export interface PlanOptions {
  /** Extra pixels around each box. Default 4. */
  padding?: number
  /** Words below this OCR confidence (0–100) are flagged for review. Default 60. */
  minConfidence?: number
  /** Share of low-confidence words (0–1) above which the page is too hard to read safely. Default 0.15. */
  maxUnclearShare?: number
}

export interface Plan {
  boxes: BlackoutBox[]
  /** Low-confidence words, padded like the boxes. Positions only. */
  review: Rect[]
  /** Hidden strings that could not be placed anywhere (a count is enough: the strings stay here). */
  unplaced: number
  /** Word boxes that are not inside the image (the OCR and the image don't match). */
  outside: number
}

export const DEFAULT_PADDING = 4
export const DEFAULT_MIN_CONFIDENCE = 60
export const DEFAULT_MAX_UNCLEAR_SHARE = 0.15

/** How many words were read with low confidence, and what share of all words that is (1 when there are none). */
export function unclearWords(words: readonly OcrWord[], minConfidence = DEFAULT_MIN_CONFIDENCE): { count: number; share: number } {
  const count = words.filter((word) => word.confidence < minConfidence).length
  return { count, share: words.length === 0 ? 1 : count / words.length }
}

// ---------------------------------------------------------------------------------------------
// Matching text against OCR words

// Characters OCR mixes up, folded to one form on both sides, so "J0rdan" matches "Jordan" and "Ke1ly" matches "Kelly".
const LOOK_ALIKES: Record<string, string> = { '0': 'o', '1': 'l', i: 'l', '|': 'l', '!': 'l', '5': 's' }

/** Lower case, look-alikes folded, everything but letters and digits dropped. "Mar1a-José," -> "marlajosé". */
export function matchKey(text: string): string {
  let out = ''
  for (const ch of text.toLowerCase()) {
    const folded = LOOK_ALIKES[ch] ?? ch
    if (/[\p{L}\p{N}]/u.test(folded)) out += folded
  }
  return out
}

/** All the words' keys glued into one string (so line breaks and hyphenation don't matter), with who owns each char. */
interface Stream {
  text: string
  owner: number[]
  starts: Set<number>
  ends: Set<number>
}

function buildStream(words: readonly OcrWord[]): Stream {
  let text = ''
  const owner: number[] = []
  const starts = new Set<number>()
  const ends = new Set<number>()
  words.forEach((word, index) => {
    const key = matchKey(word.text)
    if (key === '') return
    starts.add(text.length)
    text += key
    for (let i = 0; i < key.length; i++) owner.push(index)
    ends.add(text.length)
  })
  return { text, owner, starts, ends }
}

/**
 * Every place `key` appears among the words, as the word indexes it covers. An appearance counts when at least one
 * end lines up with a word edge ("Maria" in "Maria's" counts; "ana" inside "banana" does not). Keys shorter than
 * 3 characters must line up at both ends, or they would match half the page.
 */
function findInWords(stream: Stream, key: string): Array<{ words: number[]; source: 'word' | 'partial' }> {
  const found: Array<{ words: number[]; source: 'word' | 'partial' }> = []
  if (key === '') return found
  for (let at = stream.text.indexOf(key); at !== -1; at = stream.text.indexOf(key, at + 1)) {
    const end = at + key.length
    const startOk = stream.starts.has(at)
    const endOk = stream.ends.has(end)
    if (!(startOk && endOk) && (key.length < 3 || !(startOk || endOk))) continue
    const words = [...new Set(stream.owner.slice(at, end))]
    found.push({ words, source: startOk && endOk ? 'word' : 'partial' })
  }
  return found
}

/**
 * The word lines (OcrWord.line) holding `key` in the OCR text. Each matching text line is matched to the word line
 * whose words read most like it, never by its position: in tables Tesseract's text and its word lines are numbered
 * differently, and going by position put boxes one or two rows too low. A text line no word line resembles (more than
 * half different) is skipped, so the caller blocks the page instead of guessing.
 */
export function findInLines(ocrText: string, words: readonly OcrWord[], key: string): number[] {
  if (key === '') return []
  const wordLines = new Map<number, string>()
  for (const word of words) wordLines.set(word.line, (wordLines.get(word.line) ?? '') + matchKey(word.text))
  const found = new Set<number>()
  for (const line of ocrText.split('\n')) {
    const lineKey = matchKey(line)
    if (lineKey === '' || !lineKey.includes(key)) continue
    let best: { line: number; distance: number } | null = null
    for (const [number, wordKey] of wordLines) {
      const limit = Math.floor(Math.max(lineKey.length, wordKey.length) / 2)
      const distance = editDistance(lineKey, wordKey, limit)
      if (distance <= limit && (best === null || distance < best.distance)) best = { line: number, distance }
    }
    if (best) found.add(best.line)
  }
  return [...found]
}

// ---------------------------------------------------------------------------------------------
// Boxes

/** "[EMPLOYEE_2]" -> PERSON. Uses the app's own prefix table (placeholders.ts), so a new kind of detail is never mislabelled. */
export function categoryOf(placeholder: string): Category {
  return categoryOfPrefix(placeholder.slice(1, placeholder.lastIndexOf('_'))) ?? 'OTHER_ID'
}

function clampRect(rect: Rect, size: { width: number; height: number }): Rect {
  const x0 = Math.max(0, Math.floor(rect.x))
  const y0 = Math.max(0, Math.floor(rect.y))
  const x1 = Math.min(size.width, Math.ceil(rect.x + rect.width))
  const y1 = Math.min(size.height, Math.ceil(rect.y + rect.height))
  return { x: x0, y: y0, width: Math.max(0, x1 - x0), height: Math.max(0, y1 - y0) }
}

/** One padded box per line around the given words (so the gap between "Maria" and "Santos" is covered too). */
export function boxesAround(words: readonly OcrWord[], padding: number, size: { width: number; height: number }): Rect[] {
  const byLine = new Map<number, OcrWord[]>()
  for (const word of words) byLine.set(word.line, [...(byLine.get(word.line) ?? []), word])
  return [...byLine.values()].map((line) => {
    const x0 = Math.min(...line.map((w) => w.x)) - padding
    const y0 = Math.min(...line.map((w) => w.y)) - padding
    const x1 = Math.max(...line.map((w) => w.x + w.w)) + padding
    const y1 = Math.max(...line.map((w) => w.y + w.h)) + padding
    return clampRect({ x: x0, y: y0, width: x1 - x0, height: y1 - y0 }, size)
  })
}

function inside(word: OcrWord, size: { width: number; height: number }): boolean {
  return word.w > 0 && word.h > 0 && word.x >= 0 && word.y >= 0 && word.x + word.w <= size.width && word.y + word.h <= size.height
}

/**
 * Decides every black box for one page: each string the redaction hid (full values and name parts, every time it
 * appears) is matched to the OCR words. See the top of this file for what happens when that fails.
 */
export function planBlackout(
  ocr: OcrResult,
  hidden: Readonly<Record<string, string>>,
  size: { width: number; height: number },
  options: PlanOptions = {},
): Plan {
  const padding = options.padding ?? DEFAULT_PADDING
  const minConfidence = options.minConfidence ?? DEFAULT_MIN_CONFIDENCE
  const stream = buildStream(ocr.words)
  const boxes: BlackoutBox[] = []
  let unplaced = 0

  // A box already inside another one (a name part inside the full name's box) adds nothing, so it is skipped.
  const within = (a: Rect, b: Rect) => a.x >= b.x && a.y >= b.y && a.x + a.width <= b.x + b.width && a.y + a.height <= b.y + b.height
  const add = (rects: Rect[], category: Category, source: BoxSource, detail: string) => {
    for (const rect of rects) {
      if (rect.width === 0 || rect.height === 0 || boxes.some((box) => within(rect, box))) continue
      boxes.push({ ...rect, category, source, detail })
    }
  }

  // Longest first, so a full name's box is made before its parts' (the parts then add nothing new).
  const entries = Object.entries(hidden).sort((a, b) => b[0].length - a[0].length)
  for (const [text, placeholder] of entries) {
    const key = matchKey(text)
    const category = categoryOf(placeholder)
    const matches = findInWords(stream, key)
    if (matches.length > 0) {
      for (const match of matches) {
        add(boxesAround(match.words.map((i) => ocr.words[i]).filter((w) => w !== undefined), padding, size), category, match.source, placeholder)
      }
      continue
    }
    const lines = findInLines(ocr.text, ocr.words, key)
    const lineWords = ocr.words.filter((word) => lines.includes(word.line))
    if (lineWords.length === 0) {
      unplaced += 1
      continue
    }
    add(boxesAround(lineWords, padding, size), category, 'line', placeholder)
  }

  const review = ocr.words
    .filter((word) => word.confidence < minConfidence)
    .flatMap((word) => boxesAround([word], padding, size))
  const outside = ocr.words.filter((word) => !inside(word, size)).length
  return { boxes, review, unplaced, outside }
}

// ---------------------------------------------------------------------------------------------
// The whole flow, with redaction and painting passed in

/** An opened page image: its size, and a way to paint a black-boxed COPY of it (the original is never changed). */
export interface OpenedImage<Canvas> {
  width: number
  height: number
  paint(rects: readonly Rect[]): Promise<{ blob: Blob; canvas: Canvas }>
}

export interface BlackoutParts<Image, Canvas> {
  /** On-device redaction of the OCR text. */
  redact(text: string): Promise<RedactionLike>
  open(image: Image): Promise<OpenedImage<Canvas>>
  /**
   * Reads the painted copy again and covers any hidden detail still readable (recheck.ts). Gets the redaction's map
   * (memory only). Left out, no recheck runs.
   */
  recheck?(canvas: Canvas, map: RedactionLike['map'], size: { width: number; height: number }): Promise<RecheckResult<Canvas>>
}

export type BlockedReason =
  /** Redaction found details it couldn't hide. */
  | 'redaction-blocked'
  /** A hidden detail couldn't be found on the page, so we don't know where to paint. */
  | 'unplaced'
  /** The OCR boxes don't fit this image, so the boxes would land in the wrong place. */
  | 'image-mismatch'
  /** Reading the blacked-out copy again still found a hidden detail after the fixes. */
  | 'recheck-failed'

export type BlackoutResult<Canvas> =
  | {
      status: 'ok'
      /** The blacked-out copy as a PNG. Stays on this laptop: never send it anywhere. */
      blob: Blob
      /** The same copy as a canvas (the scan screen and pagesToPdf() use canvases). */
      canvas: Canvas
      /** The OCR text with placeholders. The only thing from a scan that may go to the cloud. */
      redactedText: string
      boxes: BlackoutBox[]
      /** Low-confidence words to look at before trusting the result. */
      review: Rect[]
      /** True when a person should check the page: low-confidence words, a whole-line box, or a weaker engine. */
      needsReview: boolean
      /**
       * More than the limit of words (15%) were read with low confidence: details in them may have been missed, so
       * this copy is risky to share or draft from. The screen must say so.
       */
      unclear: boolean
      engine: string
      /** The photo recheck: how many missed details it covered. Null when no recheck ran. */
      recheck: { fixed: number } | null
    }
  | {
      status: 'blocked'
      reason: BlockedReason
      /** Counts only, safe to show: how many leaks, unplaced details or misfit boxes. */
      count: number
      engine: string
    }

/**
 * The text to redact: the OCR text (or the words joined by line when the text is missing), with OCR's stray spaces
 * around "@" closed up, so "jordan.example @example.com" is still seen as an email. Matching to the words ignores
 * spaces, so the boxes still line up.
 */
export function ocrText(ocr: OcrResult): string {
  let text = ocr.text
  if (text.trim() === '') {
    const lines: string[][] = []
    for (const word of ocr.words) (lines[word.line] ??= []).push(word.text)
    text = lines.map((line) => (line ?? []).join(' ')).join('\n')
  }
  return text.replace(/(?<=[\p{L}\p{N}._%+-])[ \t]*@[ \t]*(?=[\p{L}\p{N}])/gu, '@')
}

export async function runBlackout<Image, Canvas>(
  image: Image,
  ocr: OcrResult,
  parts: BlackoutParts<Image, Canvas>,
  options: PlanOptions = {},
): Promise<BlackoutResult<Canvas>> {
  const unclear = unclearWords(ocr.words, options.minConfidence).share > (options.maxUnclearShare ?? DEFAULT_MAX_UNCLEAR_SHARE)
  const text = ocrText(ocr)
  const redaction = await parts.redact(text)
  if (redaction.status !== 'ok') {
    return { status: 'blocked', reason: 'redaction-blocked', count: redaction.leaks.length, engine: redaction.engine }
  }

  const opened = await parts.open(image)
  const plan = planBlackout({ text, words: ocr.words }, redaction.map.lookup, opened, options)
  if (plan.outside > 0) return { status: 'blocked', reason: 'image-mismatch', count: plan.outside, engine: redaction.engine }
  if (plan.unplaced > 0) return { status: 'blocked', reason: 'unplaced', count: plan.unplaced, engine: redaction.engine }

  let { blob, canvas } = await opened.paint(plan.boxes)
  const boxes: BlackoutBox[] = [...plan.boxes]
  let recheck: { fixed: number } | null = null
  if (parts.recheck) {
    const checked = await parts.recheck(canvas, redaction.map, opened)
    if (checked.status === 'blocked') return { status: 'blocked', reason: 'recheck-failed', count: checked.left, engine: redaction.engine }
    canvas = checked.canvas
    if (checked.blob) blob = checked.blob
    boxes.push(...checked.boxes.map((box) => ({ ...box, source: 'recheck' as const })))
    recheck = { fixed: checked.fixed }
  }
  return {
    status: 'ok',
    blob,
    canvas,
    redactedText: redaction.redactedText,
    boxes,
    review: plan.review,
    needsReview:
      unclear || plan.review.length > 0 || boxes.some((box) => box.source === 'line' || box.source === 'recheck') || redaction.needsCarefulReview,
    unclear,
    engine: redaction.engine,
    recheck,
  }
}

// ---------------------------------------------------------------------------------------------
// Live camera preview: blur all the text

/** Extra padding around the live blur, because the camera moves between looks. */
export const LIVE_PADDING = 10

/** Fewer real-looking words than this, and the live preview treats the frame as having no text. */
export const LIVE_MIN_WORDS = 3

/**
 * A word the live preview believes is text: read with confidence, with at least two letters or digits. OCR finds
 * junk "words" in faces, hair and backgrounds, always at low confidence; they must not pull the blur onto a person.
 */
export function isRealWord(word: OcrWord, minConfidence = DEFAULT_MIN_CONFIDENCE): boolean {
  return word.confidence >= minConfidence && /[\p{L}\p{N}].*[\p{L}\p{N}]/u.test(word.text)
}

/**
 * For the live preview: one padded box per line of real text (see isRealWord), or none when fewer than
 * LIVE_MIN_WORDS real words were found. Nothing is redacted while aiming, so nothing private can show and there is
 * nothing to miss; the photo then gets the full check and only the private details stay hidden.
 */
export function textLines(ocr: OcrResult, size: { width: number; height: number }, padding = LIVE_PADDING): Rect[] {
  const words = ocr.words.filter((word) => isRealWord(word))
  if (words.length < LIVE_MIN_WORDS) return []
  return boxesAround(words, padding, size).filter((rect) => rect.width > 0 && rect.height > 0)
}
