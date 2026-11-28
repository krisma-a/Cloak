// Everything the landing page says, in one place, so it can be edited without touching the layout.
// Pure (no React, no Firebase): content.test.ts checks the numbers against the README and the Built-with list against
// the code. Every fact here comes from README.md, results/RESULTS.md or the code. Fake data only.

/** YouTube video id for the demo. Empty: the page shows the gallery teaser video instead. */
export const VIDEO_ID = ''

/**
 * Shown under the teaser (only while VIDEO_ID is empty). Its last slide is from the first Set B run (27.7% / 88.4% /
 * 99.0%, results/RESULTS.md); the table on the page is the later run.
 */
export const TEASER_NOTE = 'The teaser shows the first test run. The results below are from the latest run.'

/** Devpost project page. Empty: the footer leaves the link out. */
export const DEVPOST_URL = ''

/** Who built Cloak, as shown in the footer. */
export const BUILDERS = ['Deanne Pamela Villalon', 'Krisma Paulene Antonio']

export const GITHUB_URL = 'https://github.com/krisma-a/Cloak'
export const KNOWN_LIMITS_URL = `${GITHUB_URL}#known-limits`
export const RESULTS_URL = `${GITHUB_URL}/blob/main/results/RESULTS.md`
export const APP_URL = '/app'

/**
 * The camera stress test: how many of each kind reached the cloud, out of how many were in the photos. Empty: the
 * card is hidden. Fill it from the retest sheet, e.g. { label: 'Person names', reached: 1, total: 24 }.
 */
export const CAMERA_TEST: ReadonlyArray<{ label: string; reached: number; total: number }> = []

/** The only testimonial on the page. */
export const TESTIMONIAL = {
  quote: 'Cloak saves time, assures safety, peace of mind, and minimizes human error.',
  name: 'Kim Antonio',
  roles: ['Campus Registrar, UNITEK Learning', 'Former Quality Assurance Manager, medical center'],
  caption: 'After testing Cloak with fictional records.',
}

/** Set B, Gemini Nano in Chrome 157, measured 2026-11-24 (README "Results", results/RESULTS.md). */
export const RESULTS = {
  set: 'Set B',
  notes: 60,
  details: 516,
  measured: 'November 24, 2026',
  rows: [
    { method: 'Rules only', detail: 'Fixed rules and keyword lists, no model', rate: '31.8%' },
    { method: 'AI only', detail: 'One Gemini Nano pass', rate: '89.0%' },
    { method: 'Full Cloak', detail: 'Gemini Nano, rules, name check and the send guard', rate: '99.0%' },
  ],
}

/** "Try it in 2 minutes": the test files people can scan. Fictional documents only. */
export const TEST_PDFS = {
  href: '/landing/cloak-test-pdfs.zip',
  count: 12,
  password: 'cloak123',
}

export interface FaqItem {
  question: string
  /** Null = no answer in the README or the docs yet (a TODO): the question is left off the page. */
  answer: string | null
}

export const PHOTO_WARNING =
  "Photo and scan reading isn't perfect. Misspelled words can carry into the draft, so review it before you use it."

/** The README's Known limits, in short. */
export const KNOWN_LIMITS = [
  'Gemini Nano needs desktop Chrome on a capable laptop. Other browsers, phones and weaker laptops get basic checks, which catch less.',
  'Unusual names and misspellings slip through, so always review before sending.',
  'Organisation names and addresses are found by rules only in common shapes (an "Employer:" label, a known ending, US-style addresses). Others are left to Gemini Nano and your review.',
  "Handwriting isn't supported.",
  'The free cloud tier is slow and shared: a draft can take up to a minute.',
]

export const FAQ: FaqItem[] = [
  {
    question: 'Why not just redact?',
    answer:
      'Redacting only gets you a note full of blanks, and you still have to write the summary or email. Cloak hides the private details on your laptop, lets Gemini write the draft from the hidden text, then puts the real names back, so you end up with a finished draft.',
  },
  {
    question: 'What does the cloud see?',
    answer:
      'Only the hidden text, with labels like [EMPLOYEE_1] where names, health details, pay and IDs were, plus our writing instructions. For a manager email it sees only the work restrictions you approved, never the notes. After each draft, Cloak shows exactly what was sent.',
  },
  // TODO: no answer in the README or the docs yet.
  { question: "Why won't Google just build this?", answer: null },
  // TODO: no answer in the README or the docs yet.
  { question: 'Does it work offline?', answer: null },
  {
    question: "What doesn't it catch?",
    answer: `${KNOWN_LIMITS.join(' ')} ${PHOTO_WARNING}`,
  },
]

export interface BuiltWithItem {
  name: string
  does: string
  /** Where the code imports and calls it, for content.test.ts. */
  file: string
  uses: string
}

export const BUILT_WITH: Array<{ group: string; items: BuiltWithItem[] }> = [
  {
    group: 'AI (Firebase AI Logic Web SDK, firebase/ai)',
    items: [
      {
        name: 'Gemini Nano in Chrome, ONLY_ON_DEVICE',
        does: 'Finds and hides private details in the raw notes.',
        file: 'src/firebase.ts',
        uses: 'InferenceMode.ONLY_ON_DEVICE',
      },
      {
        name: 'Gemini Nano, ONLY_ON_DEVICE',
        does: 'Suggests the work restrictions for a manager email.',
        file: 'src/ai/restrict.ts',
        uses: 'getRedactionModel(',
      },
      {
        name: 'Cloud Gemini, ONLY_IN_CLOUD',
        does: 'Writes the draft from hidden text only. The model is pinned in Remote Config.',
        file: 'src/firebase.ts',
        uses: 'InferenceMode.ONLY_IN_CLOUD',
      },
      {
        name: 'Transformers.js with bert-base-NER',
        does: 'An open-source name model in the browser that cross-checks for names Nano missed.',
        file: 'src/ai/browserModel.ts',
        uses: "import('@huggingface/transformers')",
      },
      {
        name: 'Tesseract.js',
        does: 'Reads photos and scanned PDFs on the device.',
        file: 'src/camera/ocr.ts',
        uses: "from 'tesseract.js'",
      },
    ],
  },
  {
    group: 'Firebase',
    items: [
      {
        name: 'App Check',
        does: 'Only the real Cloak app can call the cloud model (reCAPTCHA Enterprise).',
        file: 'src/firebase.ts',
        uses: 'initializeAppCheck(',
      },
      { name: 'Anonymous Authentication', does: 'No sign-up needed.', file: 'src/firebase.ts', uses: 'signInAnonymously(' },
      {
        name: 'Remote Config',
        does: 'The redaction policy, the retry limit, the pinned cloud model and a cloud kill switch.',
        file: 'src/remoteConfig.ts',
        uses: 'getRemoteConfig(',
      },
      { name: 'Firestore', does: 'A counts-only send log, never any text.', file: 'src/firebase.ts', uses: 'getFirestore(' },
      { name: 'Hosting', does: 'Serves cloak.web.app.', file: 'firebase.json', uses: '"hosting"' },
    ],
  },
]

/** The fictional note for "Never paste a name into AI again" (in the style of test case 07). */
export const SAMPLE = {
  notes:
    'Witness statement, Nov 9. I work on the line at Golden Valley Foods with Tasha Greene. On Saturday I saw our lead, Brian Kowalski, grab Tasha by the arm near the loading dock. She told me she has asthma and was out of breath. Call me at (805) 555-0172.',
  people: ['Tasha Greene', 'Brian Kowalski'],
  medical: ['asthma'],
}

/**
 * Where to send "/" when it was opened with something only the app uses: the drafting-mode switch "?ai=…", or a "#"
 * that isn't one of this page's sections. Returns null to stay on the landing page.
 */
export function appRedirect(search: string, hash: string, sections: readonly string[]): string | null {
  const params = new URLSearchParams(search)
  const forApp = params.has('ai')
  const id = hash.replace(/^#/, '')
  const foreignHash = id !== '' && !sections.includes(id)
  return forApp || foreignHash ? `${APP_URL}${search}${hash}` : null
}

export const SECTIONS = ['top', 'demo', 'how', 'results', 'privacy', 'try', 'faq', 'built'] as const
