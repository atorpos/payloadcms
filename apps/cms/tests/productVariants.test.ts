import assert from 'node:assert/strict'
import { test } from 'node:test'

import { materialsOf, variantsProblem } from '../src/vigor/productVariants.ts'

const product = {
  grades: ['AAA', 'AA'],
  metal: 'No metal',
  otherMetals: ['Sterling silver', 'No metal'],
  sizes: ['8 mm', ' 10 mm '],
  stones: ['Amethyst', 'Citrine'],
}

test('every material once, the main one first', () => {
  assert.deepEqual(materialsOf(product), ['No metal', 'Sterling silver'])
  assert.deepEqual(materialsOf({ metal: 'Platinum' }), ['Platinum'])
  assert.deepEqual(materialsOf({}), [])
})

test('combinations of what the product comes in can be saved', () => {
  assert.equal(variantsProblem({ product, variants: [] }), undefined)
  assert.equal(
    variantsProblem({
      product,
      variants: [
        { grade: 'AAA', price: 12.5 },
        { grade: 'AAA', size: '8 mm', stone: 'Amethyst' },
        { grade: 'AAA', metal: 'Sterling silver', size: '10 mm', stone: 'Amethyst' },
      ],
    }),
    undefined,
  )
})

test('a row without a choice would stand for the whole product', () => {
  assert.match(
    variantsProblem({ product, variants: [{ grade: 'AA' }, { price: 9, size: ' ' }] }) ?? '',
    /^Combination 2: choose a gemstone, size, grade or material/,
  )
})

test('a choice the product no longer comes in is named, with what it does come in', () => {
  assert.equal(
    variantsProblem({ product, variants: [{ stone: 'Garnet' }] }),
    'Combination 1: "Garnet" isn\'t one of this product\'s gemstones (Amethyst, Citrine).',
  )
  assert.equal(
    variantsProblem({ product: { ...product, grades: [] }, variants: [{ grade: 'AAA' }] }),
    'Combination 1: "AAA" isn\'t one of this product\'s grades, which are empty.',
  )
  assert.match(
    variantsProblem({ product, variants: [{ metal: 'Platinum' }] }) ?? '',
    /isn't one of this product's materials \(No metal, Sterling silver\)/,
  )
})

test('the same combination twice is refused, however it is spaced', () => {
  assert.equal(
    variantsProblem({
      product,
      variants: [
        { size: '8 mm', stone: 'Citrine' },
        { grade: 'AA' },
        { size: '8 mm ', stone: 'Citrine' },
      ],
    }),
    'Combinations 1 and 3 are the same.',
  )
})
