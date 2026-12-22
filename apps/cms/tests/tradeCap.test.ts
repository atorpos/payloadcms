import assert from 'node:assert/strict'
import { test } from 'node:test'

import type { TradeCapSnapshot } from '../src/nhl/trades.ts'

import { capBeforeTrade } from '../src/nhl/trades.ts'

const snapshot = (overrides: Partial<TradeCapSnapshot>): TradeCapSnapshot => ({
  capHit: 90_919_010,
  capSpace: 13_080_990,
  capUpperLimit: 104_000_000,
  contracts: 27,
  id: 1,
  ltirRelief: 0,
  phase: 'BEFORE',
  reportedCapSpace: null,
  retained: 0,
  season: '2026-27',
  team: 'PIT',
  ...overrides,
})

test('should show the cap before the trade as of the AFTER snapshot, changes outside the trade added in', () => {
  const before = snapshot({})
  const after = snapshot({ capHit: 89_969_010, capSpace: 14_030_990, id: 2, outsideChange: 550_000, phase: 'AFTER' })

  const shown = capBeforeTrade({ after, before })

  assert.deepEqual(shown, { capHit: 91_469_010, capSpace: 12_530_990 })
  assert.equal(after.capHit - shown.capHit!, -1_500_000, 'before → after is what the trade did')
})

test('should show the cap before as kept when the API sends no outside change', () => {
  const before = snapshot({})
  const after = snapshot({ capHit: 89_969_010, capSpace: 14_030_990, id: 2, phase: 'AFTER' })

  assert.deepEqual(capBeforeTrade({ after, before }), { capHit: 90_919_010, capSpace: 13_080_990 })
})

test('should show no cap before without a BEFORE snapshot, or without its cap space', () => {
  const after = snapshot({ id: 2, outsideChange: 550_000, phase: 'AFTER' })

  assert.deepEqual(capBeforeTrade({ after, before: undefined }), { capHit: null, capSpace: null })
  assert.deepEqual(capBeforeTrade({ after, before: snapshot({ capSpace: null }) }), {
    capHit: 91_469_010,
    capSpace: null,
  })
})
