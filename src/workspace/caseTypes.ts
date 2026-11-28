// The three kinds of case on the paste screen, and what Cloak does differently for each. Pure, tested in Node:
// caseTypes.test.ts checks every line against TEMPLATES (templates.ts), so the screen can't promise what the code
// doesn't do.

import type { TemplateId } from './types.ts'

export interface CaseType {
  id: TemplateId
  label: string
  description: string
  /** What is sent to the cloud for this kind of case. */
  sent: string
  /** What else Cloak does differently, one short line each. */
  differences: string[]
}

export const CASE_TYPES: CaseType[] = [
  {
    id: 'investigation',
    label: 'Investigation',
    description: 'A workplace complaint.',
    sent: 'Your notes, with private details hidden.',
    differences: [
      'Health details stay out of the summary and show as [withheld].',
      'Claims are written as allegations, with no legal conclusions.',
    ],
  },
  {
    id: 'accommodation',
    label: 'Accommodation',
    description: 'A medical or disability request.',
    sent: 'Only the work restrictions you approve. Never your notes or a diagnosis.',
    differences: [
      'You review each restriction before anything is sent.',
      'A restriction that names a health detail or another private detail is refused.',
      'Health details, birth dates, pay and ID numbers stay out of the email.',
    ],
  },
  {
    id: 'termination',
    label: 'Termination',
    description: 'Ending employment.',
    sent: 'Your notes, with private details hidden.',
    differences: [
      'Health details are never mentioned and show as [withheld].',
      'The reason is stated only as your notes support it.',
    ],
  },
]
