import type { Payload } from 'payload'

import type { DoNotEmailReason } from './options'

import { normalizeEmail, stopEmailing } from './eligibility'
import { finishOrPause, updateResults } from './send'

/**
 * Someone unsubscribed, their address bounced, or they marked an email as spam: no EDM goes to that address again, and
 * the one it was about shows it. Safe to call again for the same answer.
 */
export const recordAnswer = async ({
  answer,
  edm,
  email: address,
  messageId,
  payload,
}: {
  answer: Exclude<DoNotEmailReason, 'asked'>
  edm?: null | string
  email: string
  /** SES's ID of the email it's about, when the EDM isn't known */
  messageId?: null | string
  payload: Payload
}) => {
  const email = normalizeEmail(address)

  if (!email) {
    return
  }

  const { docs } =
    edm || messageId
      ? await payload.find({
          collection: 'edm-deliveries',
          depth: 0,
          limit: 1,
          overrideAccess: true,
          pagination: false,
          where: {
            and: [
              { email: { equals: email } },
              edm ? { edm: { equals: edm } } : { messageId: { equals: messageId } },
            ],
          },
        })
      : { docs: [] }
  const delivery = docs[0]
  const about = typeof delivery?.edm === 'object' ? delivery.edm.id : delivery?.edm

  await stopEmailing({ edm: about ?? null, email, payload, reason: answer })

  if (delivery && about) {
    await payload.db.updateOne({
      id: delivery.id,
      collection: 'edm-deliveries',
      data: { answer, answeredAt: new Date().toISOString() },
    })
    await updateResults({ edm: about, payload })
    await finishOrPause({ edm: about, payload })
  }
}
