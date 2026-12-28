import type { Endpoint, PayloadRequest } from 'payload'

import type { Edm, MarketingSetting } from '../payload-types'

import { findAudience, recipientsOf } from './audience'
import { blockedEmails, normalizeEmail } from './eligibility'
import { htmlProblem } from './limits'
import { missingSetting } from './prepare'
import { hasContent, renderEdm } from './render'
import { continueEdm, sendOne, stopEdm } from './send'

/**
 * What the buttons on an EDM do (../components/Marketing/EdmActions.tsx). For logged-in users, whom src/proxy.ts has
 * asked for their two-factor code. All work on the EDM as it was last saved.
 *
 *   GET  /api/edms/:id/preview    the email as HTML, with an example contact
 *   GET  /api/edms/:id/audience   { recipients, withoutPermission, countries: [{ name, count }], missing, problem }:
 *                                 `missing` in the settings, `problem` with the email itself
 *   POST /api/edms/:id/test       { to }: sends it to one address
 *   POST /api/edms/:id/stop       no further emails; 409 when it isn't going out
 *   POST /api/edms/:id/continue   goes on with a stopped one; 409 when it isn't stopped
 */

const EXAMPLE = { company: 'Example Jewellers', name: 'Alex Example' }
const MAX_COUNTRIES = 8

const problem = (status: number, message: string) =>
  Response.json({ errors: [{ message }] }, { status })

/** The EDM with its images, as this user may see it; or the refusal */
const findEdm = async (req: PayloadRequest): Promise<Edm | Response> => {
  if (!req.user) {
    return problem(401, 'Log in first.')
  }

  const id = req.routeParams?.id
  const edm =
    typeof id === 'string' && /^[a-f0-9]{24}$/.test(id)
      ? await req.payload.findByID({
          id,
          collection: 'edms',
          depth: 1,
          disableErrors: true,
          overrideAccess: false,
          req,
        })
      : null

  return edm ?? problem(404, 'EDM not found.')
}

const settingsOf = (req: PayloadRequest) =>
  req.payload.findGlobal({ slug: 'marketing-settings', depth: 0, overrideAccess: false, req })

/** The email as the example contact would get it, with links that lead nowhere */
const exampleHtml = ({
  edm,
  req,
  settings,
}: {
  edm: Edm
  req: PayloadRequest
  settings: MarketingSetting
}) =>
  renderEdm({
    contact: EXAMPLE,
    edm,
    serverURL: req.payload.config.serverURL ?? '',
    settings,
    unsubscribeUrl: '#',
  }).html

const previewEndpoint: Endpoint = {
  handler: async (req) => {
    const edm = await findEdm(req)

    if (edm instanceof Response) {
      return edm
    }

    const html = exampleHtml({ edm, req, settings: await settingsOf(req) })

    return new Response(html, {
      headers: {
        'Cache-Control': 'no-store',
        // Pasted HTML, on the admin panel's own address: nothing in it may run or reach the panel. Images inside the
        // HTML itself (data:) don't show, as in Gmail.
        'Content-Security-Policy':
          "sandbox allow-popups; default-src 'none'; img-src https: http:; style-src 'unsafe-inline'; font-src https: data:",
        'Content-Type': 'text/html; charset=utf-8',
        'Referrer-Policy': 'no-referrer',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  },
  method: 'get',
  path: '/:id/preview',
}

const audienceEndpoint: Endpoint = {
  handler: async (req) => {
    const edm = await findEdm(req)

    if (edm instanceof Response) {
      return edm
    }

    const { payload } = req
    const settings = await settingsOf(req)
    const audience = await findAudience({ edm, payload })
    const recipients = recipientsOf({ audience, edm })
    const countries = new Map<string, number>()

    for (const { country } of recipients) {
      const name = country ?? 'No country'
      countries.set(name, (countries.get(name) ?? 0) + 1)
    }

    return Response.json({
      countries: [...countries]
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, MAX_COUNTRIES),
      inAudience: audience.length,
      missing: missingSetting({ payload, settings }),
      problem: hasContent(edm) ? htmlProblem(exampleHtml({ edm, req, settings })) : null,
      recipients: recipients.length,
      withoutPermission: recipients.filter(({ hasAgreed }) => !hasAgreed).length,
    })
  },
  method: 'get',
  path: '/:id/audience',
}

const testEndpoint: Endpoint = {
  handler: async (req) => {
    const edm = await findEdm(req)

    if (edm instanceof Response) {
      return edm
    }

    const { payload } = req
    const body = (await req.json?.().catch(() => null)) as { to?: unknown } | null
    const to = typeof body?.to === 'string' ? normalizeEmail(body.to) : null

    if (!to || !/^[^\s@"(),:;<>[\\\]]+@(?:[\w-]+\.)+[a-z]{2,}$/i.test(to)) {
      return problem(400, 'Enter one email address.')
    }

    const settings = await settingsOf(req)
    const missing = missingSetting({ payload, settings })

    if (missing) {
      return problem(409, missing)
    }
    if (!hasContent(edm)) {
      return problem(409, 'The email is still empty.')
    }

    const wrong = htmlProblem(exampleHtml({ edm, req, settings }))

    if (wrong) {
      return problem(409, wrong)
    }
    if ((await blockedEmails({ emails: [to], payload })).has(to)) {
      return problem(409, 'That address is on the do-not-email list.')
    }

    try {
      await sendOne({ contact: EXAMPLE, edm, payload, settings, subjectPrefix: '[Test] ', to })
    } catch (err) {
      payload.logger.error({ err, msg: `Could not send a test of EDM ${edm.id}` })
      return problem(502, err instanceof Error ? err.message : 'The email could not be sent.')
    }

    return Response.json({ sent: true })
  },
  method: 'post',
  path: '/:id/test',
}

const changeEndpoint = ({
  apply,
  path,
  refusal,
}: {
  apply: typeof stopEdm
  path: string
  refusal: string
}): Endpoint => ({
  handler: async (req) => {
    const edm = await findEdm(req)

    if (edm instanceof Response) {
      return edm
    }

    const changed = await apply({ id: edm.id, payload: req.payload })

    return changed ? Response.json({ status: changed.status }) : problem(409, refusal)
  },
  method: 'post',
  path,
})

export const edmAdminEndpoints = [
  previewEndpoint,
  audienceEndpoint,
  testEndpoint,
  changeEndpoint({ apply: stopEdm, path: '/:id/stop', refusal: 'It isn’t going out right now.' }),
  changeEndpoint({ apply: continueEdm, path: '/:id/continue', refusal: 'It isn’t stopped.' }),
]
