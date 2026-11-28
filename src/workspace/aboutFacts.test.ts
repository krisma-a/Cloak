import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { EVAL_CLAIM, EVAL_NOTES, EVAL_RATE } from './aboutFacts.ts'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

test('the number on the About page is the one in the README and the results', () => {
  assert.equal(EVAL_CLAIM, 'hid 99.0% of the planted private details in 60 fake notes')
  assert.ok(read('../../README.md').includes(`**${EVAL_RATE}**`), 'README headline')
  assert.ok(read('../../results/RESULTS.md').includes(`${EVAL_NOTES} fake notes`), 'RESULTS.md set size')
  assert.ok(read('../../results/RESULTS.md').includes(`**${EVAL_RATE}**`), 'RESULTS.md Full Cloak rate')
})

test('the About page never promises more than it can', () => {
  const page = read('./AboutPage.tsx')
  for (const word of ['guarantee', '100%', 'all private', 'completely secure', 'ADA', 'compliant with']) {
    assert.ok(!page.includes(word), `About page says "${word}"`)
  }
  assert.match(page, /isn’t certified for HIPAA or FERPA/)
})
