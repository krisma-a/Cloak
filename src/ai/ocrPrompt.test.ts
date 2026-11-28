// Item 7 of the camera retest: scanned (OCR) notes get one extra prompt rule, and placeholders still come back right.
// Docs 7 and 9 below are the fake retest documents ("SAMPLE DOCUMENT. All people... are fictional"), typos and all.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fixEntities } from './entityFixes.ts'
import { hideNameParts } from './nameParts.ts'
import { applyEntities, restore, type Entity, type PlaceholderMap } from './placeholders.ts'
import { ruleEntities } from './ruleEntities.ts'
import { hideAddressLines } from './safetyNet.ts'
import { buildDraftPrompt, checkDraft, OCR_RULE } from './templates.ts'

test('7a. the OCR rule is added for scanned notes only, and the notes inside the prompt are unchanged', () => {
  const notes = '[EMPLOYEE_1] told me [EMPLOYEE_2] grabbed her arm.'
  const scanned = buildDraftPrompt(notes, 'investigation', { fromOcr: true })
  const pasted = buildDraftPrompt(notes, 'investigation')
  assert.ok(scanned.includes('This text came from OCR and may contain misspellings. Fix obvious typos in the draft.'))
  assert.ok(scanned.includes('Never change, merge or remove placeholder tokens like [EMPLOYEE_1]; keep each exactly as written.'))
  assert.ok(!pasted.includes(OCR_RULE))
  assert.ok(scanned.endsWith(`<<<\n${notes}\n>>>`))
  assert.equal(scanned.replace(`\n${OCR_RULE}`, ''), pasted)
})

/** Hides `note` the way the app does after a model pass, then restores a reply that fixed the OCR typos. */
function roundTrip(note: string, modelFound: Entity[], reply: (hidden: string, map: PlaceholderMap) => string) {
  const applied = applyEntities(note, fixEntities(note, [...modelFound, ...ruleEntities(note)]))
  const lines = hideAddressLines(applied.text, applied.map)
  const { text: hidden, map } = hideNameParts(lines.text, lines.map)
  const draft = reply(hidden, map)
  return { hidden, map, check: checkDraft(draft, map, 'investigation'), restored: restore(draft, map) }
}

const DOC_9 = `Witness Statement - Nov 9, 2026
Name: Luic Hernandez Phone: (805) 555-0172
I work on the line at Golden alley Foods with Tacha Greene. On Sat Nov 7 around 2:30 pm I caw our lead,
Brian Kowalski, grab Tacha by the arm near the loading dock and yell at her for being clow. She told me after that
her wrict hurt and che wag going to urgent care. She hae asthma and was out of breath. Marcy Lindgvict from
chipping alco caw it. I am telling the truth. I am worried about retaliation becauce Brian cete my hours.
Signed: Luis Hernandez Badge GI/-2209`

test('7b. Doc 9: a reply that fixes the typos restores every placeholder', () => {
  const people = ['Luic Hernandez', 'Luis Hernandez', 'Tacha Greene', 'Brian Kowalski', 'Marcy Lindgvict']
  const { hidden, check, restored } = roundTrip(
    DOC_9,
    [...people.map((text) => ({ text, category: 'PERSON' as const })), { text: 'asthma', category: 'MEDICAL' }, { text: 'Sat', category: 'ADDRESS' }],
    (h, map) => {
      const p = (original: string) => Object.entries(map.originals).find(([, v]) => v === original)?.[0] as string
      // The model fixes "caw" -> "saw", "hae" -> "had", "becauce" -> "because" and keeps the tokens; one comes back
      // reformatted, which restore() accepts.
      assert.ok(h.includes(p('Brian Kowalski')))
      return `Witness statement from ${p('Luic Hernandez')}, who works at ${p('Golden alley Foods')}. On Sat Nov 7 the witness saw ${p('Brian Kowalski')} grab ${p('Tacha Greene')} by the arm. ${p('Tacha Greene')} had a health condition. ${p('Marcy Lindgvict')} also saw it. The witness is worried because ${p('Brian Kowalski').toLowerCase().replace('_', ' ')} cut their hours. Contact: ${p('(805) 555-0172')}.`
    },
  )
  assert.match(hidden, /On Sat Nov 7/, 'a weekday stays visible')
  assert.doesNotMatch(hidden, /Golden alley Foods|Luic|Tacha|Kowalski|Lindgvict|555-0172/)
  assert.deepEqual(check.warnings, [])
  assert.doesNotMatch(restored, /\[[A-Za-z_ ]+\d+\]/, 'no placeholder left behind')
  for (const real of ['Luic Hernandez', 'Golden alley Foods', 'Brian Kowalski', 'Tacha Greene', 'Marcy Lindgvict', '(805) 555-0172']) {
    assert.ok(restored.includes(real), `${real} restored`)
  }
})

const DOC_7 = `Rachel Kim
1145 Mariposa Court, Apt 2B
Oxnard. CA 83030
(805) 555-0137
November 12, 2026
Human Resources Department
Attn: Greg Halvorsen, HR Director
Pacific Crest Hotels
900 Harbor Boulevard
Ventura, CA 93001
Re: Request for schedule change, Employee ID PCH-30981
Dear Mr. Halvorsen,
I am writing to formally request a change to my work schedule at the front desk. I am currently 22 weeks pregnant
and my OB-GYN, Dr. Lauren Becker, has advised me to avoid standing for more than two hours at a time.
My supervisor, Tony Albanese, told me on November 3 that overnight shifts are "part of the job". My coworker
Daniel Ruiz was present and heard it. Please contact me at rachel.kim.88@mailbox.example.
Sincerely,
Rachel Kim`

test('7c. Doc 7: the address is hidden whole and a typo-fixing reply restores every placeholder', () => {
  const people = ['Rachel Kim', 'Greg Halvorsen', 'Lauren Becker', 'Tony Albanese', 'Daniel Ruiz']
  const { hidden, check, restored } = roundTrip(
    DOC_7,
    [...people.map((text) => ({ text, category: 'PERSON' as const })), { text: 'pregnant', category: 'MEDICAL' }, { text: 'Boulevard', category: 'ADDRESS' }],
    (_h, map) => {
      const p = (original: string) => Object.entries(map.originals).find(([, v]) => v === original)?.[0] as string
      return `${p('Rachel Kim')} asked ${p('Greg Halvorsen')} at ${p('Pacific Crest Hotels')} for a schedule change on ${p('November 12, 2026')}. Supervisor ${p('Tony Albanese')} spoke to her; ${p('Daniel Ruiz')} was present. Reply to ${p('rachel.kim.88@mailbox.example')}.`
    },
  )
  assert.doesNotMatch(hidden, /1145|Mariposa|Oxnard|83030|900 Harbor|Boulevard|Ventura|93001|PCH-30981|Pacific Crest/)
  assert.deepEqual(check.warnings, [])
  assert.doesNotMatch(restored, /\[[A-Za-z_ ]+\d+\]/)
  for (const real of ['Rachel Kim', 'Greg Halvorsen', 'Pacific Crest Hotels', 'November 12, 2026', 'Tony Albanese', 'Daniel Ruiz']) {
    assert.ok(restored.includes(real), `${real} restored`)
  }
})
