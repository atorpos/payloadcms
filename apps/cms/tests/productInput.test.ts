import assert from 'node:assert/strict'
import { test } from 'node:test'

import type { Choices } from '../src/vigor/productInput.ts'

import { readProduct, slugOf, withoutPrefix, withPrefix } from '../src/vigor/productInput.ts'
import { variantsProblem } from '../src/vigor/productVariants.ts'

const choices: Choices = {
  categories: ['Rings', 'Pearls'],
  gemstones: ['Emerald', 'Ruby', 'Diamond'],
  grades: ['AAA', 'AA', 'A', 'B'],
  metals: ['18K yellow gold', 'Silver'],
  units: ['piece', 'strand'],
}
const ring = {
  name: ' Ruby\n ring ',
  category: 'Rings',
  metal: '18K yellow gold',
  price: 120.456,
  sku: 'R-100',
  stones: ['Ruby', 'Emerald', 'Ruby'],
  summary: 'A ring.',
  unit: 'piece',
}
const read = (change: Record<string, unknown> = {}) =>
  readProduct({ body: { ...ring, ...change }, choices, variantsProblem })
const problem = (change: Record<string, unknown>) => {
  const result = read(change)
  return 'problem' in result ? result.problem.path : undefined
}

test('a product is read, tidied, and what is missing is empty', () => {
  const result = read()

  assert.ok('input' in result)
  assert.deepEqual(result.input, {
    name: 'Ruby ring',
    body: null,
    category: 'Rings',
    grades: [],
    metal: '18K yellow gold',
    moq: 1,
    otherMetals: [],
    price: 120.46,
    sizes: [],
    sku: 'R-100',
    stones: ['Emerald', 'Ruby'],
    summary: 'A ring.',
    unit: 'piece',
    variants: [],
    weight: null,
  })
})

test('only what the app may send is taken', () => {
  const result = read({ _status: 'published', company: 'x', managedBy: 'y', sortOrder: -1 })

  assert.ok('input' in result)
  assert.ok(
    !('company' in result.input || 'managedBy' in result.input || '_status' in result.input),
  )
})

test('what is missing or not a choice is refused, with its field', () => {
  assert.equal(problem({ name: '  ' }), 'name')
  assert.equal(problem({ name: { $gt: '' } }), 'name')
  assert.equal(problem({ name: 'x'.repeat(121) }), 'name')
  assert.equal(problem({ summary: null }), 'summary')
  assert.equal(problem({ sku: '' }), 'sku')
  assert.equal(problem({ category: 'Cars' }), 'category')
  assert.equal(problem({ stones: [] }), 'stones')
  assert.equal(problem({ stones: ['Kryptonite'] }), 'stones')
  assert.equal(problem({ stones: 'Ruby' }), 'stones')
  assert.equal(problem({ metal: undefined }), 'metal')
  assert.equal(problem({ unit: 'kilo' }), 'unit')
  assert.equal(problem({ moq: 0 }), 'moq')
  assert.equal(problem({ moq: 1.5 }), 'moq')
  assert.equal(problem({ price: -1 }), 'price')
  assert.equal(problem({ price: '12' }), 'price')
  assert.equal(problem({ sizes: Array.from({ length: 61 }, (_, i) => `${i}`) }), 'sizes')
  assert.ok('problem' in readProduct({ body: null, choices, variantsProblem }))
})

test('no price is not a price of 0', () => {
  const none = read({ price: null })
  const free = read({ price: 0 })

  assert.ok('input' in none && none.input.price === null)
  assert.ok('input' in free && free.input.price === 0)
})

test('the main material is not also another one', () => {
  const result = read({ otherMetals: ['Silver', '18K yellow gold'] })

  assert.ok('input' in result)
  assert.deepEqual(result.input.otherMetals, ['Silver'])
})

test('combinations follow the rule of the catalog', () => {
  const result = read({ grades: ['AAA'], variants: [{ grade: 'AAA', price: 200, stone: '' }] })

  assert.ok('input' in result)
  assert.deepEqual(result.input.variants, [
    { grade: 'AAA', metal: null, price: 200, size: null, sku: null, stone: null },
  ])
  assert.equal(problem({ variants: [{ grade: 'AAA', price: 200 }] }), 'variants')
  assert.equal(problem({ variants: [{ price: 200 }] }), 'variants')
  assert.equal(problem({ variants: [{ price: -2, stone: 'Ruby' }] }), 'variants.0.price')
  assert.equal(problem({ variants: [null] }), 'variants')
})

test('line breaks stay in the text, other control characters do not', () => {
  const result = read({ body: 'One\r\n\r\n\r\n\r\nTwo\u0000 \u2028Three\t.' })

  assert.ok('input' in result)
  assert.equal(result.input.body, 'One\n\nTwo\nThree .')
})

test('the SKU says whose it is, and is shown to the company as it wrote it', () => {
  assert.equal(withPrefix(12, 'R-100'), '12-R-100')
  assert.equal(withoutPrefix(12, '12-R-100'), 'R-100')
  // One the team gave the product
  assert.equal(withoutPrefix(1, '12-R-100'), '12-R-100')
})

test('an address, also without Latin letters', () => {
  assert.equal(slugOf('Émeraude  Ring!', '12-R/100'), 'emeraude-ring-12-r-100')
  assert.equal(slugOf('紅寶石戒指', '12-R-100'), '12-r-100')
})
