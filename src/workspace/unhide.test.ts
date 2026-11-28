// Item 8 of the camera retest: show one hidden detail to the AI, after a yes; health details stay locked. Fake data.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyEntities } from '../ai/placeholders.ts'
import type { RedactionResult } from '../ai/redact.ts'
import { hideAgain, isLocked, outgoing, showToAi, toggleKept } from './review.ts'

function base(): RedactionResult {
  const note = 'Daniel Reyes has angina. Chidi Okafor saw it at Seaside Family Medicine.'
  const { text, map } = applyEntities(note, [
    { text: 'Daniel Reyes', category: 'PERSON' },
    { text: 'Chidi Okafor', category: 'PERSON' },
    { text: 'angina', category: 'MEDICAL' },
    { text: 'Seaside Family Medicine', category: 'ORGANIZATION' },
  ])
  return { status: 'ok', engine: 'nano', needsCarefulReview: false, names: 'model', redactedText: text, map, leaks: [], attempts: 1, ranOn: 'on_device', counts: {} }
}

const placeholderOf = (b: RedactionResult, original: string) =>
  Object.entries(b.map.originals).find(([, value]) => value === original)?.[0] as string

test('8a. showing one detail changes only that item, and the outgoing text shows exactly what will be sent', () => {
  const b = base()
  const org = placeholderOf(b, 'Seaside Family Medicine')
  const kept = showToAi([], org)
  assert.deepEqual(kept, [org])
  const sent = outgoing(b, kept)
  assert.match(sent.redactedText, /saw it at Seaside Family Medicine\./)
  assert.match(sent.redactedText, /^\[EMPLOYEE_\d\] has \[MEDICAL_DETAIL_1\]\. \[EMPLOYEE_\d\] saw it/)
  assert.equal(sent.map.originals[org], undefined, 'a shown detail is no longer in the map')
})

test('8b. health details stay locked: they can never be shown to the AI', () => {
  const b = base()
  const medical = placeholderOf(b, 'angina')
  assert.ok(isLocked(medical))
  assert.ok(isLocked('[FAMILY_MEDICAL_2]'))
  assert.ok(!isLocked(placeholderOf(b, 'Daniel Reyes')))
  assert.deepEqual(showToAi([], medical), [])
  assert.deepEqual(toggleKept([], medical), [])
  assert.doesNotMatch(outgoing(b, showToAi([], medical)).redactedText, /angina/)
})

test('8c. hiding again needs no confirm and puts the placeholder back', () => {
  const b = base()
  const name = placeholderOf(b, 'Daniel Reyes')
  const kept = hideAgain(showToAi([], name), name)
  assert.deepEqual(kept, [])
  assert.equal(outgoing(b, kept).redactedText, b.redactedText)
})
