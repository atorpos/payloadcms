import type { Payload } from 'payload'

import type { Edm, EdmDelivery, MarketingSetting } from '../payload-types'

import { outcomeOf } from '../email/smtp'
import { canStillGet, findAudience, recipientsOf } from './audience'
import { MAX_REFUSED_IN_A_ROW, tooManyProblems } from './limits'
import { renderEdm } from './render'
import { createUnsubscribeToken } from './unsubscribeToken'

/**
 * Sends the EDMs that are due. Payload's job queue calls `sendDueEdms` every minute (`edmJobs` in ./index.ts), and
 * each time as many emails go out as Marketing → Settings allows per minute:
 *
 * 1. an EDM that's due is claimed (`queued` → `sending`), and everyone it goes to gets a delivery (`waiting`);
 * 2. each delivery is claimed (`waiting` → `sending`), checked once more, sent, and marked `sent`;
 * 3. with none left, the EDM is `sent`.
 *
 * Nobody gets an EDM twice: an address has one delivery per EDM, and one that was being sent when the server stopped
 * is marked "May have been sent" rather than sent again. Claims are single updates in MongoDB, so two servers can't
 * take the same one.
 *
 * It stops by itself (`paused`), for the team to look at, when too many addresses don't work, people mark it as spam,
 * or the mail server refuses one email after another: SES watches the bounces and complaints of the whole account,
 * and the app's sign-in codes go out through it too.
 */

/** Deliveries claimed longer ago than this were cut off by a restart */
const CLAIM_MINUTES = 10
/** Tries, a minute apart, to reach a mail server that doesn't answer */
const MAX_TRIES = 15
/** An EDM this late isn't sent by itself, e.g. after the server was off, or on a copy of the database */
const MAX_HOURS_LATE = 12

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()

const now = () => new Date().toISOString()

/** Changes only these fields, and only if it's still in this state: null when it isn't */
const change = async ({
  id,
  data,
  payload,
  status,
}: {
  data: Partial<Edm>
  id: string
  payload: Payload
  status: Edm['status'][]
}) =>
  (await payload.db.updateOne({
    collection: 'edms',
    data: { ...data, updatedAt: now() },
    where: { and: [{ id: { equals: id } }, { status: { in: status } }] },
  })) as unknown as Edm | null

const setDelivery = async ({
  id,
  data,
  from,
  payload,
}: {
  data: Partial<EdmDelivery>
  from: EdmDelivery['status']
  id: string
  payload: Payload
}) =>
  (await payload.db.updateOne({
    collection: 'edm-deliveries',
    data: { ...data, updatedAt: now() },
    where: { and: [{ id: { equals: id } }, { status: { equals: from } }] },
  })) as unknown as EdmDelivery | null

export const canSendEmail = (payload: Payload) => payload.email.name === 'smtp'

export const sendDueEdms = async ({ payload }: { payload: Payload }) => {
  // Without a mail server Payload would write each email to the log and call it sent
  if (!canSendEmail(payload)) {
    return
  }

  const { docs: due } = await payload.find({
    collection: 'edms',
    depth: 0,
    overrideAccess: true,
    pagination: false,
    sort: 'sendAt',
    where: {
      and: [{ status: { equals: 'queued' } }, { sendAt: { less_than_equal: now() } }],
    },
  })

  for (const edm of due) {
    const isLate = Date.parse(edm.sendAt ?? '') < Date.now() - MAX_HOURS_LATE * 3_600_000

    await change({
      id: edm.id,
      data: isLate
        ? {
            problem: `It wasn’t sent at its time, and is more than ${MAX_HOURS_LATE} hours late. Continue to send it now.`,
            status: 'paused',
          }
        : { problem: null, startedAt: now(), status: 'sending' },
      payload,
      status: ['queued'],
    })
  }

  const { docs: sending } = await payload.find({
    collection: 'edms',
    // With its images
    depth: 1,
    overrideAccess: true,
    pagination: false,
    sort: 'startedAt',
    where: { status: { equals: 'sending' } },
  })

  if (!sending.length) {
    return
  }

  const settings = await payload.findGlobal({
    slug: 'marketing-settings',
    depth: 0,
    overrideAccess: true,
  })
  // For all EDMs together
  let left = settings.perMinute

  for (const edm of sending) {
    try {
      if (!edm.recipientsAt) {
        await addDeliveries({ edm, payload })
      }
      left -= await sendSome({ edm, limit: left, payload, settings })
    } catch (err) {
      payload.logger.error({ err, msg: `Could not send EDM ${edm.id}` })
    }
    await updateResults({ edm: edm.id, payload })
    await finishOrPause({ edm: edm.id, payload })
  }
}

/**
 * One delivery for each person it goes to. Again after a restart halfway: those there already stay, except for people
 * who still wait and aren't in the audience any more.
 */
const addDeliveries = async ({ edm, payload }: { edm: Edm; payload: Payload }) => {
  const recipients = recipientsOf({ audience: await findAudience({ edm, payload }), edm })
  const { docs } = await payload.find({
    collection: 'edm-deliveries',
    depth: 0,
    overrideAccess: true,
    pagination: false,
    select: { email: true },
    where: { edm: { equals: edm.id } },
  })
  const there = new Set(docs.map(({ email }) => email))

  await payload.db.deleteMany({
    collection: 'edm-deliveries',
    where: {
      and: [
        { edm: { equals: edm.id } },
        { status: { equals: 'waiting' } },
        { email: { not_in: recipients.map(({ email }) => email) } },
      ],
    },
  })

  for (const { client, company, email, name } of recipients) {
    if (!there.has(email)) {
      await payload.create({
        collection: 'edm-deliveries',
        data: { client, company, edm: edm.id, email, name, status: 'waiting' },
        depth: 0,
        overrideAccess: true,
      })
    }
  }

  await change({ id: edm.id, data: { recipientsAt: now() }, payload, status: ['sending'] })
}

/** Sends at most `limit`, and answers how many it tried */
const sendSome = async ({
  edm,
  limit,
  payload,
  settings,
}: {
  edm: Edm
  limit: number
  payload: Payload
  settings: MarketingSetting
}) => {
  await payload.db.updateMany({
    collection: 'edm-deliveries',
    data: { problem: 'The server stopped while it was being sent.', status: 'unknown' },
    where: {
      and: [
        { edm: { equals: edm.id } },
        { status: { equals: 'sending' } },
        { claimedAt: { less_than: minutesAgo(CLAIM_MINUTES) } },
      ],
    },
  })

  if (limit <= 0) {
    return 0
  }

  const { docs: waiting } = await payload.find({
    collection: 'edm-deliveries',
    depth: 0,
    limit,
    overrideAccess: true,
    pagination: false,
    sort: 'createdAt',
    where: { and: [{ edm: { equals: edm.id } }, { status: { equals: 'waiting' } }] },
  })
  let refusedInARow = 0
  let tried = 0

  for (const delivery of waiting) {
    // Someone may have stopped it meanwhile
    const { totalDocs: isSending } = await payload.count({
      collection: 'edms',
      overrideAccess: true,
      where: { and: [{ id: { equals: edm.id } }, { status: { equals: 'sending' } }] },
    })
    if (!isSending) {
      break
    }

    const claimed = await setDelivery({
      id: delivery.id,
      data: { claimedAt: now(), status: 'sending' },
      from: 'waiting',
      payload,
    })
    if (!claimed) {
      continue
    }

    const mark = (data: Partial<EdmDelivery>) =>
      setDelivery({ id: delivery.id, data, from: 'sending', payload })
    const client = typeof delivery.client === 'object' ? delivery.client?.id : delivery.client

    if (!client || !(await canStillGet({ client, edm, email: delivery.email, payload }))) {
      await mark({ problem: 'They can no longer get EDMs.', status: 'skipped' })
      continue
    }

    tried++

    try {
      const messageId = await sendOne({
        contact: delivery,
        edm,
        payload,
        settings,
        to: delivery.email,
      })
      await mark({ messageId, sentAt: now(), status: 'sent' })
      refusedInARow = 0
      if (edm.tries) {
        await change({
          id: edm.id,
          data: { problem: null, tries: 0 },
          payload,
          status: ['sending'],
        })
        edm.tries = 0
      }
    } catch (err) {
      const problem = err instanceof Error ? err.message : String(err)
      const outcome = outcomeOf(err)

      if (outcome === 'later') {
        await mark({ claimedAt: null, status: 'waiting' })
        await tryLater({ edm, payload, problem })
        break
      }

      await mark({ problem, status: outcome })

      if (outcome === 'failed' && ++refusedInARow >= MAX_REFUSED_IN_A_ROW) {
        await change({
          id: edm.id,
          data: {
            problem: `Stopped: ${refusedInARow} emails in a row were refused. ${problem}`,
            status: 'paused',
          },
          payload,
          status: ['sending'],
        })
        break
      }
    }
  }

  return tried
}

const tryLater = async ({
  edm,
  payload,
  problem,
}: {
  edm: Edm
  payload: Payload
  problem: string
}) => {
  const tries = (edm.tries ?? 0) + 1

  await change({
    id: edm.id,
    data:
      tries >= MAX_TRIES
        ? { problem: `Stopped after ${tries} tries. ${problem}`, status: 'paused', tries: 0 }
        : {
            problem: `Tried ${tries === 1 ? 'once' : `${tries} times`}, trying again in a minute. ${problem}`,
            tries,
          },
    payload,
    status: ['sending'],
  })
}

/** Sends the EDM to one address; answers SES's ID for it, which its bounce reports name */
export const sendOne = async ({
  contact,
  edm,
  payload,
  settings,
  subjectPrefix = '',
  to,
}: {
  contact: Pick<EdmDelivery, 'company' | 'name'>
  edm: Edm
  payload: Payload
  settings: MarketingSetting
  subjectPrefix?: string
  to: string
}): Promise<null | string> => {
  const serverURL = payload.config.serverURL ?? ''
  const token = createUnsubscribeToken({ edm: edm.id, email: to, secret: payload.secret })
  const unsubscribeUrl = `${serverURL}/api/edm/unsubscribe?c=${token}`
  const { html, subject, text } = renderEdm({ contact, edm, serverURL, settings, unsubscribeUrl })
  const configurationSet = process.env.SES_CONFIGURATION_SET?.trim()
  const address = settings.fromAddress || payload.email.defaultFromAddress
  const result = (await payload.sendEmail({
    from: { address, name: settings.fromName ?? '' },
    headers: {
      // The mail app's own Unsubscribe button. Gmail and Yahoo ask for it, working with one click (RFC 8058)
      'List-Unsubscribe': `<${unsubscribeUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      ...(configurationSet ? { 'X-SES-CONFIGURATION-SET': configurationSet } : {}),
    },
    html,
    replyTo: settings.replyTo || undefined,
    subject: `${subjectPrefix}${subject}`,
    text,
    to,
  })) as { messageId?: string; response?: string }

  // SES gives each email an ID of its own: "250 Ok 0100018f…-000000"
  return result?.response?.match(/\bOk ([\w-]{16,})/i)?.[1] ?? result?.messageId ?? null
}

export const countDeliveries = async ({ edm, payload }: { edm: string; payload: Payload }) => {
  const { docs } = await payload.find({
    collection: 'edm-deliveries',
    depth: 0,
    overrideAccess: true,
    pagination: false,
    select: { answer: true, status: true },
    where: { edm: { equals: edm } },
  })
  const withStatus = (...statuses: EdmDelivery['status'][]) =>
    docs.filter(({ status }) => statuses.includes(status)).length
  const withAnswer = (answer: EdmDelivery['answer']) =>
    docs.filter((delivery) => delivery.answer === answer).length

  return {
    bounced: withAnswer('bounced'),
    complained: withAnswer('complained'),
    failed: withStatus('failed'),
    left: withStatus('waiting', 'sending'),
    recipients: docs.length,
    sent: withStatus('sent', 'unknown'),
    skipped: withStatus('skipped'),
    unsubscribed: withAnswer('unsubscribed'),
  }
}

/** The numbers on the EDM. Also after an answer: a bounce, a complaint or someone unsubscribing (./answers.ts) */
export const updateResults = async ({ edm, payload }: { edm: string; payload: Payload }) => {
  const { left: _left, ...results } = await countDeliveries({ edm, payload })

  await change({
    id: edm,
    data: { results },
    payload,
    status: ['paused', 'sending', 'sent'],
  })
}

/** `sent` once nobody is left, or `paused` when there are too many problems and others are still to get it */
export const finishOrPause = async ({ edm: id, payload }: { edm: string; payload: Payload }) => {
  const edm = await payload.findByID({
    id,
    collection: 'edms',
    depth: 0,
    disableErrors: true,
    overrideAccess: true,
  })

  // Without its deliveries, nobody being left means nothing yet
  if (edm?.status !== 'sending' || !edm.recipientsAt) {
    return
  }

  const counts = await countDeliveries({ edm: id, payload })
  const accepted = {
    bounced: edm.accepted?.bounced ?? 0,
    complained: edm.accepted?.complained ?? 0,
    sent: edm.accepted?.sent ?? 0,
  }
  const problem = counts.left ? tooManyProblems({ accepted, counts }) : null

  if (problem) {
    if (await change({ id, data: { problem, status: 'paused' }, payload, status: ['sending'] })) {
      payload.logger.warn({ msg: `EDM ${id} was stopped: ${problem}` })
    }
    return
  }
  if (counts.left) {
    return
  }

  const finished = await change({
    id,
    data: counts.recipients
      ? { problem: null, sentAt: now(), status: 'sent' }
      : {
          problem: 'Nobody in its audience can get it any more. Choose others and send it again.',
          status: 'failed',
        },
    payload,
    status: ['sending'],
  })

  if (finished) {
    payload.logger.info({
      msg: `EDM ${id}: ${counts.sent} sent, ${counts.failed} refused, ${counts.skipped} left out`,
    })
  }
}

/** Stops an EDM that's being sent: those who haven't got it yet don't, until it's continued */
export const stopEdm = async ({ id, payload }: { id: string; payload: Payload }) =>
  change({
    id,
    data: { problem: 'Stopped by the team.', status: 'paused' },
    payload,
    status: ['sending'],
  })

/** Goes on with a stopped one. The team has seen why it stopped: only new problems stop it again. */
export const continueEdm = async ({ id, payload }: { id: string; payload: Payload }) => {
  const { bounced, complained, sent } = await countDeliveries({ edm: id, payload })

  return change({
    id,
    data: {
      accepted: { bounced, complained, sent },
      problem: null,
      startedAt: now(),
      status: 'sending',
      tries: 0,
    },
    payload,
    status: ['paused'],
  })
}
