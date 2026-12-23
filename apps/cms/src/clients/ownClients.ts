import type { CollectionBeforeDeleteHook, DefaultValue, Payload, PayloadRequest } from 'payload'

import type { Client } from '../payload-types'

import { clientsWithEmail, normalizeEmail } from '../edm/eligibility'

/**
 * Whose clients the client records are: "Client of" (`clientOf`) names companies on the company list. One company
 * has many clients: your own company, set under Marketing → Settings, has those from the old client files and those
 * the team adds. A client can belong to more than one company.
 *
 * Someone who was a client before and then signs up in the VgemsAI app or on the website has two records: the old one
 * and the sign-up, linked by "VgemsAI sign-up" (`signup`) because the emails match. They stay apart on purpose. A
 * sign-up arrives before its email is verified, and the app shows and changes the sign-up's details, and deletes them
 * with the account: joined into one, anyone could read, overwrite or delete an old client by typing its email.
 */

/** Your own company on the list, or null while it isn't set */
export const ownCompany = async ({
  payload,
  req,
}: {
  payload: Payload
  req?: PayloadRequest
}): Promise<null | string> => {
  const settings = await payload.findGlobal({
    slug: 'marketing-settings',
    depth: 0,
    overrideAccess: true,
    req,
    select: { ownCompany: true },
  })
  const company = settings.ownCompany

  return company && typeof company === 'object' ? company.id : (company ?? null)
}

/** Filled in when the team adds a client by hand; not for sign-ups, which nobody is logged in for */
export const ownCompanyDefault: DefaultValue = async ({ req, user }) => {
  const company = user ? await ownCompany({ payload: req.payload, req }) : null

  return company ? [company] : undefined
}

/** After a sign-up is saved: the client records from before with its email are linked to it. Only logs a failure. */
export const linkEarlierRecords = async ({
  client,
  payload,
}: {
  client: Client
  payload: Payload
}) => {
  const email = normalizeEmail(client.email)

  if (!email) {
    return
  }

  try {
    const earlier = await clientsWithEmail({
      email,
      payload,
      where: { and: [{ id: { not_equals: client.id } }, { appUserId: { exists: false } }] },
    })

    for (const { id } of earlier) {
      await payload.update({
        id,
        collection: 'clients',
        data: { signup: client.id },
        depth: 0,
        overrideAccess: true,
      })
    }
  } catch (err) {
    // The sign-up itself is saved by now, and awoz-api would send it again and hold up the others
    payload.logger.error({ err, msg: `Could not link earlier records to client ${client.id}` })
  }
}

/** Clients → before one is deleted: what names it elsewhere goes too, with its address on the EDMs it got */
export const releaseClient: CollectionBeforeDeleteHook = async ({ id, req }) => {
  await req.payload.update({
    collection: 'clients',
    data: { signup: null },
    depth: 0,
    overrideAccess: true,
    req,
    where: { signup: { equals: id } },
  })
  await req.payload.delete({
    collection: 'edm-deliveries',
    depth: 0,
    overrideAccess: true,
    req,
    where: { client: { equals: id } },
  })
}
