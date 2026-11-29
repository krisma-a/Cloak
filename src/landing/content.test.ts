// The landing page may only say what the code and the results say.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { appRedirect, BUILDERS, BUILT_WITH, FAQ, PHOTO_WARNING, RESULTS, SECTIONS, TESTIMONIAL } from './content.ts'

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

test('the results table matches the README', () => {
  const readme = read('README.md')
  assert.match(readme, /Set B: 60 fake notes, 516 planted private details/)
  assert.deepEqual(
    RESULTS.rows.map((r) => r.rate),
    ['31.8%', '89.0%', '99.0%'],
  )
  for (const row of RESULTS.rows) assert.ok(readme.includes(row.rate), row.rate)
})

test('every Built-with item is imported and called where it says', () => {
  for (const { items } of BUILT_WITH) {
    for (const item of items) assert.ok(read(item.file).includes(item.uses), `${item.name}: ${item.uses} in ${item.file}`)
  }
  // Tagging and tone rewrites are not on the list: nothing in the app calls them.
  const names = BUILT_WITH.flatMap((g) => g.items.map((i) => i.name)).join(' ')
  assert.doesNotMatch(names, /PREFER_ON_DEVICE/)
})

test('the last FAQ answer has the known limits and the photo warning', () => {
  const last = FAQ[FAQ.length - 1]
  assert.equal(last?.question, "What doesn't it catch?")
  assert.ok(last?.answer?.includes(PHOTO_WARNING))
  assert.match(last?.answer ?? '', /desktop Chrome/)
})

test('the footer names who built it', () => {
  assert.deepEqual(BUILDERS, ['Deanne Pamela Villalon', 'Krisma Paulene Antonio'])
})

test('there is exactly one testimonial, with its caption', () => {
  assert.equal(TESTIMONIAL.name, 'Kim Antonio')
  assert.deepEqual(TESTIMONIAL.roles, ['Campus Registrar', 'Former Quality Assurance Manager'])
  assert.equal(TESTIMONIAL.caption, 'After testing Cloak with fictional records.')
})

test('"/" sends app links to /app with the query and hash intact, and keeps its own sections', () => {
  assert.equal(appRedirect('?ai=real', '', SECTIONS), '/app?ai=real')
  assert.equal(appRedirect('?ai=demo', '#x', SECTIONS), '/app?ai=demo#x')
  assert.equal(appRedirect('', '#something-else', SECTIONS), '/app#something-else')
  assert.equal(appRedirect('', '#faq', SECTIONS), null)
  assert.equal(appRedirect('', '', SECTIONS), null)
  assert.equal(appRedirect('?utm_source=devpost', '', SECTIONS), null)
})
