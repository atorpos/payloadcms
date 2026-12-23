import type { Payload } from 'payload'

import type { Client, Edm } from '../payload-types'

import { blockedEmails, normalizeEmail } from './eligibility'

/** Who an EDM goes to, as chosen on it (./collections/Edms.ts), each address once */

export type Recipient = {
  client: string
  company: string
  country: null | string
  email: string
  hasAgreed: boolean
  name: null | string
}

type Choice = Pick<Edm, 'audience'>

const countryKey = (country: null | string | undefined) => country?.trim().toLowerCase() ?? ''

const chosenIds = (audience: Choice['audience']) =>
  (audience?.clients ?? []).map((client) => (typeof client === 'object' ? client.id : client))

/** Everyone who can get EDMs and is in the audience, whether or not they agreed */
export const findAudience = async ({
  edm,
  payload,
}: {
  edm: Choice
  payload: Payload
}): Promise<Recipient[]> => {
  const { audience } = edm
  const { docs } = await payload.find({
    collection: 'clients',
    depth: 0,
    overrideAccess: true,
    pagination: false,
    select: {
      address: { country: true },
      company: true,
      contactName: true,
      edm: { permission: true, receives: true, status: true },
      email: true,
    },
    sort: 'createdAt',
    where: {
      and: [
        { 'edm.status': { equals: 'ready' } },
        ...(audience?.to === 'chosen' ? [{ id: { in: chosenIds(audience) } }] : []),
      ],
    },
  })
  const countries = new Set(
    audience?.to === 'countries' ? (audience.countries ?? []).map(countryKey) : [],
  )
  const inAudience = docs.filter(
    (client) => audience?.to !== 'countries' || countries.has(countryKey(client.address?.country)),
  )
  const emails = inAudience.flatMap(({ email }) => normalizeEmail(email) ?? [])
  const excluded = new Set([
    ...(await blockedEmails({ emails, payload })),
    ...(await refusedElsewhere({ payload })),
  ])
  const recipients = new Map<string, Recipient>()

  for (const client of inAudience as Client[]) {
    const email = normalizeEmail(client.email)

    if (!email || excluded.has(email)) {
      continue
    }

    const hasAgreed = client.edm?.permission === 'agreed'
    const same = recipients.get(email)

    // One address on two records: the one that says they agreed, or else the first
    if (!same || (hasAgreed && !same.hasAgreed)) {
      recipients.set(email, {
        client: client.id,
        company: client.company,
        country: client.address?.country?.trim() || null,
        email,
        hasAgreed,
        name: client.contactName?.trim() || null,
      })
    }
  }

  return [...recipients.values()]
}

/** Addresses with "Do not contact" on any client: it also counts for another client with the same address */
const refusedElsewhere = async ({ payload }: { payload: Payload }) => {
  const { docs } = await payload.find({
    collection: 'clients',
    depth: 0,
    overrideAccess: true,
    pagination: false,
    select: { email: true },
    where: { 'edm.permission': { equals: 'doNotContact' } },
  })

  return docs.flatMap(({ email }) => normalizeEmail(email) ?? [])
}

/** Those of the audience it's sent to: only with permission on record, unless the EDM says otherwise */
export const recipientsOf = ({ audience, edm }: { audience: Recipient[]; edm: Choice }) =>
  edm.audience?.permission === 'marked' ? audience : audience.filter(({ hasAgreed }) => hasAgreed)

/** Whether someone can still get it, asked right before it's sent to them */
export const canStillGet = async ({
  client: id,
  edm,
  email,
  payload,
}: {
  client: string
  edm: Choice
  email: string
  payload: Payload
}) => {
  const client = await payload.findByID({
    id,
    collection: 'clients',
    depth: 0,
    disableErrors: true,
    overrideAccess: true,
  })

  const { totalDocs: refusals } = await payload.count({
    collection: 'clients',
    overrideAccess: true,
    where: {
      and: [{ email: { equals: email } }, { 'edm.permission': { equals: 'doNotContact' } }],
    },
  })

  return (
    !refusals &&
    client?.edm?.status === 'ready' &&
    normalizeEmail(client.email) === email &&
    (edm.audience?.permission === 'marked' || client.edm.permission === 'agreed') &&
    !(await blockedEmails({ emails: [email], payload })).has(email)
  )
}
