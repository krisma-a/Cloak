// The detail strip under the kinds of case must describe what the code really does (templates.ts).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { HEALTH_PREFIXES } from '../ai/placeholders.ts'
import { TEMPLATES } from '../ai/templates.ts'
import { CASE_TYPES } from './caseTypes.ts'

test('there is one card per template, in the same order', () => {
  assert.deepEqual(CASE_TYPES.map((c) => c.id), Object.keys(TEMPLATES))
})

test('"what is sent" matches what each template sends', () => {
  for (const c of CASE_TYPES) {
    const restrictionsOnly = TEMPLATES[c.id].input === 'restrictions'
    assert.equal(/work restrictions/.test(c.sent), restrictionsOnly, c.id)
    assert.equal(/notes, with private details hidden/.test(c.sent), !restrictionsOnly, c.id)
  }
})

test('every kind says health details are withheld, because every template withholds them', () => {
  for (const c of CASE_TYPES) {
    assert.ok(HEALTH_PREFIXES.every((p) => TEMPLATES[c.id].withhold.includes(p)), c.id)
    assert.ok(c.differences.some((line) => /Health details/.test(line)), c.id)
  }
})

test('the manager email lists exactly the extra things it withholds', () => {
  const extra = TEMPLATES.accommodation.withhold.filter((p) => !(HEALTH_PREFIXES as readonly string[]).includes(p))
  assert.deepEqual(extra, ['DOB', 'SALARY', 'ID'])
  const line = CASE_TYPES.find((c) => c.id === 'accommodation')?.differences.join(' ') ?? ''
  assert.match(line, /birth dates, pay and ID numbers/)
  assert.match(TEMPLATES.investigation.instructions, /allegations/)
  assert.match(TEMPLATES.termination.instructions, /Never mention medical details/)
})
