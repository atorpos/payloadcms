import type {
  CollectionAfterChangeHook,
  CollectionBeforeChangeHook,
  Payload,
  PayloadRequest,
  RequestContext,
} from 'payload'

import { ValidationError } from 'payload'

import type { Event, EventExhibitor, Organization } from '../payload-types'

import { localDay } from '../zonedTime'
import { namesAlike, normalizeName } from './companyMatching'
import { checkSignup } from './signupCompanies'

/**
 * Companies in the VgemsAI app (organizations) that may act for a company on the list. Anyone can make a company
 * in the app with any name, so the link by name (./signupCompanies.ts) gives no rights. Only a verified one:
 * - says which shows it will exhibit at: attendance "Planned" (../endpoints/appOrganizationListing.ts);
 * - gets the quote requests for its products by email, from awoz-api.
 *
 * It's verified when an admin asks for it in the app and its email domain, which awoz-api sets only from a
 * verified email, is the domain of the company's website on the list. The website is never from a sign-up the
 * team hasn't checked. Otherwise the team decides, under Business → Organizations. Verified, it stays so, and
 * linked to the same company whatever it's renamed to, until the team changes it.
 */

const idOf = (value: { id: string } | null | string | undefined) =>
  value && typeof value === 'object' ? value.id : (value ?? null)

/** The company it may act for; null while it isn't verified */
export const verifiedCompanyOf = (organization: Organization) =>
  organization.verification === 'verified' ? idOf(organization.company) : null

/** An admin asks in the app: verified by the email domain, or else the team is asked. The team's "no" stays. */
export const requestVerification = async ({
  context,
  organization,
  payload,
}: {
  context: RequestContext
  organization: Organization
  payload: Payload
}): Promise<Organization> => {
  const status = organization.verification ?? 'unverified'

  if (status === 'verified' || status === 'declined') {
    return organization
  }

  const company = await companyAtDomain({ organization, payload })

  if (!company && status === 'requested') {
    return organization
  }

  return payload.update({
    id: organization.id,
    collection: 'organizations',
    context,
    data: company
      ? { company, verification: 'verified', verifiedBy: 'emailDomain' }
      : { requestedAt: new Date().toISOString(), verification: 'requested' },
    depth: 0,
    overrideAccess: true,
  })
}

/** The company on the list whose website is at the organization's email domain: the linked one, or one named alike */
const companyAtDomain = async ({
  organization,
  payload,
}: {
  organization: Organization
  payload: Payload
}) => {
  const domain = organization.emailDomain?.toLowerCase()

  if (!domain) {
    return null
  }

  const { docs } = await payload.find({
    collection: 'companies',
    depth: 0,
    overrideAccess: true,
    pagination: false,
    sort: 'createdAt',
    where: { matchDomain: { equals: domain } },
  })
  // Companies of one group can share a website: the domain alone doesn't tell which one
  const linked = docs.find(({ id }) => id === idOf(organization.company))
  const alike = docs.find((company) =>
    namesAlike(normalizeName(company.name), normalizeName(organization.name)),
  )

  return (linked ?? alike)?.id ?? null
}

/** Organizations → before one is saved: who verified it and when, and for which company */
export const prepareVerification: CollectionBeforeChangeHook<Organization> = ({
  data,
  originalDoc,
  req,
}) => {
  const before = originalDoc?.verification ?? 'unverified'
  const after = data.verification ?? before
  const company = idOf('company' in data ? data.company : originalDoc?.company)

  if (after !== 'verified') {
    data.verifiedAt = null
    data.verifiedBy = null
    return data
  }
  if (!company) {
    throw new ValidationError({
      collection: 'organizations',
      errors: [{ message: 'Choose the company on the list it represents.', path: 'company' }],
    })
  }
  if (before !== 'verified' || (req.user && company !== idOf(originalDoc?.company))) {
    data.verifiedAt = new Date().toISOString()
    data.verifiedBy = req.user ? 'team' : (data.verifiedBy ?? 'team')
  }
  return data
}

/**
 * Organizations → after one is saved: newly verified, its company is checked with that; no longer verified, or for
 * another company now, the shows it said it would exhibit at go.
 */
export const applyVerification: CollectionAfterChangeHook<Organization> = async ({
  context,
  doc,
  previousDoc,
  req,
}) => {
  const before = previousDoc ? verifiedCompanyOf(previousDoc) : null
  const now = verifiedCompanyOf(doc)

  if (before && before !== now) {
    await cancelPlans({ context, organization: doc.id, payload: req.payload, req })
  }
  if (now && before !== now) {
    await checkSignup({ id: now, payload: req.payload, req })
  }
  return doc
}

/** Whether the event's last day, where it takes place, is past */
export const isOver = (event: Pick<Event, 'endDate' | 'startDate' | 'startDate_tz'>) => {
  const timeZone = event.startDate_tz || 'UTC'

  return localDay(event.endDate || event.startDate, timeZone) < localDay(Date.now(), timeZone)
}

/**
 * Takes back that the company will exhibit: the record goes, or is withdrawn again when the event's list had the
 * company before.
 */
export const cancelPlan = async ({
  context,
  link,
  payload,
  req,
}: {
  context: RequestContext
  link: EventExhibitor
  payload: Payload
  req?: PayloadRequest
}) => {
  const args = {
    id: link.id,
    collection: 'event-exhibitors',
    context,
    overrideAccess: true,
    req,
  } as const

  if (link.discoveredAt) {
    await payload.update({
      ...args,
      data: {
        attendanceStatus: 'withdrawn',
        saidBy: null,
        withdrawnAt: new Date().toISOString(),
      },
    })
  } else {
    await payload.delete(args)
  }
}

/** Every show this organization said its company would exhibit at, and no list has yet */
export const cancelPlans = async ({
  context,
  organization,
  payload,
  req,
}: {
  context: RequestContext
  organization: string
  payload: Payload
  req?: PayloadRequest
}) => {
  const { docs } = await payload.find({
    collection: 'event-exhibitors',
    depth: 0,
    overrideAccess: true,
    pagination: false,
    req,
    where: {
      and: [{ attendanceStatus: { equals: 'planned' } }, { saidBy: { equals: organization } }],
    },
  })

  for (const link of docs) {
    await cancelPlan({ context, link, payload, req })
  }
}
