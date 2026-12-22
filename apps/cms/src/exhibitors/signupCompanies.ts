import type {
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
  Payload,
  PayloadRequest,
  Where,
} from 'payload'

import type { Client, Company, EventExhibitor, Organization } from '../payload-types'

import {
  isCompanyName,
  matchSignup,
  namesAlike,
  normalizeName,
  websiteDomain,
  withSources,
} from './companyMatching'
import { findCandidates } from './findCandidates'

/**
 * Companies from sign-ups in the VgemsAI app and on the Vigor website, on the same list as the exhibitors
 * found at events (../collections/Companies.ts), so that a product can have either as its company.
 *
 * Every sign-up arrives as a client (../endpoints/appClients.ts), and every company made in the app as an
 * organization (../endpoints/appOrganizations.ts). Each is matched to the list like a found exhibitor: linked
 * to the company it is, or put on the list as a new one. When an exhibitor list has that company later, the
 * exhibitor search finds this record, so its events show up by themselves.
 *
 * Anyone can sign up with any company name, so a sign-up:
 * - never changes a company that's on the list already; the link is only for the team, and no proof that the
 *   person works there;
 * - adds a company as "New sign-up", which neither the app nor the website shows (`isListed`) until the team
 *   has checked it or an event has it as an exhibitor;
 * - adds only the name and the country. The website and the city are suggestions for the team; the person's
 *   name, email, phone and street stay in the client.
 *
 * `linkClientToCompany` and `linkOrganizationToCompany` only log what goes wrong: the sign-up itself is saved
 * by then, and awoz-api would send it again and hold up the others.
 */

/** Companies the app and the website may show, and the exhibitor search may read about */
export const isListed: Where = { reviewStatus: { not_equals: 'newSignup' } }

/** Changes the app doesn't see: awoz-api needn't drop its cache of the companies */
const unseen = { fromAwozApi: true }

const idOf = (value: { id: string } | null | string | undefined) =>
  value && typeof value === 'object' ? value.id : (value ?? null)

/** The company of a sign-up, made when it isn't on the list; null when it names none */
const companyOf = async ({
  city,
  country,
  domain,
  name,
  payload,
  website,
}: {
  city?: null | string
  country?: null | string
  /** Of a verified email: only to find the company with */
  domain?: null | string
  name: string
  payload: Payload
  website?: null | string
}): Promise<null | string> => {
  if (!isCompanyName(name)) {
    return null
  }

  const signup = { name, country, website: website || domain }
  const candidates = await findCandidates({ details: signup, payload })
  const { company, possibleDuplicates } = matchSignup(
    signup,
    candidates.map((candidate) => ({
      ...candidate,
      // What a colleague entered finds the company too, though the team hasn't checked it
      website:
        candidate.website ||
        (candidate.suggestions?.from === 'signup' ? candidate.suggestions.website : null),
    })),
  )
  const existing = candidates.find((candidate) => candidate.id === company?.id)

  if (existing) {
    if (!existing.origins?.includes('signup')) {
      await payload.update({
        id: existing.id,
        collection: 'companies',
        context: unseen,
        data: { origins: [...(existing.origins ?? []), 'signup'] },
        depth: 0,
        overrideAccess: true,
      })
    }
    return existing.id
  }

  const now = new Date().toISOString()
  const ownWebsite = websiteDomain(website) ? website : null
  const created = await payload.create({
    collection: 'companies',
    context: unseen,
    data: {
      name,
      country,
      fieldSources: country
        ? withSources([], ['country'], { confidence: 'medium', seenAt: now, sourceKind: 'signup' })
        : [],
      origins: ['signup'],
      possibleDuplicates: possibleDuplicates.map(({ id }) => id).slice(0, 10),
      reviewStatus: 'newSignup',
      ...(ownWebsite || city
        ? { suggestions: { city, foundAt: now, from: 'signup' as const, website: ownWebsite } }
        : {}),
    },
    depth: 0,
    overrideAccess: true,
  })

  return created.id
}

/** Links a client from a sign-up to its company. Also after its company, country or website changed. */
export const linkClientToCompany = async (args: { client: Client; payload: Payload }) => {
  try {
    await linkClient(args)
  } catch (err) {
    args.payload.logger.error({
      err,
      msg: `Could not link client ${args.client.id} to its company`,
    })
  }
}

const linkClient = async ({ client, payload }: { client: Client; payload: Payload }) => {
  const before = idOf(client.companyRecord)
  const company = await companyOf({
    name: client.company,
    city: client.address?.city,
    country: client.address?.country,
    payload,
    website: client.website,
  })

  if (company === before) {
    return
  }
  await payload.update({
    id: client.id,
    collection: 'clients',
    data: { companyRecord: company },
    depth: 0,
    overrideAccess: true,
  })
  await releaseCompany({ id: before, payload })
}

/**
 * Links a company made in the app to its company here: the one its people signed up with when the names are
 * alike, else like a sign-up. Not while none of its people has a client: their sign-ups arrive on their own,
 * and link it then. A verified one (./verifiedCompanies.ts) keeps the company it was verified for.
 */
export const linkOrganizationToCompany = async (args: {
  organization: Organization
  payload: Payload
}) => {
  try {
    await linkOrganization(args)
  } catch (err) {
    args.payload.logger.error({
      err,
      msg: `Could not link organization ${args.organization.id} to its company`,
    })
  }
}

const linkOrganization = async ({
  organization,
  payload,
}: {
  organization: Organization
  payload: Payload
}) => {
  if (organization.verification === 'verified' && organization.company) {
    return
  }

  const members = organization.members ?? []
  // Its admins first: they made it
  const ids = [
    ...members.filter(({ role }) => role === 'admin'),
    ...members.filter(({ role }) => role !== 'admin'),
  ].flatMap(({ client }) => idOf(client) ?? [])
  const { docs } = await payload.find({
    collection: 'clients',
    depth: 1,
    overrideAccess: true,
    pagination: false,
    where: { id: { in: ids } },
  })
  const clients = ids.flatMap((id) => docs.find((client) => client.id === id) ?? [])

  if (!clients.length) {
    return
  }

  const theirs = clients.flatMap(({ companyRecord }) =>
    companyRecord && typeof companyRecord === 'object' ? companyRecord : [],
  )
  const alike = theirs.find((company) =>
    namesAlike(normalizeName(company.name), normalizeName(organization.name)),
  )
  const before = idOf(organization.company)
  const company =
    alike?.id ??
    (await companyOf({
      name: organization.name,
      country: clients[0]!.address?.country,
      domain: organization.emailDomain,
      payload,
    }))

  if (company === before) {
    return
  }
  await payload.update({
    id: organization.id,
    collection: 'organizations',
    data: { company },
    depth: 0,
    overrideAccess: true,
  })
  await releaseCompany({ id: before, payload })
}

/**
 * When a sign-up no longer has this company: its account was deleted, or it changed its company. The company
 * is deleted when it was on the list only for that sign-up: not found at an event, no product has it, and the
 * team hasn't edited it. Someone who deletes their account is promised that their company details go too.
 *
 * `except` is the client or organization about to be deleted: this comes first, so that when it fails, trying
 * again does both.
 */
export const releaseCompany = async ({
  id: link,
  except,
  payload,
}: {
  except?: string
  id: { id: string } | null | string | undefined
  payload: Payload
}) => {
  const id = idOf(link)

  if (!id) {
    return
  }

  const company = await payload.findByID({
    id,
    collection: 'companies',
    depth: 0,
    disableErrors: true,
    overrideAccess: true,
  })

  if (!company) {
    return
  }

  const any = async (
    collection: 'clients' | 'event-exhibitors' | 'organizations' | 'vigor-products',
    where: Where,
    draft = false,
  ) => {
    const { docs } = await payload.find({
      collection,
      depth: 0,
      draft,
      limit: 1,
      overrideAccess: true,
      pagination: false,
      where,
    })
    return docs.length > 0
  }

  const others: Where[] = except ? [{ id: { not_equals: except } }] : []

  if (
    (await any('clients', { and: [{ companyRecord: { equals: id } }, ...others] })) ||
    (await any('organizations', { and: [{ company: { equals: id } }, ...others] }))
  ) {
    return
  }

  const origins = (company.origins ?? []).filter((origin) => origin !== 'signup')
  const hasIt = { company: { equals: id } }
  const isKept =
    origins.length > 0 ||
    company.locked ||
    Boolean(company.curatedFields?.length) ||
    (await any('event-exhibitors', hasIt)) ||
    // As published, and as last saved
    (await any('vigor-products', hasIt)) ||
    (await any('vigor-products', hasIt, true))
  const context = company.reviewStatus === 'newSignup' ? unseen : {}

  if (isKept) {
    await payload.update({
      id,
      collection: 'companies',
      context: unseen,
      data: { origins },
      depth: 0,
      overrideAccess: true,
    })
  } else {
    await payload.delete({ id, collection: 'companies', context, overrideAccess: true })
  }
}

/**
 * Companies → after one is deleted, e.g. a duplicate: the clients and organizations that had it have none, and a
 * verified organization waits for the team to say which company it is now
 */
export const unlinkSignups: CollectionAfterDeleteHook<Company> = async ({ id, doc, req }) => {
  await req.payload.update({
    collection: 'clients',
    data: { companyRecord: null },
    depth: 0,
    overrideAccess: true,
    req,
    where: { companyRecord: { equals: id } },
  })
  await req.payload.update({
    collection: 'organizations',
    data: { company: null, verification: 'requested' },
    depth: 0,
    overrideAccess: true,
    req,
    where: { and: [{ company: { equals: id } }, { verification: { equals: 'verified' } }] },
  })
  await req.payload.update({
    collection: 'organizations',
    data: { company: null },
    depth: 0,
    overrideAccess: true,
    req,
    where: { company: { equals: id } },
  })
  return doc
}

/**
 * Event exhibitors → after a company is put on an event, by the exhibitor search or the team: it's from an
 * exhibitor list now, and a new sign-up has been checked with that. Not while only the company says so
 * ("Planned").
 */
export const companyExhibits: CollectionAfterChangeHook<EventExhibitor> = async ({
  doc,
  operation,
  previousDoc,
  req,
}) => {
  const id = idOf(doc.company)
  const isNew =
    operation === 'create' ||
    id !== idOf(previousDoc?.company) ||
    previousDoc?.attendanceStatus === 'planned'

  if (id && isNew && doc.attendanceStatus !== 'planned') {
    await checkSignup({ id, origin: 'exhibitor', payload: req.payload, req })
  }
  return doc
}

/** A new sign-up has been checked, by the team or an exhibitor list; with `origin`, it's also from there */
export const checkSignup = async ({
  id,
  origin,
  payload,
  req,
}: {
  id: string
  origin?: 'exhibitor'
  payload: Payload
  req?: PayloadRequest
}) => {
  const company: Company | null = await payload.findByID({
    id,
    collection: 'companies',
    depth: 0,
    disableErrors: true,
    overrideAccess: true,
    req,
  })
  const isNewSignup = company?.reviewStatus === 'newSignup'
  const isNewOrigin = Boolean(origin && !company?.origins?.includes(origin))

  if (company && (isNewSignup || isNewOrigin)) {
    await payload.update({
      id,
      collection: 'companies',
      data: {
        ...(origin ? { origins: [...new Set([...(company.origins ?? []), origin])] } : {}),
        ...(isNewSignup
          ? { reviewStatus: company.possibleDuplicates?.length ? 'possibleDuplicate' : 'ok' }
          : {}),
      },
      depth: 0,
      overrideAccess: true,
      req,
    })
  }
}
