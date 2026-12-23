import type { Endpoint } from 'payload'

import type { SesEvent, SnsMessage } from './snsMessage'

import { recordAnswer } from './answers'
import { answersIn, isSignedBySns, isSnsUrl } from './snsMessage'

/**
 * `POST /api/edm/ses-events` - Amazon SES reports bounces and complaints here through an Amazon SNS topic (README:
 * "EDMs"). Public, so it trusts only messages of the topic in SES_EVENTS_TOPIC_ARN with a valid signature of SNS's
 * certificate. While SES_EVENTS_TOPIC_ARN is empty it answers 404.
 *
 * A bounce for good (not a full mailbox) and a complaint put the address on the do-not-email list, also when the email
 * was another one of the same account, e.g. a sign-in code: an address that doesn't work gets no EDM either.
 */

const MAX_BYTES = 300_000
const TIMEOUT_MS = 10_000
/** SNS tries again for a while when the CMS is down */
const MAX_AGE_MS = 24 * 3_600_000

const certificates = new Map<string, string>()

const fetchCertificate = async (url: string) => {
  const known = certificates.get(url)

  if (known) {
    return known
  }

  const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) })

  if (!res.ok) {
    throw new Error(`SNS answered ${res.status} for its certificate`)
  }

  const certificate = await res.text()
  certificates.clear()
  certificates.set(url, certificate)
  return certificate
}

const answer = (status: number, message: string) => Response.json({ message }, { status })

export const edmSesEventsEndpoint: Endpoint = {
  handler: async (req) => {
    const topic = process.env.SES_EVENTS_TOPIC_ARN?.trim()

    if (!topic) {
      return answer(404, 'Not found.')
    }

    const body = (await req.text?.().catch(() => '')) ?? ''
    let message: SnsMessage

    try {
      message = JSON.parse(body.length <= MAX_BYTES ? body : '') as SnsMessage
    } catch {
      return answer(400, 'Not an SNS message.')
    }

    if (message?.TopicArn !== topic || !isSnsUrl(message.SigningCertURL)) {
      return answer(403, 'Not a message of this topic.')
    }

    const isSigned = isSignedBySns({
      // An error here answers 500, and SNS sends the message again later
      certificate: await fetchCertificate(message.SigningCertURL),
      message,
    })

    if (!isSigned || Date.parse(message.Timestamp) < Date.now() - MAX_AGE_MS) {
      return answer(403, 'The signature isn’t valid.')
    }

    if (message.Type === 'SubscriptionConfirmation') {
      if (!isSnsUrl(message.SubscribeURL)) {
        return answer(400, 'Not an SNS address.')
      }

      const res = await fetch(message.SubscribeURL!, {
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      req.payload.logger.info({
        msg: `Bounce reports: subscribed to the SNS topic (${res.status})`,
      })
      return answer(res.ok ? 200 : 502, res.ok ? 'Subscribed.' : 'SNS refused.')
    }

    let event: SesEvent

    try {
      event = JSON.parse(message.Message) as SesEvent
    } catch {
      // e.g. "Successfully validated SNS topic for Amazon SES event publishing."
      return answer(200, 'Nothing to do.')
    }

    const found = answersIn(event)

    for (const email of found?.emails ?? []) {
      await recordAnswer({
        answer: found!.answer,
        email,
        messageId: event.mail?.messageId,
        payload: req.payload,
      })
    }

    return answer(200, 'Done.')
  },
  method: 'post',
  path: '/edm/ses-events',
}
