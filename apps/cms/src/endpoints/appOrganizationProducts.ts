import type { Endpoint, PayloadRequest } from 'payload'

import type { Media, Organization } from '../payload-types'
import type { Managed } from '../vigor/companyProducts'
import type { Choices, ProductInput } from '../vigor/productInput'

import { verifiedCompanyOf } from '../exhibitors/verifiedCompanies'
import {
  addPhoto,
  addProduct,
  changeProduct,
  countProducts,
  deleteProduct,
  hasTooManyUploads,
  hasWaitingProducts,
  isSkuTaken,
  MAX_PHOTO_BYTES,
  MAX_PHOTOS,
  MAX_PRODUCTS,
  ownSku,
  photosOf,
  productsManagedBy,
  skuFor,
} from '../vigor/companyProducts'
import { gemstones, grades, metals, productCategories, units } from '../vigor/options'
import { readProduct } from '../vigor/productInput'
import { variantsProblem } from '../vigor/productVariants'
import { refuseWithoutAppApiKey } from './appApiKey'
import { findOrganization, problem } from './appOrganizationListing'
import { CURRENCY, toAppImage } from './appProducts'

/**
 * The products a verified VgemsAI app company manages itself (../vigor/companyProducts.ts). awoz-api checks that the
 * person asking belongs to it, and for changes that they're one of its admins. Server to server only, with
 * `X-API-Key: <APP_API_KEY>` (./appApiKey.ts); while APP_API_KEY is empty they answer 404.
 *
 *   GET    /api/app/organizations/:id/products                      { status, reviewed, currency, products, choices, limits }
 *   POST   /api/app/organizations/:id/products                      a product → 201 { product, asked, organizationId }
 *   PUT    /api/app/organizations/:id/products/:productId           a product, with `photos: [id]` to keep, in order
 *   DELETE /api/app/organizations/:id/products/:productId           204
 *   POST   /api/app/organizations/:id/products/:productId/photos    the bytes of one JPEG, PNG or WebP, at most 5 MB
 *
 * `:id` is the app's ID. A product sent:
 *
 *   { name, category, sku, stones: [], metal, otherMetals: [], sizes: [], grades: [], weight, moq, unit, price,
 *     summary, body, variants: [{ stone, size, grade, metal, sku, price }] }
 *
 * and answered, also with `{ id, photos: [{ id, url, width, height }], review: "waiting" | "approved" | "declined",
 * note, live, updatedAt }`. `live`: it's in the app now, as last approved. `asked`: this company had nothing for the
 * team to review before, and has now.
 */

const choices = Object.fromEntries(
  Object.entries({ categories: productCategories, gemstones, grades, metals, units }).map(
    ([name, options]) => [name, options.map(({ value }) => value)],
  ),
) as Choices

export const appOrganizationProductsEndpoint: Endpoint = {
  handler: async (req) => {
    const refused = refuseWithoutAppApiKey(req)

    if (refused) {
      return refused
    }

    const organization = await findOrganization(req)

    if (!organization) {
      return problem(404, 'Organization not found.', 'organization_not_found')
    }

    const status = organization.verification ?? 'unverified'
    const products = verifiedCompanyOf(organization)
      ? await productsManagedBy(req.payload, organization)
      : []

    return Response.json({
      choices,
      currency: CURRENCY,
      limits: { photoBytes: MAX_PHOTO_BYTES, photos: MAX_PHOTOS, products: MAX_PRODUCTS },
      products: products.map((managed) => toOwnProduct(req, organization, managed)),
      reviewed: !organization.publishesDirectly,
      status,
    })
  },
  method: 'get',
  path: '/app/organizations/:id/products',
}

export const appOrganizationProductAddEndpoint: Endpoint = {
  handler: async (req) => {
    const found = await findManager(req)

    if (found instanceof Response) {
      return found
    }

    const { organization } = found
    const read = await readBody(req)

    if ('refused' in read) {
      return read.refused
    }
    if ((await countProducts(req.payload, organization)) >= MAX_PRODUCTS) {
      return problem(409, `A company can have ${MAX_PRODUCTS} products.`, 'too_many_products')
    }
    if (await isSkuTaken(req.payload, skuFor(organization, read.input))) {
      return skuTaken()
    }

    const waited = await hasWaitingProducts(req.payload, organization)
    const { id } = await addProduct({ input: read.input, organization, payload: req.payload })

    return answer({ id, organization, req, status: 201, waited })
  },
  method: 'post',
  path: '/app/organizations/:id/products',
}

export const appOrganizationProductSaveEndpoint: Endpoint = {
  handler: async (req) => {
    const found = await findOwn(req)

    if (found instanceof Response) {
      return found
    }

    const { managed, organization } = found
    const { product } = managed
    const read = await readBody(req)

    if ('refused' in read) {
      return read.refused
    }

    const { photos } = read
    const current = photosOf(product)

    if (
      photos &&
      (new Set(photos).size !== photos.length || photos.some((id) => !current.includes(id)))
    ) {
      return problem(400, 'photos must be some of the photos it has.', 'invalid', 'photos')
    }
    if (await isSkuTaken(req.payload, skuFor(organization, read.input, product), product.id)) {
      return skuTaken()
    }

    const waited = await hasWaitingProducts(req.payload, organization)

    await changeProduct({
      input: read.input,
      managed,
      organization,
      payload: req.payload,
      photos,
    })

    return answer({ id: product.id, organization, req, waited })
  },
  method: 'put',
  path: '/app/organizations/:id/products/:productId',
}

export const appOrganizationProductDeleteEndpoint: Endpoint = {
  handler: async (req) => {
    const found = await findOwn(req)

    if (found instanceof Response) {
      return found
    }

    await deleteProduct({
      organization: found.organization,
      payload: req.payload,
      product: found.managed.product,
    })

    return new Response(null, { status: 204 })
  },
  method: 'delete',
  path: '/app/organizations/:id/products/:productId',
}

export const appOrganizationProductPhotoEndpoint: Endpoint = {
  handler: async (req) => {
    const found = await findOwn(req)

    if (found instanceof Response) {
      return found
    }

    const { managed, organization } = found
    const { product } = managed

    if (Number(req.headers.get('content-length') ?? 0) > MAX_PHOTO_BYTES) {
      return photoTooLarge()
    }
    if (
      photosOf(product).length >= MAX_PHOTOS ||
      (await hasTooManyUploads(req.payload, organization))
    ) {
      return problem(409, `A product can have ${MAX_PHOTOS} photos.`, 'too_many_photos')
    }

    const bytes = Buffer.from((await req.arrayBuffer?.()) ?? new ArrayBuffer(0))

    if (bytes.length > MAX_PHOTO_BYTES) {
      return photoTooLarge()
    }

    const waited = await hasWaitingProducts(req.payload, organization)

    return (await addPhoto({ bytes, managed, organization, payload: req.payload }))
      ? answer({ id: product.id, organization, req, status: 201, waited })
      : problem(400, 'This is no photo that can be read: send a JPEG, PNG or WebP.', 'not_a_photo')
  },
  method: 'post',
  path: '/app/organizations/:id/products/:productId/photos',
}

const readBody = async (
  req: PayloadRequest,
): Promise<{ input: ProductInput; photos?: string[] } | { refused: Response }> => {
  const body = (await req.json?.().catch(() => null)) as null | Record<string, unknown>
  const read = readProduct({ body, choices, variantsProblem })

  if ('problem' in read) {
    return { refused: problem(400, read.problem.message, 'invalid', read.problem.path) }
  }
  return {
    input: read.input,
    photos: Array.isArray(body?.photos) ? body.photos.map(String) : undefined,
  }
}

const skuTaken = () =>
  problem(409, 'Another product of the company has this SKU.', 'sku_taken', 'sku')

const photoTooLarge = () =>
  problem(413, `A photo can have ${MAX_PHOTO_BYTES / 1024 / 1024} MB.`, 'photo_too_large')

/** The verified organization, or the refusal */
const findManager = async (
  req: PayloadRequest,
): Promise<{ organization: Organization } | Response> => {
  const refused = refuseWithoutAppApiKey(req)

  if (refused) {
    return refused
  }

  const organization = await findOrganization(req)

  return organization && verifiedCompanyOf(organization)
    ? { organization }
    : problem(403, 'The organization is not verified.', 'company_not_verified')
}

/** With the product, if it's this organization's */
const findOwn = async (
  req: PayloadRequest,
): Promise<{ managed: Managed; organization: Organization } | Response> => {
  const found = await findManager(req)

  if (found instanceof Response) {
    return found
  }

  const { organization } = found
  const managed = await findProduct(req, organization, String(req.routeParams?.productId))

  return managed
    ? { managed, organization }
    : problem(404, 'Product not found.', 'product_not_found')
}

const findProduct = async (req: PayloadRequest, organization: Organization, id: string) =>
  (await productsManagedBy(req.payload, organization)).find(({ product }) => product.id === id)

const answer = async ({
  id,
  organization,
  req,
  status = 200,
  waited,
}: {
  id: string
  organization: Organization
  req: PayloadRequest
  status?: number
  waited: boolean
}) => {
  const managed = await findProduct(req, organization, id)

  return managed
    ? Response.json(
        {
          asked: !waited && managed.product.review === 'waiting',
          organizationId: organization.id,
          product: toOwnProduct(req, organization, managed),
        },
        { status },
      )
    : problem(404, 'Product not found.', 'product_not_found')
}

/** Copies only what the company put in, and what the team answered */
const toOwnProduct = (
  req: PayloadRequest,
  organization: Organization,
  { live, product }: Managed,
) => ({
  id: product.id,
  name: product.name,
  body: product.body ?? null,
  category: product.category,
  grades: product.grades ?? [],
  live,
  metal: product.metal,
  moq: product.moq,
  note: product.review === 'declined' ? (product.reviewNote ?? null) : null,
  otherMetals: product.otherMetals ?? [],
  photos: [product.image, ...(product.photos ?? [])].flatMap((photo) => {
    const image = toAppImage(req, photo)

    if (!image) {
      return []
    }

    const { height, url, width } = image.variants.max720 ?? image

    return [{ id: (photo as Media).id, height, url, width }]
  }),
  price: product.price ?? null,
  review: product.review ?? 'approved',
  sizes: product.sizes ?? [],
  sku: ownSku(organization, product),
  stones: product.stones ?? [],
  summary: product.summary,
  unit: product.unit,
  updatedAt: product.updatedAt,
  variants: (product.variants ?? []).map(({ grade, metal, price, size, sku, stone }) => ({
    grade: grade || null,
    metal: metal || null,
    price: price ?? null,
    size: size || null,
    sku: sku || null,
    stone: stone || null,
  })),
  weight: product.weight ?? null,
})
