/**
 * Marketing emails ("EDMs") to clients: everything under Marketing in the admin panel (README: "EDMs").
 *
 *   eligibility.ts        who can get one, and the do-not-email list
 *   audience.ts           who an EDM goes to
 *   prepare.ts, send.ts   from saving one to sending it, by the job below, over SMTP (Amazon SES)
 *   render.ts             the email itself
 *   unsubscribe.ts        the link at its end
 *   sesEvents.ts          bounces and complaints, as Amazon SES reports them
 */
import type { JobsConfig } from 'payload'

import { DoNotEmailList } from './collections/DoNotEmail'
import { EdmDeliveries } from './collections/EdmDeliveries'
import { Edms } from './collections/Edms'
import { MarketingSettings } from './globals/MarketingSettings'
import { sendDueEdms } from './send'
import { edmSesEventsEndpoint } from './sesEvents'
import { edmUnsubscribeEndpoint, edmUnsubscribePageEndpoint } from './unsubscribe'

export const edmCollections = [Edms, EdmDeliveries, DoNotEmailList]
export const edmGlobals = [MarketingSettings]
export const edmEndpoints = [
  edmUnsubscribePageEndpoint,
  edmUnsubscribeEndpoint,
  edmSesEventsEndpoint,
]

const QUEUE = 'edm'
const EVERY_MINUTE = '* * * * *'

/**
 * Looks for EDMs to send every minute, in the running server only: Payload starts these timers when the server
 * answers its first request (Docker's health check asks every 30 seconds), and never in a build or a script.
 */
export const edmJobs: JobsConfig = {
  // Nobody needs to queue or run it by hand
  access: { cancel: () => false, queue: () => false, run: () => false },
  autoRun: [{ cron: EVERY_MINUTE, limit: 1, queue: QUEUE, silent: true }],
  deleteJobOnComplete: true,
  // After a restart in the middle of one, the next starts this much later
  processingLease: { duration: 5 * 60_000 },
  tasks: [
    {
      slug: 'sendEdms',
      handler: async ({ req }) => {
        await sendDueEdms({ payload: req.payload })
        return { output: {} }
      },
      schedule: [{ cron: EVERY_MINUTE, queue: QUEUE }],
    },
  ],
}
