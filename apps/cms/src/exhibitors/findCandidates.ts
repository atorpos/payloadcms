import type { Payload, Where } from 'payload'

import { matchTokens, normalizeName, websiteDomain } from './companyMatching'

/** A name made of common words can be shared by many companies */
const MAX_CANDIDATES = 50

/** Companies it may be: the same match name, alias or website domain, or a distinctive word; the oldest first */
export const findCandidates = async ({
  details,
  payload,
}: {
  details: { localName?: null | string; name: string; website?: null | string }
  payload: Payload
}) => {
  const names = [details.name, details.localName].map(normalizeName).filter(Boolean)
  const domain = websiteDomain(details.website)
  const tokens = matchTokens([details.name, details.localName])
  const or: Where[] = [{ matchNames: { in: names } }]

  if (domain) {
    or.push({ matchDomain: { equals: domain } })
  }
  if (tokens.length) {
    or.push({ matchTokens: { in: tokens } })
  }

  const { docs } = await payload.find({
    collection: 'companies',
    depth: 0,
    limit: MAX_CANDIDATES,
    overrideAccess: true,
    pagination: false,
    sort: 'createdAt',
    where: { or },
  })

  return docs
}
