// Run with: npm test   (fake data only)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { findDates, findLeaks } from './rules.ts'

const categories = (text: string, known: string[] = []) =>
  findLeaks(text, known).map((l) => l.category)

test('catches fixed-shape identifiers', () => {
  assert.deepEqual(categories('SSN 123-45-6789'), ['SSN'])
  assert.deepEqual(categories('mail maria.s@example.com'), ['EMAIL'])
  assert.deepEqual(categories('call (555) 201-7788'), ['PHONE'])
  assert.deepEqual(categories('call +63 917 123 4567'), ['PHONE'])
  // Dates are hidden by default but are not leaks: a person can keep one visible (see findDates and the tests below).
  assert.deepEqual(categories('born 03/14/1988'), [])
  assert.deepEqual(categories('born 1988-03-14'), [])
  assert.deepEqual(categories('paid $68,500 a year'), ['SALARY'])
  assert.deepEqual(categories('paid PHP 45,000'), ['SALARY'])
  assert.deepEqual(categories('badge EMP-40912'), ['EMPLOYEE_ID'])
})

test('allows placeholders and dates without a year', () => {
  assert.deepEqual(
    categories('[EMPLOYEE_1] earns [SALARY_1]; meeting on Oct 3 with [EMPLOYEE_2]'),
    [],
  )
})

test('catches known names as whole words, any case', () => {
  assert.deepEqual(categories('then maria left', ['Maria']), ['KNOWN'])
  assert.deepEqual(categories('Mariana left', ['Maria']), [])
  assert.deepEqual(categories('Nguyễn Thị Lan was there', ['Nguyễn Thị Lan']), ['KNOWN'])
})

test('catches phrases that single someone out', () => {
  const found = (text: string) => findLeaks(text).filter((l) => l.category === 'INDIRECT').map((l) => l.text)
  assert.deepEqual(found('Witness: [EMPLOYEE_1], the only woman on the night warehouse crew.'), [
    'the only woman on the night warehouse crew',
  ])
  assert.deepEqual(found('She is the only Filipino nurse in the ICU.'), [
    'the only Filipino nurse in the ICU',
  ])
  assert.deepEqual(found('He is the youngest engineer.'), ['the youngest engineer'])
})

test('allows ordinary "only" phrases and partly hidden ones', () => {
  const found = (text: string) => findLeaks(text).filter((l) => l.category === 'INDIRECT')
  assert.deepEqual(found('The only option is to escalate.'), [])
  assert.deepEqual(found('The only witness was [EMPLOYEE_1].'), [])
  assert.deepEqual(found('Witness: [EMPLOYEE_1], the only woman on [DEPT_1].'), [])
  assert.deepEqual(found('Witness: [EMPLOYEE_1], [ROLE_1].'), [])
})

test('reports each leak once', () => {
  assert.equal(findLeaks('Maria, Maria, MARIA', ['Maria']).length, 1)
})

test('known strings are not flagged inside placeholders', () => {
  assert.deepEqual(findLeaks('Spoke with [EMPLOYEE_1] about [PHONE_1].', ['employee', 'phone']), [])
  assert.deepEqual(findLeaks('The employee called.', ['employee']).map((l) => l.category), ['KNOWN'])
})

// ---- Dates ------------------------------------------------------------------------------------------------
// FAKE people and dates only.

test('full dates are found in every common way of writing them', () => {
  assert.deepEqual(findDates('DOB 03/14/1988, again 3/14/88 and 1988-03-14 and 14.03.1988'), ['03/14/1988', '3/14/88', '1988-03-14', '14.03.1988'])
  assert.deepEqual(findDates('Daniel was born on March 14, 1988.'), ['March 14, 1988'])
  assert.deepEqual(findDates('Joined on 3 June 2019 and again on 1st of September 2021.'), ['3 June 2019', '1st of September 2021'])
  assert.deepEqual(findDates('Back from leave in March 2024.'), ['March 2024'])
  assert.deepEqual(findDates('Born Dec. 5, 1990 and hired Sept 9, 2015.'), ['Dec. 5, 1990', 'Sept 9, 2015'])
})

test('hire, leave and appointment dates without a year are found when a cue word is next to them', () => {
  assert.deepEqual(findDates('Hired on Oct 3 and on medical leave from Oct 20 to Nov 3.'), ['Oct 3', 'Oct 20', 'Nov 3'])
  assert.deepEqual(findDates('She has a doctor appointment on 11/04.'), ['11/04'])
  assert.deepEqual(findDates('The surgery is set for 4 December.'), ['4 December'])
  assert.deepEqual(findDates('His birthday is June 9.'), ['June 9'])
})

test('a year next to born, hired, joined or since is found on its own', () => {
  assert.deepEqual(findDates('born in 1988 and hired in 2019, since 2020.'), ['1988', '2019', '2020'])
})

test('plain event dates in a timeline stay visible', () => {
  assert.deepEqual(findDates('He mocked her in the Oct 3 team meeting.'), [])
  assert.deepEqual(findDates('We met on Sep 12 about the schedule. The next one is 5/3.'), [])
  assert.deepEqual(findDates('Case closed Apr 19. See you May 5 people.'), [])
  assert.deepEqual(findDates('Refund of 3 may be needed; call 555 on Monday.'), [])
})

test('a cue in an earlier sentence does not make a later event date private', () => {
  assert.deepEqual(findDates('She was born in the city. The Oct 3 meeting ran long.'), [])
})

test('text already hidden by a label is never a date', () => {
  assert.deepEqual(findDates('[EMPLOYEE_1] was hired on [DOB_1].'), [])
})

test('dates are not leaks, so keeping one visible never blocks a send', () => {
  assert.deepEqual(findLeaks('Hired on March 3, 2021 and born 03/14/1988.'), [])
})
