import type {
  CollectionBeforeChangeHook,
  Payload,
  RelationshipFieldSingleValidation,
} from 'payload'

import { ValidationError } from 'payload'
import { relationship } from 'payload/shared'
import sharp from 'sharp'

import type { Organization, VigorProduct } from '../payload-types'
import type { ProductInput } from './productInput'

import { verifiedCompanyOf } from '../exhibitors/verifiedCompanies'
import { slugOf, withoutPrefix, withPrefix } from './productInput'

/**
 * Products that verified companies manage themselves in the VgemsAI app ("Managed by" on the product), through
 * ../endpoints/appOrganizationProducts.ts. What a company adds or changes is a draft the team reviews: publishing
 * it approves it, and until then the app keeps showing what was published before. For a company with "Publish
 * products without review" it's published right away.
 *
 * Only shown while the company is verified for the one the product names (../endpoints/appProducts.ts, and the
 * products' read access for the website).
 */

export const MAX_PRODUCTS = 100
export const MAX_PHOTOS = 10
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024
/** Of all its products, with those it took off again */
const MAX_UPLOADS = 1500
/** The longer side: the app shows at most 1440 pixels */
const PHOTO_SIDE = 2400
/** After the team's own products, which start at 0 */
const SORT_ORDER = 10_000

const fromAwozApi = { fromAwozApi: true }

const idOf = (value: { id: string } | null | string | undefined) =>
  value && typeof value === 'object' ? value.id : (value ?? null)

const locale = 'en' as const

/** Products → before one is saved: the company it's from is its manager's, and publishing it approves it */
export const prepareManagedProduct: CollectionBeforeChangeHook<VigorProduct> = async ({
  data,
  originalDoc,
  req,
}) => {
  const manager = idOf('managedBy' in data ? data.managedBy : originalDoc?.managedBy)

  if (!manager) {
    data.review = null
    data.reviewNote = null
    return data
  }
  if (manager !== idOf(originalDoc?.managedBy)) {
    const organization = await req.payload.findByID({
      id: manager,
      collection: 'organizations',
      depth: 0,
      disableErrors: true,
      overrideAccess: true,
      req,
    })
    const company = organization && verifiedCompanyOf(organization)

    if (company) {
      data.company = company
    }
  }
  if (data._status === 'published') {
    if (data.review === 'declined') {
      throw new ValidationError({
        collection: 'vigor-products',
        errors: [
          {
            message: 'Declined: save it as a draft, or choose Approved to publish it.',
            path: 'review',
          },
        ],
        req,
      })
    }
    data.review = 'approved'
    data.reviewNote = null
  } else {
    data.review ??= originalDoc?.review ?? 'approved'
  }
  return data
}

/** Products → Managed by: only a verified company can */
export const validateManager: RelationshipFieldSingleValidation = async (value, options) => {
  const { previousValue, req } = options
  const id = idOf(value as never)

  if (id && id !== idOf(previousValue as never)) {
    const organization = await req.payload.findByID({
      id,
      collection: 'organizations',
      depth: 0,
      disableErrors: true,
      overrideAccess: true,
      req,
    })

    if (!organization || !verifiedCompanyOf(organization)) {
      return 'Verify this company first, under Business → Organizations.'
    }
  }
  return relationship(value, options)
}

/** As the company last left them, newest first; `live` ones are in the app, maybe as they were before that */
export const productsManagedBy = async (payload: Payload, organization: Organization) => {
  const query = {
    collection: 'vigor-products',
    locale,
    overrideAccess: true,
    pagination: false,
    populate: { companies: { name: true }, organizations: { name: true } },
    sort: '-createdAt',
    where: { managedBy: { equals: organization.id } },
  } as const
  const [latest, published] = await Promise.all([
    payload.find({ ...query, depth: 1, draft: true }),
    payload.find({
      ...query,
      depth: 0,
      select: { company: true, hidden: true },
      where: { and: [query.where, { _status: { equals: 'published' } }] },
    }),
  ])
  const publishedAs = new Map(published.docs.map((product) => [product.id, product]))
  const company = verifiedCompanyOf(organization)

  // The latest version can be one the team took from the company
  return latest.docs
    .filter((product) => idOf(product.managedBy) === organization.id)
    .map((product) => {
      const shown = publishedAs.get(product.id)

      return {
        live: Boolean(shown && !shown.hidden && idOf(shown.company) === company),
        product,
        published: Boolean(shown),
      }
    })
}

export type Managed = Awaited<ReturnType<typeof productsManagedBy>>[number]

export const countProducts = async (payload: Payload, organization: Organization) =>
  (
    await payload.count({
      collection: 'vigor-products',
      overrideAccess: true,
      where: { managedBy: { equals: organization.id } },
    })
  ).totalDocs

/** Whether another product, as published or as last changed, has this SKU */
export const isSkuTaken = async (payload: Payload, sku: string, except?: string) => {
  const found = await Promise.all(
    [false, true].map((draft) =>
      payload.find({
        collection: 'vigor-products',
        depth: 0,
        draft,
        limit: 2,
        overrideAccess: true,
        pagination: false,
        select: { sku: true },
        where: { sku: { equals: sku } },
      }),
    ),
  )

  return found.some(({ docs }) => docs.some(({ id }) => id !== except))
}

/** Every SKU is unique in the catalog, and two companies can both have an "R-100": theirs start with their number */
export const skuFor = (organization: Organization, input: ProductInput, product?: VigorProduct) =>
  product && input.sku === ownSku(organization, product)
    ? product.sku
    : withPrefix(organization.appOrganizationId, input.sku)

/** As the company wrote it */
export const ownSku = (organization: Organization, { sku }: Pick<VigorProduct, 'sku'>) =>
  withoutPrefix(organization.appOrganizationId, sku ?? '')

const saving = (organization: Organization) =>
  organization.publishesDirectly
    ? { data: { _status: 'published' as const, review: 'approved' as const }, draft: false }
    : { data: { _status: 'draft' as const, review: 'waiting' as const }, draft: true }

export const addProduct = async ({
  input,
  organization,
  payload,
}: {
  input: ProductInput
  organization: Organization
  payload: Payload
}) => {
  const { data, draft } = saving(organization)
  const sku = skuFor(organization, input)
  const { sku: _, ...fields } = input

  return payload.create({
    collection: 'vigor-products',
    context: fromAwozApi,
    data: {
      ...fields,
      ...data,
      // The team can also show it on the Vigor website
      appOnly: true,
      company: verifiedCompanyOf(organization),
      managedBy: organization.id,
      sku,
      slug: await freeSlug(payload, slugOf(input.name, sku)),
      sortOrder: SORT_ORDER,
    },
    depth: 0,
    draft: draft as false,
    locale,
    overrideAccess: true,
  })
}

/** The address, unless an earlier product has it that got another SKU since */
const freeSlug = async (payload: Payload, slug: string) => {
  const { totalDocs } = await payload.count({
    collection: 'vigor-products',
    overrideAccess: true,
    where: { slug: { equals: slug } },
  })

  return totalDocs ? `${slug}-${crypto.randomUUID().slice(0, 6)}` : slug
}

/** @param photos the ones to keep, in this order; undefined leaves them */
export const changeProduct = async ({
  input,
  managed: { product, published },
  organization,
  payload,
  photos,
}: {
  input?: ProductInput
  managed: Managed
  organization: Organization
  payload: Payload
  photos?: string[]
}) => {
  const { data, draft } = saving(organization)

  await payload.update({
    id: product.id,
    collection: 'vigor-products',
    context: fromAwozApi,
    data: {
      ...(input && { ...input, sku: skuFor(organization, input, product) }),
      ...(photos && { image: photos[0] ?? null, photos: photos.slice(1) }),
      ...data,
      company: verifiedCompanyOf(organization),
    },
    depth: 0,
    // Next to what's published; otherwise in its place, or the SKU it had stays taken
    draft: (draft && published) as false,
    locale,
    overrideAccess: true,
  })
  if (photos) {
    const removed = photosOf(product).filter((id) => !photos.includes(id))

    await deleteUnusedPhotos({ ids: removed, organization, payload })
  }
}

export const deleteProduct = async ({
  organization,
  payload,
  product,
}: {
  organization: Organization
  payload: Payload
  product: VigorProduct
}) => {
  const published = await payload.findByID({
    id: product.id,
    collection: 'vigor-products',
    depth: 0,
    disableErrors: true,
    overrideAccess: true,
  })

  await payload.delete({
    id: product.id,
    collection: 'vigor-products',
    context: fromAwozApi,
    depth: 0,
    overrideAccess: true,
  })
  await deleteUnusedPhotos({
    ids: [...new Set([...photosOf(product), ...(published ? photosOf(published) : [])])],
    organization,
    payload,
  })
}

/** Their IDs, the main one first */
export const photosOf = ({ image, photos }: Pick<VigorProduct, 'image' | 'photos'>) => [
  ...new Set([image, ...(photos ?? [])].map((photo) => idOf(photo)).filter((id) => id !== null)),
]

/**
 * A new photo at the end; undefined when the bytes aren't a photo. It's drawn anew, so nothing else that was in the
 * file, e.g. where it was taken, gets on the internet.
 */
export const addPhoto = async ({
  bytes,
  managed,
  organization,
  payload,
}: {
  bytes: Buffer
  managed: Managed
  organization: Organization
  payload: Payload
}) => {
  const { product } = managed
  const data = await redrawn(bytes).catch(() => undefined)

  if (!data) {
    return undefined
  }

  const media = await payload.create({
    collection: 'media',
    context: fromAwozApi,
    data: { addedBy: organization.id, alt: product.name },
    depth: 0,
    file: {
      name: `product-${organization.appOrganizationId}-${crypto.randomUUID()}.jpg`,
      data,
      mimetype: 'image/jpeg',
      size: data.length,
    },
    overrideAccess: true,
  })

  await changeProduct({
    managed,
    organization,
    payload,
    photos: [...photosOf(product), media.id],
  })
  return media
}

/** Undefined for other formats, e.g. SVG; fails when they aren't an image. Async, as sharp throws at once for some, e.g. for no bytes */
const redrawn = async (bytes: Buffer) => {
  const photo = sharp(bytes, { limitInputPixels: 60_000_000 })
  const { format } = await photo.metadata()

  if (!['jpeg', 'png', 'webp'].includes(format)) {
    return undefined
  }
  return photo
    .rotate()
    .resize({ fit: 'inside', height: PHOTO_SIDE, width: PHOTO_SIDE, withoutEnlargement: true })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 86 })
    .toBuffer()
}

export const hasTooManyUploads = async (payload: Payload, organization: Organization) =>
  (
    await payload.count({
      collection: 'media',
      overrideAccess: true,
      where: { addedBy: { equals: organization.id } },
    })
  ).totalDocs >= MAX_UPLOADS

/** Those the company uploaded that no product shows any more, neither as published nor as last changed */
const deleteUnusedPhotos = async ({
  ids,
  organization,
  payload,
}: {
  ids: string[]
  organization: Organization
  payload: Payload
}) => {
  if (!ids.length) {
    return
  }

  const used = await Promise.all(
    [false, true].map((draft) =>
      payload.find({
        collection: 'vigor-products',
        depth: 0,
        draft,
        overrideAccess: true,
        pagination: false,
        select: { image: true, photos: true },
        where: { or: [{ image: { in: ids } }, { photos: { in: ids } }] },
      }),
    ),
  )
  const keep = used.flatMap(({ docs }) => docs.flatMap(photosOf))
  const { docs: unused } = await payload.find({
    collection: 'media',
    depth: 0,
    overrideAccess: true,
    pagination: false,
    select: {},
    where: { and: [{ id: { in: ids } }, { addedBy: { equals: organization.id } }] },
  })

  for (const { id } of unused.filter((media) => !keep.includes(media.id))) {
    await payload
      .delete({ id, collection: 'media', overrideAccess: true })
      .catch((err: unknown) =>
        payload.logger.warn({ err, msg: `Could not delete the unused photo ${id}` }),
      )
  }
}

/** Whether the team has something of this company to look at */
export const hasWaitingProducts = async (payload: Payload, organization: Organization) =>
  (
    await payload.find({
      collection: 'vigor-products',
      depth: 0,
      draft: true,
      limit: 1,
      overrideAccess: true,
      pagination: false,
      select: {},
      where: {
        and: [{ managedBy: { equals: organization.id } }, { review: { equals: 'waiting' } }],
      },
    })
  ).docs.length > 0

/** Keeps those of verified companies, for the company the product names; every other product has no manager */
export const isShown = (product: VigorProduct, verified: Map<string, null | string>) => {
  const manager = idOf(product.managedBy)

  return !manager || (verified.has(manager) && verified.get(manager) === idOf(product.company))
}
