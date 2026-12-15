import assert from 'node:assert/strict'
import { test } from 'node:test'

import { countsOnCap, formatDollars } from '../src/nhl/types.ts'

const player = { capHit: 2_250_000, fullName: 'Nick Jensen', playerId: 14 }

test('a player in the minors counts for the part of his cap hit that is not buried', () => {
  assert.equal(
    countsOnCap({ ...player, buriedCapHit: 1_025_000, counted: false, rosterStatus: 'MINORS' }),
    1_025_000,
  )
  assert.equal(
    countsOnCap({
      ...player,
      buriedCapHit: 0,
      capHit: 1_000_000,
      counted: false,
      rosterStatus: 'MINORS',
    }),
    0,
  )
})

test('a player who is up counts in full, a prospect not at all', () => {
  assert.equal(
    countsOnCap({ ...player, buriedCapHit: 0, counted: true, rosterStatus: 'ACTIVE' }),
    2_250_000,
  )
  assert.equal(
    countsOnCap({ ...player, buriedCapHit: 0, counted: false, rosterStatus: 'PROSPECT' }),
    0,
  )
})

test('nothing is said when the cap does not list him, or an older API does not say', () => {
  assert.equal(countsOnCap(undefined), null)
  assert.equal(countsOnCap({ ...player, counted: false, rosterStatus: 'MINORS' }), null)
  assert.equal(countsOnCap({ ...player, counted: false, rosterStatus: 'PROSPECT' }), 0)
})

test('exact dollars', () => {
  assert.equal(formatDollars(1_025_000), '$1,025,000')
  assert.equal(formatDollars(-429_523), '-$429,523')
})
