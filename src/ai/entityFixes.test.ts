// One test per example from the camera retest ("What to hide.pdf"). Fake data only.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { makeLabeler } from '../workspace/review.ts'
import { addressEntities, addressLineRest, fixEntities, orgEntities } from './entityFixes.ts'
import { applyEntities, type Entity } from './placeholders.ts'
import { medicalTerms, ruleEntities } from './ruleEntities.ts'
import { hideAddressLines, safetyNet } from './safetyNet.ts'

const texts = (entities: Entity[]) => entities.map((e) => e.text)
const of = (entities: Entity[], category: Entity['category']) => texts(entities.filter((e) => e.category === category))

// ---------- 1. ZIP codes and street numbers ----------

test('1a. a ZIP after a city and state is hidden, with the city and state', () => {
  assert.ok(texts(addressEntities('Ventura, CA 93001')).includes('Ventura, CA 93001'))
  assert.ok(texts(addressEntities('Oxnard. CA 83030')).includes('Oxnard. CA 83030'))
})

test('1b. ZIP+4 is hidden whole', () => {
  const found = texts(addressEntities('Mail it to Oxnard, CA 93030-4417 today.'))
  assert.ok(found.includes('Oxnard, CA 93030-4417'), found.join(' | '))
})

test('1c. a ZIP on a street line is hidden, and so is the street line', () => {
  const found = texts(addressEntities('1145 Mariposa Court, Apt 2B 93030'))
  assert.ok(found.includes('1145 Mariposa Court, Apt 2B'), found.join(' | '))
  assert.ok(found.includes('93030'))
})

test('1d. "900 Harbor [ADDRESS] ... 93001": once part of the address is hidden, the rest of each line is too', () => {
  const redacted = '900 Harbor [ADDRESS_3]\n[ADDRESS_4], [ADDRESS_5] 93001\nRe: Request for schedule change'
  assert.deepEqual(texts(addressLineRest(redacted)), ['900 Harbor', '93001'])
  const map = { originals: { '[ADDRESS_3]': 'Boulevard', '[ADDRESS_4]': 'Ventura', '[ADDRESS_5]': 'CA' }, lookup: {} }
  const { text } = hideAddressLines(redacted, map)
  assert.doesNotMatch(text, /900|Harbor|93001/)
  assert.match(text, /Re: Request for schedule change/)
})

test('1e. the whole address comes out of raw notes: street number, street, city, state and ZIP', () => {
  const note = 'Pacific Crest Hotels\n900 Harbor Boulevard\nVentura, CA 93001\nRe: Request for schedule change'
  const { text } = applyEntities(note, ruleEntities(note))
  assert.doesNotMatch(text, /900|Harbor|Boulevard|Ventura|CA 93001|93001/)
})

test('1f. a plain number in a sentence is not an address, even on the same line as a street', () => {
  assert.deepEqual(addressEntities('She worked 12 shifts and handled 40 calls in Building C.'), [])
  const found = texts(addressEntities('Layla Aziz (badge #23158) lives at 12 Elm Street and asked for a later start.'))
  assert.deepEqual(found, ['12 Elm Street'])
})

// ---------- 2. Employers and organisations ----------

test('2a. the name after "Employer:" is an ORG', () => {
  assert.deepEqual(of(orgEntities('Employer: Coastline Freight, inc.\nDate of visit: November 10'), 'ORGANIZATION').sort(), [
    'Coastline Freight, inc',
    'Coastline Freight, inc.',
  ])
})

test('2b. "work at" a place is an ORG; "work with" a person is not', () => {
  assert.ok(texts(orgEntities('I work at Pacific Crest Hotels on the front desk.')).includes('Pacific Crest Hotels'))
  const found = texts(orgEntities('I work on the line at Golden alley Foods with Tacha Greene.'))
  assert.ok(found.includes('Golden alley Foods'), found.join(' | '))
  assert.ok(!found.some((t) => t.includes('Tacha')), found.join(' | '))
})

test('2c. names ending in Foods, Living, Medicine, Clinic, Hospital, Inc, LLC, Group, Logistics or Freight are ORGs', () => {
  const note =
    'Seaside Family Medicine\nNorthgate Logistics Leave File\nBrightwater Dental Group\nMercy Ridge Hospital\nHarbor Clinic\nAcme Widgets LLC\nBlue Fern Inc.'
  const found = texts(orgEntities(note))
  for (const name of ['Seaside Family Medicine', 'Northgate Logistics', 'Brightwater Dental Group', 'Mercy Ridge Hospital', 'Harbor Clinic', 'Acme Widgets LLC', 'Blue Fern Inc.']) {
    assert.ok(found.includes(name), `${name} in ${found.join(' | ')}`)
  }
})

test('2d. OCR spellings are caught: "Bicokfisid Senior Living", a misspelt suffix, and a second misspelt copy', () => {
  const note = 'Bicokfisid Senior Living — Employee Incident Report\nReturn to Bicokfsid Senior Livng by Friday.'
  const found = texts(orgEntities(note))
  assert.ok(found.includes('Bicokfisid Senior Living'), found.join(' | '))
  assert.ok(found.includes('Bicokfsid Senior Livng'), found.join(' | '))
  const { text, map } = applyEntities(note, orgEntities(note))
  assert.doesNotMatch(text, /Bicok/)
  assert.ok(Object.keys(map.originals).every((p) => p.startsWith('[ORG_')))
})

test('2e. a company Nano filed as a team is relabelled ORG', () => {
  assert.deepEqual(fixEntities('Employer: Coastline Freight, inc.', [{ text: 'Coastline Freight, inc.', category: 'DEPARTMENT' }]), [
    { text: 'Coastline Freight, inc.', category: 'ORGANIZATION' },
  ])
})

// ---------- 3. Labels ----------

test('3a. BIRTH DATE only next to "birth", "DOB" or "born"; any other date is DATE', () => {
  const note = 'Date of birth: 08/22/1986\nIf these goals are not met by January 5, 2027, further action may follow.\nWork restrictions, effective 11/10/2026 through 12/22/2026.'
  const found = ruleEntities(note)
  assert.deepEqual(of(found, 'DATE_OF_BIRTH'), ['08/22/1986'])
  assert.deepEqual(of(found, 'DATE').sort(), ['11/10/2026', '12/22/2026', 'January 5, 2027'])
  // The same fix for a date the model called a birth date.
  const fromModel = fixEntities(note, [{ text: 'January 5, 2027', category: 'DATE_OF_BIRTH' }, { text: '08/22/1986', category: 'DATE_OF_BIRTH' }])
  assert.deepEqual(fromModel, [
    { text: 'January 5, 2027', category: 'DATE' },
    { text: '08/22/1986', category: 'DATE_OF_BIRTH' },
  ])
  const label = makeLabeler({ originals: { '[DOB_1]': '08/22/1986', '[DATE_1]': 'January 5, 2027', '[ORG_1]': 'Seaside Family Medicine' }, lookup: {} })
  assert.deepEqual([label('[DOB_1]'), label('[DATE_1]'), label('[ORG_1]')], ['BIRTH DATE', 'DATE', 'ORG'])
})

test('3b. percentages, scores and handle times are never SALARY; pay is', () => {
  const note =
    'Your customer satisfaction score has averaged 71%, against a team target of 88%. Your average handle time is 14 minutes. Your current pay of $24.50 per hour is unchanged. Salary: 52,000.'
  const fixed = fixEntities(note, [
    { text: '71%', category: 'SALARY' },
    { text: '88%', category: 'SALARY' },
    { text: '14 minutes', category: 'SALARY' },
    { text: '$24.50 per hour', category: 'SALARY' },
    { text: '52,000', category: 'SALARY' },
  ])
  assert.deepEqual(
    fixed.map((e) => `${e.text}=${e.category}`),
    ['71%=NUMBER', '88%=NUMBER', '14 minutes=NUMBER', '$24.50 per hour=SALARY', '52,000=SALARY'],
  )
})

test('3c. weekday names are not ADDRESS and stay visible', () => {
  const note = 'On Sat Nov 7 around 2:30 pm I saw our lead.'
  assert.deepEqual(fixEntities(note, [{ text: 'Sat', category: 'ADDRESS' }]), [])
  const { text } = safetyNet(note, { originals: {}, lookup: {} })
  assert.match(text, /On Sat Nov 7/)
})

test('3d. everyday objects are not IDs ("noise-cancelling headphones")', () => {
  const note = 'possible accommodations, such as noise-cancelling headphones or a quieter desk'
  assert.deepEqual(fixEntities(note, [{ text: 'noise-cancelling headphones', category: 'OTHER_ID' }]), [])
  assert.deepEqual(fixEntities('ID CS-40217', [{ text: 'CS-40217', category: 'EMPLOYEE_ID' }]), [{ text: 'CS-40217', category: 'EMPLOYEE_ID' }])
})

// ---------- 4. Weight limits ----------

test('4. "lbs", "kg" and weight limits in work restrictions are not MEDICAL', () => {
  const note = 'No lifting over 15 lbs. No carrying more than 10 kg.'
  assert.deepEqual(
    fixEntities(note, [
      { text: 'lbs', category: 'MEDICAL' },
      { text: '15 lbs', category: 'MEDICAL' },
      { text: 'kg', category: 'MEDICAL' },
      { text: 'No lifting over 15 lbs', category: 'MEDICAL' },
    ]),
    [],
  )
  assert.deepEqual(medicalTerms(note), [])
})

// ---------- 5. Possible misses ----------

test('5a. symptom words like "Fever" are MEDICAL', () => {
  assert.deepEqual(texts(medicalTerms('Fever since Monday, so Mike sent her home.')), ['Fever'])
})

test('5b. a number cut short ("441" of "4417") is hidden whole', () => {
  const note = 'Janelle can be reached at extension 4417.'
  const fixed = fixEntities(note, [{ text: '441', category: 'OTHER_ID' }])
  assert.deepEqual(texts(fixed), ['4417', '441'])
  const { text } = applyEntities(note, fixed)
  assert.doesNotMatch(text, /441/)
  assert.match(text, /extension \[ID_1\]\./)
})

// ---------- 6. Case and ID numbers ----------

test('6a. case numbers are hidden whole, with their numeric suffix', () => {
  const note = 'Case no. ER-2026-0147 Opened 2026\nCase no. INV-2026-0089 Opened Oct 20, 2026\n8 no. Lv-2026-0312'
  const ids = of(ruleEntities(note), 'EMPLOYEE_ID')
  assert.deepEqual(ids, ['ER-2026-0147', 'INV-2026-0089', 'Lv-2026-0312'])
  const { text } = applyEntities(note, ruleEntities(note))
  assert.doesNotMatch(text, /0147|0089|0312|ER-|INV-|Lv-/)
})

test('6b. an ID a model cut short is widened to the whole token', () => {
  const note = 'Case no. ER-2026-0147 Opened 2026'
  assert.equal(fixEntities(note, [{ text: 'ER-2026', category: 'OTHER_ID' }])[0]?.text, 'ER-2026-0147')
  assert.equal(fixEntities(note, [{ text: '2026-0147', category: 'OTHER_ID' }])[0]?.text, 'ER-2026-0147')
  const { text } = applyEntities(note, fixEntities(note, [{ text: 'ER-2026', category: 'OTHER_ID' }]))
  assert.equal(text, 'Case no. [ID_1] Opened 2026')
})

test('6c. a month and year is not an ID', () => {
  assert.deepEqual(of(ruleEntities('Opened Oct-2026 by Ana.'), 'EMPLOYEE_ID'), [])
})
