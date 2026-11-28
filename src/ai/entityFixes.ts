// Fixes from the camera retest, as code a test can check. Pure (no Firebase), tested in Node.
//
//   addressEntities()  street lines ("900 Harbor Boulevard"), "City, ST 93001", a ZIP or ZIP+4 after a state or right
//                      after a street
//   addressLineRest()  once part of an address is hidden, the rest of that line: "900 Harbor [ADDRESS_3]" also hides
//                      "900 Harbor", "[ADDRESS_4], [ADDRESS_5] 93001" also hides "93001"
//   orgEntities()      employers and organisations: "Employer: ...", "work at ...", names ending in Foods, Living,
//                      Medicine, Clinic, Hospital, Inc, LLC, Group, Logistics or Freight (OCR typos allowed), and
//                      other OCR spellings of a found organisation
//   fixEntities()      better labels for what a model or rule found, without un-hiding anything that is private:
//                      BIRTH DATE only next to "birth", "DOB" or "born", otherwise DATE; percentages, scores and
//                      handle times are NUMBER, not SALARY; weekday names are not addresses; words with no digit
//                      are not IDs; "15 lbs" in a work restriction is not medical; a number cut short ("441" of
//                      "4417") is widened to the whole number.
// Tuned on Set A only. Set B is the holdout.

import { closeEnough, typoBudget, editDistance } from '../rules/fuzzy.ts'
import { hasPrivateDateCue } from '../rules/rules.ts'
import { maskPlaceholders, type Entity } from './placeholders.ts'

const escapeRegex = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// ---------------------------------------------------------------------------------------------
// Addresses

const STATES =
  'AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY'
// Two-letter codes that are also letters after a name ("M. Castellanos, MD", "Smith, PA"): a state only before a ZIP.
const CREDENTIAL_STATES = 'MD|PA'
const STREET_TYPES =
  'Street|St|Avenue|Ave|Boulevard|Blvd|Road|Rd|Drive|Dr|Lane|Ln|Court|Ct|Way|Place|Pl|Circle|Cir|Parkway|Pkwy|Highway|Hwy|Terrace|Ter|Trail|Trl|Square|Sq|Loop'
const UNIT = String.raw`(?:,?[ \t]+(?:Apt|Apartment|Suite|Ste|Unit|#)\.?[ \t]*#?[A-Za-z0-9-]+)?`
const ZIP = String.raw`\d{5}(?:-\d{4})?`
const CITY = String.raw`(?:[A-Z][\p{L}'’-]+[ \t]+){0,2}[A-Z][\p{L}'’-]+`

// "1145 Mariposa Court, Apt 2B", "7 Orchard Hill Rd", "900 Harbor Boulevard"
const STREET = new RegExp(
  String.raw`(?<![\p{L}\p{N}])\d{1,6}[A-Za-z]?[ \t]+(?:[NSEW]\.?[ \t]+)?(?:[A-Z][\p{L}'’.-]*[ \t]+){1,3}(?:${STREET_TYPES})\b\.?${UNIT}(?![\p{L}\p{N}])`,
  'gu',
)
// "Ventura, CA 93001", "Oxnard. CA 83030", "Santa Paula, CA" (a comma is needed when there is no ZIP)
const CITY_STATE_ZIP = new RegExp(String.raw`(?<![\p{L}\p{N}])${CITY}[,.]?[ \t]+(?:${STATES})[ \t]+${ZIP}(?![\p{N}-])`, 'gu')
const CITY_STATE = new RegExp(
  String.raw`(?<![\p{L}\p{N}])${CITY},[ \t]+(?!(?:${CREDENTIAL_STATES})\b)(?:${STATES})(?![\p{L}\p{N}])`,
  'gu',
)
// A ZIP right after a state code: "CA 93001", "CA 93001-1234"
const STATE_ZIP = new RegExp(String.raw`(?<![\p{L}\p{N}])(?:${STATES})[ \t]+${ZIP}(?![\p{N}-])`, 'gu')
// A ZIP right after a street: "1145 Mariposa Court, Apt 2B 93030", "12 Elm St, Ventura 93001". Only right after
// it: in a note written as one long line, a later "badge #23158" is not a ZIP.
const ZIP_AFTER_STREET = new RegExp(String.raw`^[ \t,.]*(?:${CITY}[,.]?[ \t]+)?(?:(?:${STATES})[ \t]+)?(${ZIP})(?![\p{N}-])`, 'u')

/** Street lines, city/state/ZIP, and a ZIP that sits on a street line. All as ADDRESS. */
export function addressEntities(text: string): Entity[] {
  const found: string[] = []
  for (const regex of [STREET, CITY_STATE_ZIP, CITY_STATE, STATE_ZIP]) for (const m of text.matchAll(regex)) found.push(m[0])
  for (const m of text.matchAll(STREET)) {
    const zip = ZIP_AFTER_STREET.exec(text.slice(m.index + m[0].length, m.index + m[0].length + 50))
    if (zip?.[1]) found.push(zip[1])
  }
  return [...new Set(found.map((f) => f.trim()))].map((t) => ({ text: t, category: 'ADDRESS' as const }))
}

const MONTHS_AND_DAYS =
  /^(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|january|february|march|april|june|july|august|september|october|november|december|mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun|monday|tuesday|wednesday|thursday|friday|saturday|sunday)$/i
// Capitalised words that sit next to an address but are not part of one.
const NOT_ADDRESS_WORDS = new Set([
  'am', 'pm', 'the', 'and', 'with', 'at', 'on', 'in', 'from', 'to', 'of', 'for', 'dear', 'attn', 're', 'by', 'or', 'i',
  'he', 'she', 'we', 'they', 'my', 'his', 'her', 'our', 'their', 'home', 'address', 'phone', 'email', 'call',
])

/** A word that can be part of an address line: a house number, a ZIP, a state, a unit, or a capitalised word. */
function addressWord(word: string): boolean {
  if (/^\d{1,6}[A-Za-z]?$/.test(word) || new RegExp(`^${ZIP}$`).test(word)) return true
  if (new RegExp(`^(?:${STATES})$`).test(word)) return true
  if (/^(?:Apt|Apartment|Suite|Ste|Unit|#\w+)$/.test(word)) return true
  if (!/^\p{Lu}[\p{L}'’.-]*$/u.test(word)) return false
  const bare = word.replace(/\.$/, '').toLowerCase()
  return !NOT_ADDRESS_WORDS.has(bare) && !MONTHS_AND_DAYS.test(bare)
}

const MAX_SIDE_WORDS = 4

/** The words of `gap` next to one of its ends that look like an address, as written ("900 Harbor"). */
function addressRun(gap: string, side: 'start' | 'end'): string | null {
  const words = [...gap.matchAll(/[^\s,]+/g)]
  const ordered = side === 'end' ? [...words].reverse() : words
  const taken: RegExpMatchArray[] = []
  for (const w of ordered) {
    if (taken.length >= MAX_SIDE_WORDS || !addressWord(w[0])) break
    taken.push(w)
  }
  if (taken.length === 0) return null
  const first = side === 'end' ? taken[taken.length - 1] : taken[0]
  const last = side === 'end' ? taken[0] : taken[taken.length - 1]
  return gap.slice(first.index, (last.index as number) + last[0].length)
}

/**
 * The rest of each line that already holds a hidden address: the house number and street words before it, the
 * city, state and ZIP after it. ADDRESS entities, to hide on top of what is already hidden.
 */
export function addressLineRest(redactedText: string): Entity[] {
  const found: string[] = []
  for (const line of redactedText.split('\n')) {
    if (!/\[ADDRESS_\d+\]/.test(line)) continue
    const parts = line.split(/(\[[A-Z]+(?:_[A-Z]+)*_\d+\])/)
    for (let i = 0; i < parts.length; i += 2) {
      const gap = parts[i] ?? ''
      const before = parts[i - 1]
      const after = parts[i + 1]
      const addressBefore = before !== undefined && before.startsWith('[ADDRESS_')
      const addressAfter = after !== undefined && after.startsWith('[ADDRESS_')
      if (addressAfter) {
        const run = addressRun(gap, 'end')
        if (run) found.push(run)
      }
      if (addressBefore) {
        const run = addressRun(gap, 'start')
        if (run) found.push(run)
      }
    }
  }
  return [...new Set(found)].map((t) => ({ text: t, category: 'ADDRESS' as const }))
}

// ---------------------------------------------------------------------------------------------
// Organisations

// The list from the retest, plus Hotel(s) ("Pacific Crest Hotels" in the same retest).
const ORG_SUFFIXES = ['Foods', 'Living', 'Medicine', 'Clinic', 'Hospital', 'Logistics', 'Freight', 'Group', 'Hotels', 'Hotel']
const COMPANY_MARK = /^(?:inc|llc|l\.l\.c|corp|ltd)\.?$/i
const LINK_WORDS = new Set(['the', 'a', 'an', 'of', 'at', 'with', 'for', 'from', 'to', 'in', 'on', 'and', 'or', 'by', 'my', 'our', 'her', 'his', 'their', 'your', 'is', 'was'])

/** True when `word` is an organisation suffix, allowing OCR typos (same first letter, capitalised). */
function orgSuffix(word: string): boolean {
  if (COMPANY_MARK.test(word)) return true
  if (!/^\p{Lu}/u.test(word)) return false
  const lower = word.toLowerCase()
  return ORG_SUFFIXES.some((s) => {
    const target = s.toLowerCase()
    if (target === lower) return true
    if (target[0] !== lower[0] || target.length < 5) return false
    const budget = Math.min(typoBudget(target.length), target.length >= 8 ? 2 : 1)
    return editDistance(lower, target, budget) <= budget
  })
}

const ORG_WORD = /^[\p{L}&][\p{L}\p{N}&'’.-]*$/u
const isCapital = (w: string): boolean => /^\p{Lu}/u.test(w) || /^&$/.test(w)

/** Organisation names ending in a suffix: up to 3 words before it, the first capitalised (one lowercase OCR slip allowed). */
function suffixOrgs(text: string): string[] {
  const found: string[] = []
  const masked = maskPlaceholders(text)
  let offset = 0
  for (const line of masked.split('\n')) {
    const words = [...line.matchAll(/[^\s,—–]+/g)]
    for (let i = 1; i < words.length; i++) {
      if (!orgSuffix(words[i][0].replace(/[.;:]+$/, ''))) continue
      // Walk left over up to 3 name words.
      let start = i
      let lowercase = 0
      for (let j = i - 1; j >= Math.max(0, i - 3); j--) {
        const w = words[j][0]
        if (!ORG_WORD.test(w) || LINK_WORDS.has(w.toLowerCase()) || MONTHS_AND_DAYS.test(w)) break
        if (!isCapital(w)) {
          if (lowercase > 0) break
          lowercase++
        }
        start = j
      }
      if (start === i || !isCapital(words[start][0])) continue
      // A trailing ", Inc." or "LLC" belongs to the name.
      let end = (words[i].index as number) + words[i][0].replace(/[;:]+$/, '').length
      const tail = /^,?\s*(?:inc|llc|l\.l\.c|corp|ltd)\.?(?![\p{L}])/iu.exec(line.slice(end))
      if (tail) end += tail[0].length
      let value = text.slice(offset + (words[start].index as number), offset + end).trim()
      if (!tail && !COMPANY_MARK.test(words[i][0])) value = value.replace(/[.,]+$/, '')
      found.push(value)
    }
    offset += line.length + 1
  }
  return found
}

/** "Employer: Coastline Freight, Inc.", and "work at Golden Valley Foods" / "work for Acme Logistics". */
function labelledOrgs(text: string): string[] {
  const found: string[] = []
  const masked = maskPlaceholders(text)
  for (const m of masked.matchAll(/\b(?:Employer|Company|Organi[sz]ation)\s*:[ \t]*([^\n;]{2,80})/gi)) {
    // Stop at a gap, a dash, or the next "Label:" on the same line.
    const value = (m[1] ?? '').split(/\s{2,}|\s[—–-]\s|\s+(?=\p{Lu}\p{L}*(?:\s\p{L}+){0,2}\s?:)/u)[0].replace(/[\s,]+$/, '').trim()
    if (value.length >= 3 && value.split(/\s+/).length <= 6 && /^\p{Lu}/u.test(value)) found.push(value)
  }
  // "work at X": any capitalised name. "work with / for X": only when X looks like a company, so a person
  // ("I work with Tacha Greene") is never labelled an organisation.
  for (const m of masked.matchAll(/\bwork(?:s|ed|ing)?\s+(at|for|with)\s+((?:[\p{Lu}&][\p{L}\p{N}&'’.-]*\s?){1,4})/gu)) {
    const words = (m[2] ?? '').trim().split(/\s+/).map((w) => w.replace(/[.,]+$/, ''))
    while (words.length && (LINK_WORDS.has(words[words.length - 1].toLowerCase()) || MONTHS_AND_DAYS.test(words[words.length - 1]))) words.pop()
    if (words.length === 0 || MONTHS_AND_DAYS.test(words[0])) continue
    if (m[1] !== 'at' && !orgSuffix(words[words.length - 1])) continue
    found.push(words.join(' '))
  }
  return found
}

/** Other spellings of a found organisation (OCR typos), word for word, as the names use (fuzzy.ts). */
function orgSpellings(text: string, orgs: string[]): string[] {
  const found: string[] = []
  const words = [...maskPlaceholders(text).matchAll(/[\p{L}\p{N}&'’.-]+/gu)]
  for (const org of orgs) {
    const target = org.split(/\s+/).map((w) => w.toLowerCase().replace(/[.,]$/, ''))
    if (target.length < 2) continue
    for (let i = 0; i + target.length <= words.length; i++) {
      const slice = words.slice(i, i + target.length)
      const ok = slice.every((w, k) => {
        const word = w[0].toLowerCase().replace(/[.,]$/, '')
        const t = target[k] as string
        return word === t || (word[0] === t[0] && word.length >= 4 && closeEnough(word, t))
      })
      if (!ok) continue
      const first = slice[0] as RegExpMatchArray
      const last = slice[slice.length - 1] as RegExpMatchArray
      found.push(text.slice(first.index, (last.index as number) + last[0].length).replace(/[.,]$/, ''))
    }
  }
  return found
}

/** Employers, clinics and companies, as ORGANIZATION. */
export function orgEntities(text: string): Entity[] {
  const orgs = [...new Set([...labelledOrgs(text), ...suffixOrgs(text)])].filter((o) => o.length >= 3)
  const all = [...new Set([...orgs, ...orgSpellings(text, orgs)])]
  return all.map((t) => ({ text: t, category: 'ORGANIZATION' as const }))
}

// ---------------------------------------------------------------------------------------------
// Label fixes

const BIRTH_WORD = /^(?:birth|birthday|birthdate|dob|d\.o\.b\.?|born)$/i
const NEAR_WORDS = 3

/** True when "birth", "DOB" or "born" is within about 3 words of the spot. */
function nearBirthWord(text: string, start: number, end: number): boolean {
  const before = [...text.slice(Math.max(0, start - 60), start).matchAll(/[\p{L}.]+/gu)].slice(-NEAR_WORDS)
  const after = [...text.slice(end, end + 60).matchAll(/[\p{L}.]+/gu)].slice(0, NEAR_WORDS)
  return [...before, ...after].some((w) => BIRTH_WORD.test(w[0].replace(/[.:]+$/, '').replace(/^d\.o\.b$/i, 'dob')))
}

/** Every place `value` sits in `text`, ignoring case (outside placeholders). */
function spots(text: string, value: string): Array<{ start: number; end: number }> {
  const masked = maskPlaceholders(text)
  return [...masked.matchAll(new RegExp(escapeRegex(value), 'gi'))].map((m) => ({ start: m.index, end: m.index + m[0].length }))
}

/** BIRTH DATE (DATE_OF_BIRTH) when a birth word is close, otherwise DATE. Used by the date rules too. */
export function dateCategory(text: string, value: string): 'DATE_OF_BIRTH' | 'DATE' {
  return spots(text, value).some((s) => nearBirthWord(text, s.start, s.end)) ? 'DATE_OF_BIRTH' : 'DATE'
}

const HAS_YEAR = /\b(?:19|20)\d{2}\b/
const IS_AGE = /\b\d{1,3}\s*[-\s]?(?:years?|yrs?)\b|\baged?\s*\d{1,3}\b/i

/** What a model's DATE_OF_BIRTH answer really is: a birth date, another date, or nothing private (an event date). */
function fixDate(text: string, value: string): Entity['category'] | null {
  if (IS_AGE.test(value)) return 'DATE_OF_BIRTH'
  if (dateCategory(text, value) === 'DATE_OF_BIRTH') return 'DATE_OF_BIRTH'
  if (HAS_YEAR.test(value)) return 'DATE'
  // "Oct 3" with no year and no birth word: only private next to a cue (hired, leave, appointment...).
  return spots(text, value).some((s) => hasPrivateDateCue(text, s.start, s.end)) ? 'DATE' : null
}

const MONEY_SHAPE =
  /[$₱€£₹₦¥₩₫]|\b(?:USD|PHP|EUR|GBP|INR|NGN|JPY|KRW|CAD|AUD|SGD|MXN|BRL|ZAR|AED|VND|CNY)\b|\d\s?[kKmM]\b|lakh|crore|million|\b(?:a|an|per)\s(?:year|month|hour|week)\b|\/\s?(?:hr|hour|yr|year|mo|month)\b|dollars?/i
const PAY_WORD = /^(?:pay|paid|pays|salary|salaries|wage|wages|hourly)$/i
const TIME_OR_SCORE = /%|\bpercent\b|\b(?:minutes?|mins?|seconds?|secs?|points?|pts|score|rating)\b/i

/** True when "pay", "salary", "wage" or "per hour" is within about 4 words of the spot. */
function nearPayWord(text: string, start: number, end: number): boolean {
  const before = [...text.slice(Math.max(0, start - 50), start).matchAll(/\p{L}+/gu)].slice(-4)
  const after = [...text.slice(end, end + 40).matchAll(/\p{L}+/gu)].slice(0, 4)
  const words = [...before, ...after].map((w) => w[0])
  return words.some((w) => PAY_WORD.test(w)) || /\bper\s+hour\b/i.test(text.slice(end, end + 12))
}

/** SALARY only for money: a currency sign, a pay-shaped amount, or a pay word close by. Percentages and times never. */
function fixSalary(text: string, value: string): Entity['category'] {
  if (TIME_OR_SCORE.test(value) && !/\bper\s+hour\b/i.test(value)) return 'NUMBER'
  if (MONEY_SHAPE.test(value)) return 'SALARY'
  return spots(text, value).some((s) => nearPayWord(text, s.start, s.end)) ? 'SALARY' : 'NUMBER'
}

const WEEKDAY = /^(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)\.?$|^(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)$/i
const WEIGHT_LIMIT =
  /^(?:(?:no\s+)?(?:lifting|lift|carrying|carry)\s+(?:over|more than|above|up to|under)\s+)?(?:\d+(?:\.\d+)?\s*)?(?:lbs?|pounds?|kgs?|kilograms?)\.?$/i

/**
 * A number or ID cut short by a model ("441" of "4417", "ER-2026" of "ER-2026-0147"): the whole token as written,
 * every "-0147" part and letter prefix included, or null if there is nothing to widen.
 */
function widenNumber(text: string, value: string): string | null {
  const startsDigit = /^\p{N}/u.test(value)
  const endsDigit = /\p{N}$/u.test(value)
  if (!startsDigit && !endsDigit) return null
  const digit = (i: number): boolean => /\p{N}/u.test(text[i] ?? '')
  for (const s of spots(text, value)) {
    let { start, end } = s
    if (endsDigit) {
      for (;;) {
        while (digit(end)) end++
        if (text[end] === '-' && digit(end + 1)) end++
        else break
      }
    }
    if (startsDigit) {
      for (;;) {
        while (start > 0 && digit(start - 1)) start--
        // "2026-0147" of "ER-2026-0147": take the "ER-" too.
        if (text[start - 1] === '-' && /[\p{L}\p{N}]/u.test(text[start - 2] ?? '')) {
          start--
          while (start > 0 && /[\p{L}]/u.test(text[start - 1] ?? '')) start--
          if (!digit(start - 1)) break
        } else break
      }
    }
    if (start !== s.start || end !== s.end) return text.slice(start, end)
  }
  return null
}

/**
 * Better labels for what a model or a rule found in `text`. Never un-hides a private detail: it only changes the
 * label, widens a number cut short, or drops what is not private (a weekday, an everyday object called an ID, a
 * weight limit called medical, an event date with no year).
 */
export function fixEntities(text: string, entities: Entity[]): Entity[] {
  return entities.flatMap((entity): Entity[] => {
    const value = entity.text.trim()
    let category: Entity['category'] | null = entity.category
    if (category === 'DATE_OF_BIRTH') category = fixDate(text, value)
    else if (category === 'SALARY') category = fixSalary(text, value)
    else if (category === 'ADDRESS' && WEEKDAY.test(value)) category = null
    else if ((category === 'EMPLOYEE_ID' || category === 'OTHER_ID') && !/\p{N}/u.test(value)) category = null
    else if (category === 'MEDICAL' && WEIGHT_LIMIT.test(value)) category = null
    if (category === null) return []
    // A company Nano filed as a team, a place or a role ("Coastline Freight, Inc." as TEAM).
    if (category === 'DEPARTMENT' || category === 'ADDRESS' || category === 'ROLE') {
      const last = value.split(/[\s,]+/).filter(Boolean).pop() ?? ''
      if (value.includes(' ') && orgSuffix(last.replace(/[.;:]+$/, ''))) category = 'ORGANIZATION'
    }
    const widened = category === 'PERSON' ? null : widenNumber(text, value)
    return widened ? [{ text: widened, category }, { text: value, category }] : [{ text: value, category }]
  })
}
