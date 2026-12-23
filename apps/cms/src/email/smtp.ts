import type { Transporter } from 'nodemailer'
import type { EmailAdapter } from 'payload'

import nodemailer from 'nodemailer'

/**
 * Sends Payload's emails (e.g. "forgot password") over SMTP, e.g. Amazon SES: the same settings as awoz-api and
 * the Vigor website. Without SMTP_HOST and EMAIL_FROM_ADDRESS, Payload only writes emails to the server log.
 *
 *   SMTP_HOST            e.g. email-smtp.eu-west-1.amazonaws.com
 *   SMTP_USERNAME        the SMTP credentials; for SES, the ones its console creates (not AWS access keys)
 *   SMTP_PASSWORD
 *   EMAIL_FROM_ADDRESS   an address on a domain verified with the mail service
 *   EMAIL_FROM_NAME      optional, defaults to "Payload CMS"
 *   SMTP_PORT            optional, defaults to 587
 *   SMTP_SECURITY        optional: starttls (default, port 587), tls (port 465), or none (only for a mail
 *                        server on the same machine)
 *
 * The connection is encrypted and the server's certificate checked unless SMTP_SECURITY=none, and starttls never
 * falls back to plain text. If the settings are wrong, the CMS logs why at startup and sending fails with that
 * reason, rather than writing the emails to the log.
 */
export const smtpAdapter = ({
  env = process.env,
  transport,
}: {
  env?: NodeJS.ProcessEnv
  /** Replaces the SMTP connection, for tests */
  transport?: Transporter
} = {}): EmailAdapter | undefined => {
  const { problem, settings } = readSmtpSettings({ env })
  if (!problem && !settings) {
    return undefined
  }

  /** A connection per email: `onHandedOver` is called once all of it is on its way to the server */
  const createMailer = ({ onHandedOver }: { onHandedOver: () => void }) =>
    transport ??
    (settings &&
      nodemailer.createTransport({
        auth: settings.username ? { pass: settings.password, user: settings.username } : undefined,
        connectionTimeout: 5_000,
        greetingTimeout: 5_000,
        host: settings.host,
        ignoreTLS: settings.security === 'none',
        logger: handoverLogger({ onHandedOver }),
        port: settings.port,
        requireTLS: settings.security === 'starttls',
        secure: settings.security === 'tls',
        socketTimeout: 15_000,
      }))

  const defaultFromAddress = settings?.fromAddress ?? ''
  const defaultFromName = settings?.fromName ?? 'Payload CMS'

  return ({ payload }) => {
    if (problem) {
      payload.logger.error({ msg: `Emails can't be sent: ${problem}` })
    }
    if (env.SENDGRID_API_KEY) {
      payload.logger.warn({
        msg: 'SENDGRID_API_KEY is no longer used: emails go over SMTP (README: "Email")',
      })
    }

    return {
      defaultFromAddress,
      defaultFromName,
      name: 'smtp',
      sendEmail: async (message) => {
        let wasHandedOver = false
        const mailer = createMailer({ onHandedOver: () => (wasHandedOver = true) })

        if (problem || !mailer) {
          throw new Error(`Emails can't be sent: ${problem}`)
        }

        try {
          const info = await mailer.sendMail({
            ...message,
            from: message.from || { address: defaultFromAddress, name: defaultFromName },
          })
          return { messageId: info.messageId, response: info.response }
        } catch (err) {
          // A new error without a cause: the server's answer can name the sender and recipients
          throw new EmailNotSentError({ err, wasHandedOver })
        }
      },
    }
  }
}

/**
 * nodemailer names the same step for a connection lost before and after the email was handed over, but logs when it was.
 * Nothing is written to the log.
 */
const handoverLogger = ({ onHandedOver }: { onHandedOver: () => void }) => {
  const ignore = () => {}

  return {
    debug: ignore,
    error: ignore,
    fatal: ignore,
    info: (entry: unknown) => {
      if ((entry as { tnx?: string } | undefined)?.tnx === 'message') {
        onHandedOver()
      }
    },
    level: ignore,
    trace: ignore,
    warn: ignore,
  }
}

/**
 * The mail server didn't take the email. Beyond the message, only what tells whether to try again: the server's answer
 * code, e.g. 454 or 550, and whether the whole email was on its way already.
 */
export class EmailNotSentError extends Error {
  readonly responseCode?: number
  readonly wasHandedOver: boolean

  constructor({ err, wasHandedOver }: { err: unknown; wasHandedOver: boolean }) {
    super(`The mail server didn't take the email: ${withoutAddresses(errorMessage(err))}`)
    this.name = 'EmailNotSentError'
    this.wasHandedOver = wasHandedOver

    const { responseCode } = (err ?? {}) as { responseCode?: unknown }
    this.responseCode = typeof responseCode === 'number' ? responseCode : undefined
  }
}

/** Whether this address was refused, the email may have arrived, or the server couldn't take any email right now */
export const outcomeOf = (err: unknown): 'failed' | 'later' | 'unknown' => {
  if (!(err instanceof EmailNotSentError)) {
    // Not the mail server: a fault in rendering it, the same for everyone
    return 'later'
  }

  const { responseCode, wasHandedOver } = err

  if (responseCode) {
    // 4xx: try again, e.g. SES's 454 for too many at once; 530 to 538: our credentials
    return responseCode < 500 || (responseCode >= 530 && responseCode <= 538) ? 'later' : 'failed'
  }

  return wasHandedOver ? 'unknown' : 'later'
}

export type SmtpSettings = {
  fromAddress: string
  fromName: string
  host: string
  password: string
  port: number
  security: 'none' | 'starttls' | 'tls'
  username: string
}

/** Neither SMTP_HOST nor EMAIL_FROM_ADDRESS set: email isn't set up, and Payload writes emails to the log */
export const readSmtpSettings = ({
  env,
}: {
  env: NodeJS.ProcessEnv
}): { problem?: string; settings?: SmtpSettings } => {
  const host = env.SMTP_HOST?.trim() || ''
  const fromAddress = env.EMAIL_FROM_ADDRESS?.trim() || ''
  if (!host && !fromAddress) {
    return {}
  }
  if (!host) {
    return { problem: 'set SMTP_HOST (README: "Email")' }
  }
  if (!fromAddress) {
    return { problem: 'set EMAIL_FROM_ADDRESS (README: "Email")' }
  }

  const security = env.SMTP_SECURITY?.trim().toLowerCase() || 'starttls'
  if (security !== 'starttls' && security !== 'tls' && security !== 'none') {
    return { problem: `SMTP_SECURITY must be starttls, tls or none, not "${security}"` }
  }

  const port = Number(env.SMTP_PORT?.trim() || 587)
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    return { problem: `SMTP_PORT must be a port number, not "${env.SMTP_PORT}"` }
  }

  return {
    settings: {
      fromAddress,
      fromName: env.EMAIL_FROM_NAME?.trim() || 'Payload CMS',
      host,
      password: env.SMTP_PASSWORD?.trim() || '',
      port,
      security,
      username: env.SMTP_USERNAME?.trim() || '',
    },
  }
}

/** Mail servers quote addresses in their answers (e.g. SES: "Email address is not verified … noreply@…") */
export const withoutAddresses = (text: string): string =>
  text.replace(/[\w.%+-]+@[\w-]+(\.[\w-]+)+/g, '<address>').slice(0, 500)

const errorMessage = (err: unknown): string => (err instanceof Error ? err.message : String(err))
