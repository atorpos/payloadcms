import type { CollectionAfterChangeHook, PayloadRequest } from 'payload'

import type { Organization } from '../payload-types'

import { waitForCommit } from './revalidateWebsite'

/**
 * Tells awoz-api what changed, so the app shows it within seconds. awoz-api keeps copies of what the app reads
 * from here; on its own it only looks for changes every 5 to 10 minutes, and only while people use the app.
 *
 * Calls `POST <AWOZ_API_URL>/api/v1/companies/cache/invalidate?changed=<parts>` with
 * `X-API-Key: <APP_API_KEY>`, the key awoz-api already uses for the CMS. (An older awoz-api ignores `changed` and
 * clears its companies.) Does nothing while AWOZ_API_URL is empty, for changes awoz-api makes itself
 * (`context: { fromAwozApi: true }`), which it knows about, and for imports
 * (`context: { disableRevalidate: true }`).
 */

/** What awoz-api clears together (CmsCache.Part there) */
export type AppPart =
  /** The company list, and the exhibitors of events */
  | 'companies'
  | 'events'
  | 'market'
  | 'news'
  /** What a company in the app sees about itself: its verification, its shows and its own products */
  | 'organizations'
  | 'products'

/** A hook for `afterChange` and `afterDelete`: `parts` are all that show something of the collection */
export const notifyAwozApi =
  (...parts: AppPart[]) =>
  ({ req }: { req: PayloadRequest }): void =>
    notify({ parts, req })

/**
 * For Organizations: only what the app reads from here. awoz-api saves them whenever someone joins or leaves, which
 * nobody else sees.
 */
export const notifyAwozApiOfOrganization: CollectionAfterChangeHook<Organization> = ({
  doc,
  operation,
  previousDoc,
  req,
}) => {
  if (
    operation === 'create' ||
    doc.verification !== previousDoc?.verification ||
    doc.publishesDirectly !== previousDoc?.publishesDirectly ||
    idOf(doc.company) !== idOf(previousDoc?.company)
  ) {
    notify({ parts: ['organizations', 'companies', 'products'], req })
  }
  return doc
}

const idOf = (value: { id: string } | null | string | undefined) =>
  value && typeof value === 'object' ? value.id : (value ?? null)

/** Changed since the last call. A bulk edit or an import runs the hook for every document. */
const waiting = new Set<AppPart>()
let calling = false

const notify = ({ parts, req }: { parts: AppPart[]; req: PayloadRequest }) => {
  if (
    !process.env.AWOZ_API_URL ||
    !process.env.APP_API_KEY ||
    req.context.fromAwozApi ||
    req.context.disableRevalidate
  ) {
    return
  }

  // Not awaited: saving in the admin panel shouldn't wait for awoz-api
  void waitForCommit({ req }).then(async () => {
    parts.forEach((part) => waiting.add(part))

    // One call at a time; what changes meanwhile goes with the next
    if (calling) {
      return
    }
    calling = true
    try {
      while (waiting.size > 0) {
        const changed = [...waiting]
        waiting.clear()
        await call({ changed, req })
      }
    } finally {
      calling = false
    }
  })
}

const call = async ({ changed, req }: { changed: AppPart[]; req: PayloadRequest }) => {
  try {
    const apiURL = process.env.AWOZ_API_URL?.replace(/\/+$/, '')
    const res = await fetch(
      `${apiURL}/api/v1/companies/cache/invalidate?changed=${changed.join(',')}`,
      {
        headers: { 'X-API-Key': process.env.APP_API_KEY ?? '' },
        method: 'POST',
        signal: AbortSignal.timeout(10_000),
      },
    )

    if (!res.ok) {
      throw new Error(`${res.status} ${res.statusText}`)
    }
  } catch (err) {
    req.payload.logger.warn({
      changed,
      err,
      msg: 'Could not tell awoz-api what changed; the app shows it once awoz-api looks by itself, about 10 minutes later',
    })
  }
}
