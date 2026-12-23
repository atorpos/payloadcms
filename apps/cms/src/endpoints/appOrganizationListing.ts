import type { Endpoint, PayloadRequest } from 'payload'

import type { Event, EventExhibitor, Organization } from '../payload-types'

import {
  cancelPlan,
  isOver,
  requestVerification,
  verifiedCompanyOf,
} from '../exhibitors/verifiedCompanies'
import { refuseWithoutAppApiKey } from './appApiKey'
import { companyEvent } from './appCompanies'

/**
 * What a VgemsAI app company may do for its company on the list, once it's verified
 * (../exhibitors/verifiedCompanies.ts). awoz-api checks that the person asking is one of its admins. Server to
 * server only, with `X-API-Key: <APP_API_KEY>` (./appApiKey.ts); while APP_API_KEY is empty they answer 404.
 *
 *   GET    /api/app/organizations/:id/listing            its verification, company and upcoming events
 *   POST   /api/app/organizations/:id/verification       asks for it
 *   PUT    /api/app/organizations/:id/events/:eventId    { booth, hall }: the company will exhibit there
 *   DELETE /api/app/organizations/:id/events/:eventId    it won't
 *   GET    /api/app/organizations/verified?companies=    who gets these companies' quote requests
 *
 * `:id` is the app's ID. The first four answer the listing as it is now:
 *
 *   { status: "unverified" | "requested" | "verified" | "declined", company: { id, name, country } | null,
 *     events: [{ id, name, startDate, …, booth, hall, attendanceStatus }] }
 *
 * `company` and `events` only once verified. The POST adds `asked: true` when the team has to look at it now.
 */

/** awoz-api clears its own cache after these */
const fromAwozApi = { fromAwozApi: true }

const MAX_TEXT = 100
const MAX_COMPANIES = 100

export const appOrganizationListingEndpoint: Endpoint = {
  handler: async (req) => {
    const refused = refuseWithoutAppApiKey(req)

    if (refused) {
      return refused
    }

    const organization = await findOrganization(req)

    return organization
      ? Response.json(await listingOf(req, organization))
      : problem(404, 'Organization not found.', 'organization_not_found')
  },
  method: 'get',
  path: '/app/organizations/:id/listing',
}

export const appOrganizationVerificationEndpoint: Endpoint = {
  handler: async (req) => {
    const refused = refuseWithoutAppApiKey(req)

    if (refused) {
      return refused
    }

    const organization = await findOrganization(req)

    if (!organization) {
      return problem(404, 'Organization not found.', 'organization_not_found')
    }

    const updated = await requestVerification({
      context: fromAwozApi,
      organization,
      payload: req.payload,
    })

    return Response.json({
      ...(await listingOf(req, updated)),
      asked: updated.verification === 'requested' && organization.verification !== 'requested',
      organizationId: updated.id,
    })
  },
  method: 'post',
  path: '/app/organizations/:id/verification',
}

/** Says the company will exhibit at the event, or changes the stand it said. On the official list, it stays as listed. */
export const appOrganizationEventSaveEndpoint: Endpoint = {
  handler: async (req) => {
    const found = await findPlan(req)

    if (found instanceof Response) {
      return found
    }

    const { company, event, link, organization } = found
    const body = (await req.json?.().catch(() => null)) as null | Record<string, unknown>
    const stand = { booth: text(body?.booth), hall: text(body?.hall) }

    if (stand.booth === undefined || stand.hall === undefined) {
      return problem(400, `booth and hall are text of at most ${MAX_TEXT} characters.`, 'invalid')
    }
    if (event.status === 'cancelled' || isOver(event)) {
      return problem(409, 'The event is over or cancelled.', 'event_over')
    }

    const data = {
      ...stand,
      attendanceStatus: 'planned' as const,
      saidBy: organization.id,
      withdrawnAt: null,
    }

    if (!link) {
      const { name } = await req.payload.findByID({
        id: company,
        collection: 'companies',
        depth: 0,
        overrideAccess: true,
      })

      try {
        await req.payload.create({
          collection: 'event-exhibitors',
          context: fromAwozApi,
          data: { ...data, company, event: event.id, listedName: name },
          overrideAccess: true,
        })
      } catch (error) {
        // Linked meanwhile, e.g. by the exhibitor search: the unique index refused a second one
        if (!(await findLink(req, event.id, company))) {
          throw error
        }
      }
    } else if (link.attendanceStatus === 'planned' || link.attendanceStatus === 'withdrawn') {
      await req.payload.update({
        id: link.id,
        collection: 'event-exhibitors',
        context: fromAwozApi,
        data,
        overrideAccess: true,
      })
    }

    return Response.json(await listingOf(req, organization))
  },
  method: 'put',
  path: '/app/organizations/:id/events/:eventId',
}

/** Takes it back. On the official list, only the team can: `409 on_official_list`. */
export const appOrganizationEventDeleteEndpoint: Endpoint = {
  handler: async (req) => {
    const found = await findPlan(req)

    if (found instanceof Response) {
      return found
    }

    const { link, organization } = found

    if (link?.attendanceStatus === 'planned') {
      await cancelPlan({ context: fromAwozApi, link, payload: req.payload })
    } else if (link && link.attendanceStatus !== 'withdrawn') {
      return problem(409, 'The company is on the official list.', 'on_official_list')
    }

    return Response.json(await listingOf(req, organization))
  },
  method: 'delete',
  path: '/app/organizations/:id/events/:eventId',
}

/** `{ docs: [{ appOrganizationId, company: { id, name } }] }`: a company can have several, e.g. its branches */
export const appVerifiedOrganizationsEndpoint: Endpoint = {
  handler: async (req) => {
    const refused = refuseWithoutAppApiKey(req)

    if (refused) {
      return refused
    }

    const ids = (req.searchParams.get('companies') ?? '')
      .split(',')
      .map((id) => id.trim())
      .filter((id) => /^[\w-]{1,64}$/.test(id))
      .slice(0, MAX_COMPANIES)
    const { docs } = await req.payload.find({
      collection: 'organizations',
      depth: 1,
      overrideAccess: true,
      pagination: false,
      populate: { companies: { name: true } },
      select: { appOrganizationId: true, company: true },
      sort: 'createdAt',
      where: { and: [{ company: { in: ids } }, { verification: { equals: 'verified' } }] },
    })

    return Response.json({
      docs: docs.flatMap(({ appOrganizationId, company }) =>
        company && typeof company === 'object'
          ? [{ appOrganizationId, company: { id: company.id, name: company.name } }]
          : [],
      ),
    })
  },
  method: 'get',
  path: '/app/organizations/verified',
}

const listingOf = async (req: PayloadRequest, organization: Organization) => {
  const status = organization.verification ?? 'unverified'
  const id = verifiedCompanyOf(organization)
  const company = id
    ? await req.payload.findByID({
        id,
        collection: 'companies',
        depth: 0,
        disableErrors: true,
        overrideAccess: true,
      })
    : null

  if (!company) {
    // Verified for a company that's gone: the team has to say which one it is now
    return { company: null, events: [], status: status === 'verified' ? 'requested' : status }
  }

  const { docs } = await req.payload.find({
    collection: 'event-exhibitors',
    depth: 1,
    overrideAccess: true,
    pagination: false,
    where: {
      and: [{ company: { equals: company.id } }, { attendanceStatus: { not_equals: 'withdrawn' } }],
    },
  })

  return {
    company: { id: company.id, name: company.name, country: company.country ?? null },
    events: docs
      .map((link) => ({ event: link.event as Event, link }))
      .filter(
        ({ event }) =>
          event && typeof event === 'object' && event.status !== 'cancelled' && !isOver(event),
      )
      .sort((a, b) => Date.parse(a.event.startDate) - Date.parse(b.event.startDate))
      .map(({ event, link }) => companyEvent(event, link)),
    status,
  }
}

/** The verified organization, its company, the event, and the record of the company at it, if any; or the refusal */
const findPlan = async (
  req: PayloadRequest,
): Promise<
  | { company: string; event: Event; link: EventExhibitor | undefined; organization: Organization }
  | Response
> => {
  const refused = refuseWithoutAppApiKey(req)

  if (refused) {
    return refused
  }

  const organization = await findOrganization(req)
  const company = organization && verifiedCompanyOf(organization)

  if (!organization || !company) {
    return problem(403, 'The organization is not verified.', 'company_not_verified')
  }

  const eventId = req.routeParams?.eventId
  const event =
    typeof eventId === 'string' && /^[\w-]{1,64}$/.test(eventId)
      ? await req.payload
          .findByID({
            id: eventId,
            collection: 'events',
            depth: 0,
            disableErrors: true,
            overrideAccess: true,
          })
          .catch(() => null)
      : null

  if (!event) {
    return problem(404, 'Event not found.', 'event_not_found')
  }

  return { company, event, link: await findLink(req, event.id, company), organization }
}

const findLink = async (req: PayloadRequest, event: string, company: string) => {
  const { docs } = await req.payload.find({
    collection: 'event-exhibitors',
    depth: 0,
    limit: 1,
    overrideAccess: true,
    pagination: false,
    where: { and: [{ event: { equals: event } }, { company: { equals: company } }] },
  })

  return docs[0]
}

/** By the app's ID in the path */
export const findOrganization = async (req: PayloadRequest) => {
  const id = Number(req.routeParams?.id)

  if (!Number.isSafeInteger(id) || id <= 0) {
    return null
  }

  const { docs } = await req.payload.find({
    collection: 'organizations',
    depth: 0,
    limit: 1,
    overrideAccess: true,
    pagination: false,
    where: { appOrganizationId: { equals: id } },
  })

  return docs[0] ?? null
}

/** On one line; null for none, undefined when it isn't text or is too long */
const text = (value: unknown): null | string | undefined => {
  if (value === undefined || value === null) {
    return null
  }
  if (typeof value !== 'string') {
    return undefined
  }

  const line = value.replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, ' ').trim()

  return line.length > MAX_TEXT ? undefined : line || null
}

/** @param path the field it's about, if any */
export const problem = (status: number, message: string, code: string, path?: string) =>
  Response.json({ errors: [{ code, message, path }] }, { status })
