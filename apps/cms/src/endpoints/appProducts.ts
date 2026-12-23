import type { Endpoint, PayloadRequest } from 'payload'

import type { Media, Organization, VigorProduct } from '../payload-types'

import { isShown } from '../vigor/companyProducts'
import { materialsOf } from '../vigor/productVariants'
import { refuseWithoutAppApiKey } from './appApiKey'

/** Prices are in US dollars (VigorProducts' "Price (USD)") */
export const CURRENCY = 'USD'
const DEFAULT_LOCALE = 'en'

/**
 * `GET /api/app/products?locale=en` - the Vigor website's catalog for the VgemsAI app's backend
 * (awoz-api), which searches, filters and sorts it for the app: every product the website shows
 * (published in English and not hidden), and those only for the app, e.g. of companies that manage
 * their own while they're verified, in the catalog's order (Sort order), in the language
 * asked for (`en`, `es`, `fr` or `zh-Hant`). Like on the website, a product shows in English until
 * its translation is published in that language (each language has its own status), and English
 * fills in any text that isn't translated.
 *
 * Unlike the website, it includes each product's price: awoz-api passes it on to signed-in app users
 * only. Server to server only, with `X-API-Key: <APP_API_KEY>` (see ./appApiKey.ts); while
 * APP_API_KEY is empty it answers 404.
 *
 *   { locale: "en", currency: "USD",
 *     products: [{ id, slug, sku, name, category, badge, stones: [], sizes: [], grades: [], metal,
 *                  metals: [], weight, moq, unit, summary, body, price: 120.5 | null, sortOrder,
 *                  createdAt, updatedAt, company: { id, name, country, takesQuotes } | null,
 *                  variants: [{ stone, size, grade, metal, sku, price }],
 *                  image: { url, width, height, alt,
 *                           variants: { max640, max720, max1440: { url, width, height } } } | null,
 *                  images: [like image] }] }
 *
 * - `metals` is every material it comes in, `metal` (the main one) first.
 * - `variants` are the prices and SKUs of combinations ("Prices by combination"): null in a choice
 *   means any, a null price means on request, a null sku the product's. Which one counts for what a
 *   buyer picked: ../vigor/productVariants.ts.
 * - `images` is every photo, `image` first. Their URLs are absolute: the files are on S3, or on this
 *   server.
 */
export const appProductsEndpoint: Endpoint = {
  handler: async (req) => {
    const refused = refuseWithoutAppApiKey(req)

    if (refused) {
      return refused
    }

    const locales = (req.payload.config.localization || undefined)?.localeCodes ?? [DEFAULT_LOCALE]
    const asked = typeof req.query?.locale === 'string' ? req.query.locale : DEFAULT_LOCALE

    if (!locales.includes(asked)) {
      return Response.json(
        { errors: [{ message: `locale must be one of: ${locales.join(', ')}.`, path: 'locale' }] },
        { status: 400 },
      )
    }

    const published = (locale: string) =>
      req.payload.find({
        collection: 'vigor-products',
        // The photos, with their URLs, and the company
        depth: 1,
        fallbackLocale: DEFAULT_LOCALE,
        locale: locale as NonNullable<Parameters<typeof req.payload.find>[0]['locale']>,
        // The price is for editors only (field access); this endpoint's API key check stands in
        overrideAccess: true,
        pagination: false,
        // Nothing else of the company leaves the CMS here, e.g. its contact details
        populate: { companies: { name: true, country: true }, organizations: { name: true } },
        sort: 'sortOrder',
        // As the website sees them, and those only for the app
        where: {
          and: [{ _status: { equals: 'published' } }, { hidden: { not_equals: true } }],
        },
      })

    // The English list decides which products there are; each one in the language asked for where
    // it's published in it
    const [english, translated] = await Promise.all([
      published(DEFAULT_LOCALE),
      asked === DEFAULT_LOCALE ? undefined : published(asked),
    ])
    const { docs: verified } = await req.payload.find({
      collection: 'organizations',
      depth: 0,
      overrideAccess: true,
      pagination: false,
      select: { company: true },
      where: { verification: { equals: 'verified' } },
    })
    const takesQuotes = new Set(verified.map(({ company }) => company))
    const managers = new Map(verified.map(({ id, company }) => [id, (company ?? null) as string]))
    const byId = new Map((translated?.docs ?? []).map((product) => [String(product.id), product]))
    const products = english.docs
      .filter((product) => isShown(product, managers))
      .map((product) => byId.get(String(product.id)) ?? product)

    return Response.json({
      currency: CURRENCY,
      locale: asked,
      products: products.map((product) => toAppProduct(req, product, takesQuotes)),
    })
  },
  method: 'get',
  path: '/app/products',
}

/** Copies only what the app shows, so an editor-only field added later never leaks by accident */
const toAppProduct = (
  req: PayloadRequest,
  product: VigorProduct,
  takesQuotes: Set<Organization['company']>,
) => {
  const images = toAppImages(req, product)

  return {
    id: product.id,
    name: product.name,
    badge: product.badge ?? null,
    body: product.body ?? null,
    category: product.category,
    company: toAppCompany(product.company, takesQuotes),
    createdAt: product.createdAt,
    grades: product.grades ?? [],
    image: images[0] ?? null,
    images,
    metal: product.metal,
    metals: materialsOf(product),
    moq: product.moq,
    price: product.price ?? null,
    sizes: (product.sizes ?? []).map((size) => size.trim()).filter(Boolean),
    sku: product.sku,
    slug: product.slug,
    sortOrder: product.sortOrder ?? null,
    stones: product.stones ?? [],
    summary: product.summary,
    unit: product.unit,
    updatedAt: product.updatedAt,
    variants: (product.variants ?? []).map((variant) => ({
      grade: variant.grade || null,
      metal: variant.metal || null,
      price: variant.price ?? null,
      size: variant.size?.trim() || null,
      sku: variant.sku?.trim() || null,
      stone: variant.stone || null,
    })),
    weight: product.weight ?? null,
  }
}

/**
 * Its name and country, and whether it's verified in the app and so gets quote requests for its products; null
 * without one, or once the company was deleted
 */
const toAppCompany = (
  company: VigorProduct['company'],
  takesQuotes: Set<Organization['company']>,
) =>
  company && typeof company === 'object'
    ? {
        id: company.id,
        name: company.name,
        country: company.country ?? null,
        takesQuotes: takesQuotes.has(company.id),
      }
    : null

/** The product photo, then More photos, each once */
const toAppImages = (req: PayloadRequest, { image, photos }: VigorProduct) => {
  const images = [image, ...(photos ?? [])]
    .map((photo) => toAppImage(req, photo))
    .filter((photo) => photo !== null)

  return images.filter(({ url }, index) => images.findIndex((other) => other.url === url) === index)
}

export const toAppImage = (req: PayloadRequest, image: VigorProduct['image']) => {
  if (!image || typeof image !== 'object' || !image.url) {
    return null
  }

  const media = image as Media
  const variants = Object.fromEntries(
    Object.entries(media.variants ?? {})
      .filter(([, variant]) => variant?.url)
      .map(([name, variant]) => [
        name,
        {
          height: variant?.height ?? null,
          url: absolute(req, variant!.url!),
          width: variant?.width ?? null,
        },
      ]),
  )

  return {
    alt: media.alt,
    height: media.height ?? null,
    url: absolute(req, media.url!),
    variants,
    width: media.width ?? null,
  }
}

/** Files on this server come with a path only: the app needs the whole address */
const absolute = (req: PayloadRequest, url: string) =>
  /^https?:\/\//.test(url) ? url : `${req.payload.config.serverURL ?? ''}${url}`
