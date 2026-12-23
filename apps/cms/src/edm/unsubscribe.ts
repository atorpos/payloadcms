import type { Endpoint, PayloadRequest } from 'payload'

import { recordAnswer } from './answers'
import { escapeHtml } from './render'
import { readUnsubscribeToken } from './unsubscribeToken'

/**
 * The link at the end of every EDM: `/api/edm/unsubscribe?c=<code>`. Public, for whoever has the link; the code says
 * whose address it is (./unsubscribeToken.ts).
 *
 *   GET    a page with an Unsubscribe button. It changes nothing: mail filters open every link in an email
 *   POST   unsubscribes: the button, and the mail app's own Unsubscribe (List-Unsubscribe=One-Click, RFC 8058)
 */

const BUTTON =
  'font-family:inherit;font-size:16px;line-height:24px;font-weight:600;padding:12px 24px;border:0;border-radius:6px;background:#4f6b52;color:#fff;cursor:pointer'

const page = ({ body, status = 200, title }: { body: string; status?: number; title: string }) =>
  new Response(
    `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;background:#f0f4f1;color:#1f2933;font:16px/24px -apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<main style="max-width:480px;margin:15vh auto 0;padding:32px;background:#fff;border-radius:8px">
<h1 style="margin:0 0 16px;font-size:24px;line-height:32px">${escapeHtml(title)}</h1>
${body}
</main>
</body>
</html>`,
    {
      headers: {
        'Cache-Control': 'no-store',
        'Content-Security-Policy':
          "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
        'Content-Type': 'text/html; charset=utf-8',
        // The code is in the address: it goes nowhere else
        'Referrer-Policy': 'no-referrer',
        'X-Robots-Tag': 'noindex',
      },
      status,
    },
  )

/** "i•••@example.com": enough to recognize your own, not to learn someone else's from a forwarded email */
export const maskEmail = (email: string) => {
  const [name = '', domain = ''] = email.split('@')
  return `${name.slice(0, 1)}•••@${domain}`
}

const readLink = (req: PayloadRequest) => {
  const token = req.searchParams.get('c')
  return { link: readUnsubscribeToken({ secret: req.payload.secret, token }), token }
}

const invalid = () =>
  page({
    body: '<p style="margin:0">Open the unsubscribe link in the email again, or answer the email and we’ll take you off our list.</p>',
    status: 400,
    title: 'This link isn’t complete',
  })

const senderOf = async (req: PayloadRequest) => {
  const { fromName } = await req.payload.findGlobal({
    slug: 'marketing-settings',
    depth: 0,
    overrideAccess: true,
    select: { fromName: true },
  })
  return fromName?.trim() || 'us'
}

export const edmUnsubscribePageEndpoint: Endpoint = {
  handler: async (req) => {
    const { link, token } = readLink(req)

    if (!link) {
      return invalid()
    }

    const sender = escapeHtml(await senderOf(req))

    return page({
      body: `<p style="margin:0 0 24px">${escapeHtml(maskEmail(link.email))} will get no more marketing emails from ${sender}.</p>
<form method="post" action="?c=${token}"><button style="${BUTTON}">Unsubscribe</button></form>`,
      title: 'Unsubscribe?',
    })
  },
  method: 'get',
  path: '/edm/unsubscribe',
}

export const edmUnsubscribeEndpoint: Endpoint = {
  handler: async (req) => {
    const { link } = readLink(req)

    if (!link) {
      return invalid()
    }

    await recordAnswer({
      answer: 'unsubscribed',
      edm: link.edm,
      email: link.email,
      payload: req.payload,
    })

    const sender = escapeHtml(await senderOf(req))

    return page({
      body: `<p style="margin:0">${escapeHtml(maskEmail(link.email))} gets no more marketing emails from ${sender}. Answers to your own messages, orders and requests still arrive.</p>`,
      title: 'You’re unsubscribed',
    })
  },
  method: 'post',
  path: '/edm/unsubscribe',
}
