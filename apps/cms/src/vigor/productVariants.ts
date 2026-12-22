/**
 * What a Vigor product comes in (gemstones, sizes, grades, materials), and the prices and SKUs some
 * combinations of them have of their own ("Prices by combination" in ./collections/VigorProducts.ts).
 * Pure functions.
 *
 * What a buyer picked gets the price and SKU of the variant that fits it best: one whose every filled-in
 * choice is what they picked, with the most choices filled in; among equals, the first. Without one, the
 * product's own. awoz-api (ProductCms.Product.variantFor) and the VgemsAI app (Product.variant(for:))
 * follow the same rule: change it in all three.
 */

export type Variant = {
  grade?: null | string
  metal?: null | string
  price?: null | number
  size?: null | string
  sku?: null | string
  stone?: null | string
}

export type ProductOptions = {
  grades?: null | string[]
  metal?: null | string
  otherMetals?: null | string[]
  sizes?: null | string[]
  stones?: null | string[]
}

/** Every material the product comes in, its main one first */
export const materialsOf = ({ metal, otherMetals }: ProductOptions): string[] => [
  ...new Set([metal, ...(otherMetals ?? [])].filter((name): name is string => Boolean(name))),
]

const CHOICES = [
  { name: 'stone', label: 'gemstones', offered: (product: ProductOptions) => product.stones ?? [] },
  { name: 'size', label: 'sizes', offered: (product: ProductOptions) => product.sizes ?? [] },
  { name: 'grade', label: 'grades', offered: (product: ProductOptions) => product.grades ?? [] },
  { name: 'metal', label: 'materials', offered: materialsOf },
] as const

/**
 * Why the variants can't be saved, for the editor: a row without a choice, a choice the product doesn't
 * come in (e.g. a gemstone since taken off it), or the same combination twice. Undefined when they're fine.
 */
export const variantsProblem = ({
  product,
  variants,
}: {
  product: ProductOptions
  variants: Variant[]
}): string | undefined => {
  const rowOf = new Map<string, number>()

  for (const [index, variant] of variants.entries()) {
    const row = index + 1
    const choices = CHOICES.map(({ name }) => variant[name]?.trim() ?? '')

    if (choices.every((choice) => !choice)) {
      return `Combination ${row}: choose a gemstone, size, grade or material. The price for everything else is the product's own, above.`
    }

    for (const [position, { label, offered }] of CHOICES.entries()) {
      const choice = choices[position]
      const all = offered(product).map((name) => name.trim())

      if (choice && !all.includes(choice)) {
        return `Combination ${row}: "${choice}" isn't one of this product's ${label}${all.length ? ` (${all.join(', ')})` : ', which are empty'}.`
      }
    }

    const key = JSON.stringify(choices)
    const same = rowOf.get(key)

    if (same) {
      return `Combinations ${same} and ${row} are the same.`
    }
    rowOf.set(key, row)
  }

  return undefined
}
