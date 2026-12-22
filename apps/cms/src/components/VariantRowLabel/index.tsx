'use client'

import { useRowLabel } from '@payloadcms/ui'

import type { Variant } from '../../vigor/productVariants'

const usDollars = new Intl.NumberFormat('en-US', { currency: 'USD', style: 'currency' })

/**
 * The label of a row in a Vigor product's "Prices by combination", which start collapsed, e.g.
 * "Amethyst · 8 mm · AAA: $12.50" (src/vigor/collections/VigorProducts.ts)
 */
export const VariantRowLabel = () => {
  const { data, rowNumber } = useRowLabel<Variant>()
  const choices = [data?.stone, data?.size, data?.grade, data?.metal].filter(Boolean)

  if (!choices.length) {
    return <span>Combination {(rowNumber ?? 0) + 1}</span>
  }

  return (
    <span>
      {choices.join(' · ')}:{' '}
      {typeof data.price === 'number' ? usDollars.format(data.price) : 'on request'}
    </span>
  )
}
