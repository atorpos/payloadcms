import type {
  CollectionBeforeChangeHook,
  CollectionBeforeDeleteHook,
  Payload,
  PayloadRequest,
} from 'payload'

import { APIError, ValidationError } from 'payload'

import type { Edm, MarketingSetting } from '../payload-types'

import { findAudience, recipientsOf } from './audience'
import { MAX_HTML_BYTES } from './limits'
import { hasContent, renderEdm } from './render'
import { canSendEmail } from './send'

/** What has to be set before any EDM can go out, in words for the team; null when all is there */
export const missingSetting = ({
  payload,
  settings,
}: {
  payload: Payload
  settings: MarketingSetting
}) => {
  if (!canSendEmail(payload)) {
    return 'The CMS can’t send emails yet: set SMTP_HOST and EMAIL_FROM_ADDRESS on the server (README: “Email”).'
  }
  if (!/^https?:\/\//.test(payload.config.serverURL ?? '')) {
    return 'Set SERVER_URL on the server: the unsubscribe link needs it.'
  }

  const missing = [
    !settings.fromName?.trim() && 'the sender name',
    !settings.postalAddress?.trim() && 'your postal address',
  ].filter(Boolean)

  return missing.length
    ? `Fill in ${missing.join(' and ')} under Marketing → Settings first.`
    : null
}

/** Why this EDM can't be sent as it is, by field */
const problemWith = async ({
  edm,
  req,
}: {
  edm: Edm
  req: PayloadRequest
}): Promise<{ message: string; path: string } | null> => {
  const { payload } = req
  const settings = await payload.findGlobal({
    slug: 'marketing-settings',
    depth: 0,
    overrideAccess: true,
    req,
  })
  const missing = missingSetting({ payload, settings })

  if (missing) {
    return { message: missing, path: 'delivery' }
  }
  if (!hasContent(edm)) {
    return { message: 'The email is still empty.', path: edm.content === 'html' ? 'html' : 'body' }
  }

  const { html } = renderEdm({
    contact: {},
    edm,
    serverURL: payload.config.serverURL ?? '',
    settings,
    unsubscribeUrl: '',
  })

  if (Buffer.byteLength(html) > MAX_HTML_BYTES) {
    return {
      message:
        'The email is too long: Gmail cuts off its end, with the unsubscribe link. Shorten it.',
      path: edm.content === 'html' ? 'html' : 'body',
    }
  }

  const audience = await findAudience({ edm, payload })

  if (!recipientsOf({ audience, edm }).length) {
    return {
      message: audience.length
        ? `None of these ${audience.length} contacts has agreed to marketing emails (Permission on the client).`
        : 'Nobody in this audience can get EDMs: mark contacts with “Can receive EDMs” first.',
      path: 'audience.permission',
    }
  }

  return null
}

const refuse = (error: { message: string; path: string }, req: PayloadRequest) => {
  throw new ValidationError({ collection: 'edms', errors: [error], req })
}

/** EDMs → before one is saved: its status, and everything it needs before it can be sent */
export const prepareEdm: CollectionBeforeChangeHook<Edm> = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  // A copy (Duplicate) gets the original as originalDoc too, but is a new EDM
  const status = operation === 'update' ? originalDoc?.status : null

  if (status === 'sending' || status === 'sent' || status === 'paused') {
    refuse(
      {
        message:
          'This EDM has gone out and can no longer be changed. Duplicate it to send another.',
        path: 'delivery',
      },
      req,
    )
  }

  // What an earlier try left behind, or the original of a copy
  const fresh: Partial<Edm> = {
    ...data,
    accepted: { bounced: null, complained: null, sent: null },
    problem: null,
    recipientsAt: null,
    results: {
      bounced: null,
      complained: null,
      failed: null,
      recipients: null,
      sent: null,
      skipped: null,
      unsubscribed: null,
    },
    scheduledBy: null,
    sentAt: null,
    startedAt: null,
    tries: null,
  }
  const delivery = data.delivery ?? (operation === 'update' ? originalDoc?.delivery : null)

  if (delivery !== 'now' && delivery !== 'scheduled') {
    return { ...fresh, sendAt: null, status: 'draft' }
  }

  const problem = await problemWith({
    edm: { ...(operation === 'update' ? originalDoc : {}), ...data } as Edm,
    req,
  })

  if (problem) {
    refuse(problem, req)
  }

  return {
    ...fresh,
    scheduledBy: req.user?.id ?? null,
    sendAt: delivery === 'now' ? new Date().toISOString() : data.sendAt,
    status: 'queued',
  }
}

/** EDMs → before one is deleted: one that went out is the record of who got what, and with whose go-ahead */
export const keepSentEdm: CollectionBeforeDeleteHook = async ({ id, req }) => {
  const edm = await req.payload.findByID({
    id,
    collection: 'edms',
    depth: 0,
    disableErrors: true,
    overrideAccess: true,
    req,
  })

  if (edm && ['paused', 'sending', 'sent'].includes(edm.status)) {
    throw new APIError(
      'An EDM that went out can’t be deleted: it’s the record of who got it.',
      409,
      null,
      true,
    )
  }
}
