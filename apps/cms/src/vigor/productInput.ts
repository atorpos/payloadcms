import type { VigorProduct } from '../payload-types'
import type { ProductOptions, Variant } from './productVariants'

/**
 * Reads the product a company sends from the VgemsAI app: drafts are saved without checking, so everything is
 * checked here. Pure functions; the choices and the rule for combinations are passed in, so tests can load it.
 */

type Several<TName extends 'grades' | 'otherMetals' | 'sizes' | 'stones' | 'variants'> =
  NonNullable<VigorProduct[TName]>

export type Choices = {
  categories: VigorProduct['category'][]
  gemstones: Several<'stones'>
  grades: Several<'grades'>
  metals: VigorProduct['metal'][]
  units: VigorProduct['unit'][]
}

export type ProductInput = {
  body: null | string
  category: VigorProduct['category']
  grades: Several<'grades'>
  metal: VigorProduct['metal']
  moq: number
  name: string
  otherMetals: Several<'otherMetals'>
  price: null | number
  sizes: string[]
  sku: string
  stones: Several<'stones'>
  summary: string
  unit: VigorProduct['unit']
  variants: Several<'variants'>
  weight: null | string
}

type Problem = { message: string; path: string }

const LIMITS = { name: 120, body: 5000, size: 40, sku: 40, summary: 500, weight: 200 }
const MAX_SIZES = 60
const MAX_VARIANTS = 200
const MAX_PRICE = 10_000_000
const MAX_MOQ = 1_000_000

/** The product, or the first thing wrong with it */
export const readProduct = ({
  body,
  choices,
  variantsProblem,
}: {
  body: unknown
  choices: Choices
  variantsProblem: (args: { product: ProductOptions; variants: Variant[] }) => string | undefined
}): { input: ProductInput } | { problem: Problem } => {
  const given = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  const problems: Problem[] = []
  const wrong = (path: string, message: string) => {
    problems.push({ message, path })
  }

  const text = (
    path: keyof typeof LIMITS,
    { lines = false, required = false } = {},
  ): null | string => {
    const value = given[path]

    if (value !== undefined && value !== null && typeof value !== 'string') {
      wrong(path, `${path} must be text.`)
      return null
    }

    const clean = lines ? cleanLines(value ?? '') : cleanLine(value ?? '')

    if (required && !clean) {
      wrong(path, `${path} is required.`)
    } else if (clean.length > LIMITS[path]) {
      wrong(path, `${path} can have at most ${LIMITS[path]} characters.`)
    }
    return clean || null
  }

  const one = <TChoice extends string>(path: string, allowed: TChoice[]): TChoice => {
    const value = allowed.find((choice) => choice === given[path])

    if (!value) {
      wrong(path, `${path} must be one of the choices.`)
    }
    // Not used then
    return value ?? allowed[0]
  }

  const several = <TChoice extends string>(
    path: string,
    allowed: TChoice[],
    required = false,
  ): TChoice[] => {
    const value = given[path] ?? []

    if (!Array.isArray(value) || value.some((item) => !allowed.includes(item))) {
      wrong(path, `${path} must be some of the choices.`)
      return []
    }
    if (required && !value.length) {
      wrong(path, `${path} needs at least one.`)
    }
    // In the order of the choices, each once
    return allowed.filter((item) => value.includes(item))
  }

  const price = (value: unknown, path: string): null | number => {
    if (value === undefined || value === null) {
      return null
    }
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > MAX_PRICE) {
      wrong(path, `${path} must be a price of 0 or more.`)
      return null
    }
    return Math.round(value * 100) / 100
  }

  const sizes = (): string[] => {
    const value = given.sizes ?? []

    if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
      wrong('sizes', 'sizes must be a list of texts.')
      return []
    }

    const clean = [...new Set(value.map((item: string) => cleanLine(item)).filter(Boolean))]

    if (clean.length > MAX_SIZES || clean.some((size) => size.length > LIMITS.size)) {
      wrong('sizes', `sizes can be at most ${MAX_SIZES}, of ${LIMITS.size} characters each.`)
    }
    return clean
  }

  const moq = given.moq ?? 1

  if (typeof moq !== 'number' || !Number.isInteger(moq) || moq < 1 || moq > MAX_MOQ) {
    wrong('moq', 'moq must be a whole number of 1 or more.')
  }

  const metal = one('metal', choices.metals)
  const input: ProductInput = {
    name: text('name', { required: true }) ?? '',
    body: text('body', { lines: true }),
    category: one('category', choices.categories),
    grades: several('grades', choices.grades),
    metal,
    moq: typeof moq === 'number' ? moq : 1,
    otherMetals: several('otherMetals', choices.metals).filter((name) => name !== metal),
    price: price(given.price, 'price'),
    sizes: sizes(),
    sku: text('sku', { required: true }) ?? '',
    stones: several('stones', choices.gemstones, true),
    summary: text('summary', { lines: true, required: true }) ?? '',
    unit: one('unit', choices.units),
    variants: [],
    weight: text('weight'),
  }

  const variants = given.variants ?? []

  if (!Array.isArray(variants) || variants.length > MAX_VARIANTS) {
    wrong('variants', `variants must be a list of at most ${MAX_VARIANTS}.`)
  } else {
    const part = (value: unknown) =>
      typeof value === 'string' && cleanLine(value) ? cleanLine(value) : null

    const given: Variant[] = variants.map((variant: null | Record<string, unknown>, index) => ({
      grade: part(variant?.grade),
      metal: part(variant?.metal),
      price: price(variant?.price, `variants.${index}.price`),
      size: part(variant?.size),
      sku: part(variant?.sku)?.slice(0, LIMITS.sku) ?? null,
      stone: part(variant?.stone),
    }))

    const problem = variantsProblem({ product: input, variants: given })

    if (problem) {
      wrong('variants', problem)
    }
    // Every part is one of the product's own choices, or there's a problem
    input.variants = given as ProductInput['variants']
  }

  return problems[0] ? { problem: problems[0] } : { input }
}

const cleanLine = (value: string) => value.replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, ' ').trim()

/** Keeps line breaks, at most one blank line in a row */
const cleanLines = (value: string) =>
  value
    .replace(/\r\n?|[\p{Zl}\p{Zp}]/gu, '\n')
    .replace(/[^\P{Cc}\n]+/gu, ' ')
    .replace(/[^\S\n]*\n[^\S\n]*/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

export const withPrefix = (organization: number, sku: string) => `${organization}-${sku}`

export const withoutPrefix = (organization: number, sku: string) =>
  sku.startsWith(`${organization}-`) ? sku.slice(`${organization}-`.length) : sku

/** Its address on the website, once: names can be the same, and some have no Latin letters */
export const slugOf = (name: string, sku: string) =>
  [name, sku]
    .map((part) =>
      part
        .normalize('NFKD')
        .replace(/\p{M}+/gu, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, ''),
    )
    .filter(Boolean)
    .join('-')
