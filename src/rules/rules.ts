// Fixed leak checks that run on text AFTER the model has redacted it.
// No model is trusted alone: if anything here still matches, the text is not safe to send.
// Shared by the app and the eval page. Pure functions only (no Firebase), so tests run in Node.
// One setting changes what counts as a leak: redact_salary=false (Remote Config, see policy.ts)
// lets pay amounts stay visible. Everything else is always checked.

import { getPolicy } from '../policy.ts'

export type LeakCategory =
  | 'SSN'
  | 'EMAIL'
  | 'PHONE'
  | 'DATE'
  | 'SALARY'
  | 'AGE'
  | 'EMPLOYEE_ID'
  | 'INDIRECT'
  | 'KNOWN'

export interface Leak {
  category: LeakCategory
  text: string
}

// Words for people, used to spot phrases that single someone out.
const PEOPLE =
  '(?:woman|women|man|men|person|people|employee|worker|staff(?:er)?|member|lady|girl|guy|' +
  'mother|mom|father|dad|parent|veteran|hire|nurse|driver|engineer|developer|manager|' +
  'supervisor|associate|technician|agent|intern|contractor|cashier|teacher|doctor|immigrant)'

// Indirect identifiers: "the only woman on the night warehouse crew",
// "the only Filipino nurse in the ICU", "the youngest engineer".
// A match that already contains a placeholder ("the only woman on [DEPT_1]") is skipped,
// because the cloud can't tell who that is without the hidden part.
const INDIRECT = new RegExp(
  `\\b(?:the|a|an)\\s+(?:only|sole|lone|youngest|oldest|newest)\\s+(?:[\\p{L}-]+\\s+){0,3}?${PEOPLE}\\b` +
    `(?:\\s+(?:on|in|at|from|of|with|who)\\s+[^.,;:()!?\\n]{2,60})?`,
  'giu',
)

// Patterns for identifiers that have a fixed shape. Placeholders like [SALARY_1] never match.
const PATTERNS: Array<{ category: LeakCategory; regex: RegExp }> = [
  { category: 'INDIRECT', regex: INDIRECT },
  // 123-45-6789 or 123 45 6789
  { category: 'SSN', regex: /\b\d{3}[- ]\d{2}[- ]\d{4}\b/g },
  { category: 'EMAIL', regex: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g },
  // (555) 201-7788, 555-201-7788, 555.201.7788, +1 555 201 7788, +63 917 123 4567. OCR drops a bracket and glues
  // the number to the word before it, so "phone805) 555-0163" and "(805)555-0163" count too. Never inside a longer
  // run of digits.
  {
    category: 'PHONE',
    regex: /(?:\+\d{1,3}[\s.-]?)?(?<!\d)\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}(?!\d)/g,
  },
  // Dates are NOT here: see findDates() below. They are hidden by default, but a person can keep one visible
  // (an incident date in a timeline), so they never block a send.
  // $68,500  $68.5k  $85000/yr  USD 70,000  PHP 45,000  ₱45,000  ₹6 lakh  ₦420,000  INR 7 lakh
  {
    category: 'SALARY',
    regex: new RegExp(
      `(?:[$₱€£₹₦¥₩₫]\\s?|\\b(?:USD|PHP|EUR|GBP|INR|NGN|JPY|KRW|CAD|AUD|SGD|MXN|BRL|ZAR|AED|VND|CNY)\\s?)` +
        `\\d[\\d,]*(?:\\.\\d+)?(?:\\s?(?:[kKmM]\\b|lakhs?\\b|crores?\\b|million\\b))?`,
      'g',
    ),
  },
  // Pay written without a currency sign: "62k", "131.5k", "72,000 a year", "24.50 an hour", "85k/yr".
  // A bare "62k" is money in HR notes far more often than anything else. Skipped right after a currency
  // sign, so "$68,500 a year" is one leak (the pattern above), not two.
  {
    category: 'SALARY',
    regex: /(?<![$₱€£₹₦¥₩₫]\s?)(?<![\d.,])\b(?:\d{2,3}(?:\.\d{1,2})?[kK]\b(?:\s?\/\s?(?:yr|year|mo|month))?|\d{1,3}(?:,\d{3})+(?:\.\d{2})?\s(?:a|an|per)\s(?:year|month|hour|week)\b|\d{1,3}(?:\.\d{2})?\s?(?:\/\s?(?:hr|hour)|(?:an|per)\s(?:hour))\b)/g,
  },
  // Ages: "aged 36", "age 52", "23 years old", "a 41-year-old". Age is a protected trait (ADEA).
  {
    category: 'AGE',
    regex: /\b(?:aged?\s+\d{1,2}|\d{1,2}[\s-]years?[\s-]old)\b/gi,
  },
  // EMP-40912, EID 55120, ID#88231, E10293, ID-2026-0147 (the whole number, every "-0147" part included)
  { category: 'EMPLOYEE_ID', regex: /\b(?:EMP|EID|ID|E)[-#: ]?\d{4,}(?:-\d{2,6})*\b/gi },
  // Letter-prefixed IDs: BSL-5560, PCH-30981, SR-11407, #NG-77304, and case numbers with a suffix: ER-2026-0147,
  // INV-2026-0089, Lv-2026-0312 (OCR may lower a capital). Hidden whole: a partial ID ("ER-2026" of "ER-2026-0147")
  // would leave the rest visible. Starts with a capital and needs 4+ digits, so "a 60-day PIP" and "Mon" stay; a
  // month ("Oct-2026") is not an ID.
  {
    category: 'EMPLOYEE_ID',
    regex: /(?<![\p{L}\p{N}#])#?(?!(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)-)[A-Z][A-Za-z]{1,3}-\d{4,6}(?:-\d{2,6})*(?![\p{N}])/gu,
  },
]

// ---------------------------------------------------------------------------------------------
// Dates: birth dates, hire dates, leave dates, appointment dates, in any common way of writing them.
//
// They are found here so they are HIDDEN by default and listed in "Check private details", where the person can un-hide
// the ones they need. That is why they are not leaks (findLeaks never reports them): a kept date must not block
// the send. Three kinds:
//   full      always hidden: 03/14/1988, 3/14/88, 1988-03-14, March 14, 1988, 14 March 1988, March 2021
//   partial   "Oct 3", "3 Oct", "3/14": hidden ONLY next to a word that makes it private (born, hired, leave,
//             appointment, surgery...), because plain event dates make a case timeline readable
//   a year    "born in 1988", "hired in 2019": just the year is hidden
// Month names need a capital letter, so "may 3 people" is not a date.

const MONTH = '(?:(?:Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec)\\.?|January|February|March|April|May|June|July|August|September|October|November|December)(?![\\p{L}])'
const DAY = '\\d{1,2}(?:st|nd|rd|th)?'
const YEAR = '(?:19|20)\\d{2}'

const FULL_DATES: RegExp[] = [
  new RegExp(`(?<![\\d/.-])\\d{1,2}[/.-]\\d{1,2}[/.-]${YEAR}(?![\\d/])`, 'gu'),
  new RegExp(`(?<![\\d/.-])${YEAR}-\\d{1,2}-\\d{1,2}(?![\\d/])`, 'gu'),
  /(?<![\d/.-])\d{1,2}\/\d{1,2}\/\d{2}(?![\d/])/gu,
  new RegExp(`(?<![\\p{L}\\d])${MONTH}\\s+${DAY},?\\s+${YEAR}(?!\\d)`, 'gu'),
  new RegExp(`(?<![\\p{L}\\d])${DAY}\\s+(?:of\\s+)?${MONTH},?\\s+${YEAR}(?!\\d)`, 'gu'),
  new RegExp(`(?<![\\p{L}\\d])${MONTH},?\\s+${YEAR}(?!\\d)`, 'gu'),
]

const PARTIAL_DATES: RegExp[] = [
  new RegExp(`(?<![\\p{L}\\d])${MONTH}\\s+${DAY}(?!\\d|,?\\s+${YEAR})`, 'gu'),
  new RegExp(`(?<![\\p{L}\\d])${DAY}\\s+(?:of\\s+)?${MONTH}(?!\\s*,?\\s*${YEAR})`, 'gu'),
  /(?<![\d/.-])\d{1,2}\/\d{1,2}(?![\d/])/gu,
]

// Words that make a date about a person's own life, not about an event in the case.
const DATE_CUE =
  /\b(?:born|birth(?:day|date)?|dob|hired|hire date|start(?:ed|ing)? date|started|joined|since|leave|fmla|maternity|paternity|appointment|appt|surgery|procedure|diagnos\w*|treatment|doctor|clinic|hospital|discharged?|return(?:ed|s|ing)? to work|last day|resign\w*|medical)\b/i

const YEAR_AFTER_CUE = new RegExp(`\\b(?:born|hired|joined|started|began|since)\\s+(?:in\\s+|on\\s+)?(${YEAR})(?!\\d)`, 'giu')

/** The text just before and after a spot, kept to the same sentence, to look for a cue word. */
function nearby(text: string, start: number, end: number): string {
  const before = text.slice(Math.max(0, start - 90), start)
  const edge = Math.max(before.lastIndexOf('. '), before.lastIndexOf('\n'))
  const after = text.slice(end, end + 30)
  const stop = after.search(/[.\n]/)
  return `${edge >= 0 ? before.slice(edge + 1) : before} ${stop >= 0 ? after.slice(0, stop) : after}`
}

/** True when a word near this spot (same sentence) makes a date private: born, hired, leave, appointment... */
export function hasPrivateDateCue(text: string, start: number, end: number): boolean {
  return DATE_CUE.test(nearby(text, start, end))
}

/** Every date in `text` that should be hidden by default (see above). Longest match wins where two overlap. */
export function findDates(text: string): string[] {
  const found: Array<{ start: number; end: number; value: string }> = []
  const add = (start: number, value: string) => found.push({ start, end: start + value.length, value })
  for (const regex of FULL_DATES) for (const m of text.matchAll(regex)) add(m.index, m[0])
  for (const regex of PARTIAL_DATES) {
    for (const m of text.matchAll(regex)) {
      if (DATE_CUE.test(nearby(text, m.index, m.index + m[0].length))) add(m.index, m[0])
    }
  }
  for (const m of text.matchAll(YEAR_AFTER_CUE)) {
    const year = m[1] ?? ''
    add(m.index + m[0].length - year.length, year)
  }
  found.sort((a, b) => b.end - b.start - (a.end - a.start) || a.start - b.start)
  const kept: typeof found = []
  for (const item of found) if (!kept.some((k) => item.start < k.end && item.end > k.start)) kept.push(item)
  return [...new Set(kept.sort((a, b) => a.start - b.start).map((k) => k.value.trim()))]
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// Matches a known string as a whole word, ignoring case ("Maria" does not match "Mariana"). A value that starts or
// ends with a digit may touch a letter on that side, because OCR glues numbers to words ("phone805) 555-0163"), but
// never another digit.
export function wholeWordRegex(s: string): RegExp {
  const before = /^\d/.test(s) ? '(?<!\\p{N})' : '(?<![\\p{L}\\p{N}])'
  const after = /\d$/.test(s) ? '(?!\\p{N})' : '(?![\\p{L}\\p{N}])'
  return new RegExp(`${before}${escapeRegex(s)}${after}`, 'giu')
}

/**
 * Returns every leak found in `text`.
 * @param knownSensitive strings that must not appear, e.g. names the model already found.
 * @param options `ignorePolicy` checks everything, even when redact_salary is off (for text that
 *   must never contain money, such as a work restriction).
 */
export function findLeaks(
  text: string,
  knownSensitive: string[] = [],
  options: { ignorePolicy?: boolean } = {},
): Leak[] {
  const allowSalary = !options.ignorePolicy && !getPolicy().redact_salary
  const leaks: Leak[] = []
  const seen = new Set<string>()
  const add = (category: LeakCategory, value: string) => {
    const key = `${category}:${value.toLowerCase()}`
    if (!seen.has(key)) {
      seen.add(key)
      leaks.push({ category, text: value })
    }
  }

  for (const { category, regex } of PATTERNS) {
    if (allowSalary && category === 'SALARY') continue
    for (const match of text.matchAll(regex)) {
      if (match[0].includes('[')) continue // already partly hidden by a placeholder
      add(category, match[0].trim())
    }
  }

  // Known strings are checked outside placeholders: "employee" is not a leak just because "[EMPLOYEE_1]" contains it.
  const outside = text.replace(/\[[A-Z]+(?:_[A-Z]+)*_\d+\]/g, (token) => ' '.repeat(token.length))
  for (const value of knownSensitive) {
    const trimmed = value.trim()
    if (trimmed.length < 2) continue
    const match = outside.match(wholeWordRegex(trimmed))
    if (match) add('KNOWN', match[0])
  }

  return leaks
}
