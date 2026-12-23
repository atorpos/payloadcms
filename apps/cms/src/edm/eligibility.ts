import type {
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
  CollectionBeforeChangeHook,
  Payload,
  PayloadRequest,
  Where,
} from 'payload'

import type { Client, DoNotEmail } from '../payload-types'
import type { EdmStatus } from './options'

/**
 * Who can get an EDM. Four things are kept apart, because each is its own fact:
 *
 * - **Can receive EDMs** (`edm.receives`): the team chose this contact, e.g. from the reviewed list;
 * - **Permission** (`edm.permission`): whether they agreed to our marketing emails, and how;
 * - the **do-not-email list**: addresses that unsubscribed, bounced or complained, kept by address so that it
 *   outlives the client and also holds for another client with the same one;
 * - the **email check** (`edm.check`): what a review of the address found. For the team only.
 *
 * `edm.status` sums them up for the lists in the admin panel. It's worked out when the client or the do-not-email
 * list changes; sending asks the list again (./send.ts).
 */

/** Addresses are compared like this everywhere: unsubscribing Info@Example.com also covers info@example.com */
export const normalizeEmail = (email: null | string | undefined) =>
  email?.trim().toLowerCase() || null

export const edmStatusOf = ({
  client,
  isBlocked,
}: {
  client: Pick<Client, 'edm' | 'email'>
  /** On the do-not-email list */
  isBlocked: boolean
}): EdmStatus => {
  if (client.edm?.permission === 'doNotContact') {
    return 'doNotContact'
  }
  if (!normalizeEmail(client.email)) {
    return 'noEmail'
  }
  if (isBlocked) {
    return 'doNotEmail'
  }

  return client.edm?.receives ? 'ready' : 'notChosen'
}

/** Which of these addresses are on the do-not-email list */
export const blockedEmails = async ({
  emails,
  payload,
  req,
}: {
  emails: string[]
  payload: Payload
  req?: PayloadRequest
}): Promise<Set<string>> => {
  if (!emails.length) {
    return new Set()
  }

  const { docs } = await payload.find({
    collection: 'do-not-email',
    depth: 0,
    overrideAccess: true,
    pagination: false,
    req,
    select: { email: true },
    where: { email: { in: emails } },
  })

  return new Set(docs.map(({ email }) => email))
}

/** Clients → before one is saved: its address in lower case, and whether it can get EDMs */
export const prepareEdmStatus: CollectionBeforeChangeHook<Client> = async ({
  data,
  originalDoc,
  req,
}) => {
  if (typeof data.email === 'string') {
    data.email = normalizeEmail(data.email)
  }

  const email = normalizeEmail('email' in data ? data.email : originalDoc?.email)
  const edm = { ...originalDoc?.edm, ...data.edm }
  const isBlocked = email
    ? (await blockedEmails({ emails: [email], payload: req.payload, req })).has(email)
    : false

  data.edm = { ...edm, status: edmStatusOf({ client: { edm, email }, isBlocked }) }
  return data
}

/** Every client with this address, also one entered with capitals before addresses were saved in lower case */
export const clientsWithEmail = async ({
  email,
  payload,
  req,
  where,
}: {
  email: string
  payload: Payload
  req?: PayloadRequest
  where?: Where
}) => {
  const { docs } = await payload.find({
    collection: 'clients',
    depth: 0,
    overrideAccess: true,
    pagination: false,
    req,
    where: { and: [{ email: { like: email } }, ...(where ? [where] : [])] },
  })

  return docs.filter((client) => normalizeEmail(client.email) === email)
}

const refreshClients = async ({ email, req }: { email: string; req: PayloadRequest }) => {
  for (const { id } of await clientsWithEmail({ email, payload: req.payload, req })) {
    // Saving it works the status out again (prepareEdmStatus)
    await req.payload.update({
      id,
      collection: 'clients',
      data: {},
      depth: 0,
      overrideAccess: true,
      req,
    })
  }
}

/** Do-not-email list → after an address is added, changed or taken off: its clients show it */
export const refreshAfterChange: CollectionAfterChangeHook<DoNotEmail> = async ({
  doc,
  previousDoc,
  req,
}) => {
  for (const email of new Set([doc.email, previousDoc?.email])) {
    if (email) {
      await refreshClients({ email, req })
    }
  }
  return doc
}

export const refreshAfterDelete: CollectionAfterDeleteHook<DoNotEmail> = async ({ doc, req }) => {
  await refreshClients({ email: doc.email, req })
  return doc
}

const TRIES = 4

/**
 * Puts an address on the do-not-email list. One that's there already stays as it is: the first reason counts.
 * Two requests at once, e.g. a double click on Unsubscribe, are one entry: the address is unique. MongoDB refuses one of
 * two changes at the same moment, also of the client the entry changes, so it's tried a few times: someone who
 * unsubscribes must never have to do it again.
 */
export const stopEmailing = async ({
  edm,
  email: address,
  note,
  payload,
  reason,
}: {
  /** The EDM they answered this way */
  edm?: null | string
  email: string
  note?: string
  payload: Payload
  reason: DoNotEmail['reason']
}) => {
  const email = normalizeEmail(address)

  if (!email) {
    return
  }

  for (let attempt = 1; ; attempt++) {
    if ((await blockedEmails({ emails: [email], payload })).has(email)) {
      return
    }

    try {
      await payload.create({
        collection: 'do-not-email',
        data: { edm, email, note, reason },
        depth: 0,
        overrideAccess: true,
      })
      return
    } catch (error) {
      if (attempt === TRIES) {
        throw error
      }
      await new Promise((resolve) => setTimeout(resolve, attempt * 100 + Math.random() * 100))
    }
  }
}
