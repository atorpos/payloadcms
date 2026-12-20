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

  const mailer =
    transport ??
    (settings &&
      nodemailer.createTransport({
        auth: settings.username ? { pass: settings.password, user: settings.username } : undefined,
        connectionTimeout: 5_000,
        greetingTimeout: 5_000,
        host: settings.host,
        ignoreTLS: settings.security === 'none',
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
      payload.logger.warn({ msg: 'SENDGRID_API_KEY is no longer used: emails go over SMTP (README: "Email")' })
    }

    return {
      defaultFromAddress,
      defaultFromName,
      name: 'smtp',
      sendEmail: async (message) => {
        if (problem || !mailer) {
          throw new Error(`Emails can't be sent: ${problem}`)
        }

        try {
          const info = await mailer.sendMail({
            ...message,
            from: message.from || { address: defaultFromAddress, name: defaultFromName },
          })
          return { messageId: info.messageId }
        } catch (err) {
          // A new error without a cause: the server's answer can name the sender and recipients
          throw new Error(`The mail server didn't take the email: ${withoutAddresses(errorMessage(err))}`)
        }
      },
    }
  }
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
