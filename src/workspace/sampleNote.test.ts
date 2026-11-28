import assert from 'node:assert/strict'
import { test } from 'node:test'
import { redactNotes } from './fakeAi.ts'
import { SAMPLE_NOTE } from './sampleNote.ts'

// The note the app offers in "Try a sample case". All fake. It has to look like real private details being hidden.
test('the sample note is clearly sensitive, and every private detail in it is hidden', async () => {
  assert.match(SAMPLE_NOTE, /Daniel Reyes told me he has angina and needs shorter shifts\./)
  const result = await redactNotes(SAMPLE_NOTE)
  for (const secret of ['Daniel', 'Reyes', 'angina', 'Chidi', 'Okafor', 'Nguyen', 'EMP-40912', 'daniel.reyes@example.com', '(555) 201-7788', '$68,500', '123-45-6789']) {
    assert.ok(!result.redactedText.includes(secret), `${secret} is still visible`)
  }
  assert.match(result.redactedText, /\[EMPLOYEE_\d+\] told me he has \[MEDICAL_DETAIL_\d+\] and needs shorter shifts/)
  assert.ok(result.redactedText.includes('Oct 3'), 'the incident date stays, so the timeline still reads')
})
