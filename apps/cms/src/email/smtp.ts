import type { SendMailOptions } from 'nodemailer'
import type { EmailAdapter, SendEmailOptions } from 'payload'

import nodemailer from 'nodemailer'

export type SmtpSecurity = 'none' | 'starttls' | 'tls'

/**
 * Sends Payload's emails (e.g. "forgot password") over SMTP, such as Amazon SES. Enabled when
 * SMTP_HOST is set; without it Payload only writes emails to the server log.
 *
 *   SMTP_HOST           e.g. email-smtp.us-east-1.amazonaws.com (the region of your SES identity)
 *   SMTP_PORT           optional, defaults to 587
 *   SMTP_USERNAME       the SES SMTP credentials (not AWS access keys)
 *   SMTP_PASSWORD
 *   SMTP_SECURITY       optional: starttls (default, refuses servers that can't encrypt), tls (port 465)
 *                       or none (local test servers only)
 *   EMAIL_FROM_ADDRESS  an address on a domain (or an address) verified in SES
 *   EMAIL_FROM_NAME     optional, defaults to "Payload CMS"
 *
 * Throws when SMTP_HOST is set but the rest can't work, so a wrong setting stops the CMS at startup
 * instead of failing on the first email.
 */
export const smtpAdapter = ({
  env = process.env,
}: { env?: Record<string, string | undefined> } = {}): EmailAdapter | undefined => {
  const host = env.SMTP_HOST?.trim()
  if (!host) {
    return undefined
  }

  const defaultFromAddress = env.EMAIL_FROM_ADDRESS?.trim() || ''
  if (!/^[^@\s]+@[^@\s]+$/.test(defaultFromAddress)) {
    throw new Error('SMTP_HOST is set: set EMAIL_FROM_ADDRESS to a sender address, e.g. cms@example.com')
  }

  const username = env.SMTP_USERNAME || ''
  const password = env.SMTP_PASSWORD || ''
  if (Boolean(username) !== Boolean(password)) {
    throw new Error('Set both SMTP_USERNAME and SMTP_PASSWORD, or neither')
  }

  const security = parseSecurity({ value: env.SMTP_SECURITY })
  const port = parsePort({ value: env.SMTP_PORT })
  const defaultFromName = env.EMAIL_FROM_NAME?.trim() || 'Payload CMS'

  const transport = nodemailer.createTransport({
    auth: username ? { pass: password, user: username } : undefined,
    connectionTimeout: 5_000,
    greetingTimeout: 5_000,
    host,
    ignoreTLS: security === 'none',
    port,
    requireTLS: security === 'starttls',
    secure: security === 'tls',
    socketTimeout: 15_000,
  })

  return () => ({
    defaultFromAddress,
    defaultFromName,
    name: 'smtp',
    sendEmail: async (message: SendEmailOptions) => {
      try {
        const info = await transport.sendMail({
          ...message,
          from: message.from ?? { address: defaultFromAddress, name: defaultFromName },
        } as SendMailOptions)

        return { messageID: info.messageId }
      } catch (err) {
        // A new error without `cause`: SMTP errors quote recipient addresses, which mustn't reach the log
        throw new Error(`The SMTP server didn't take the email: ${describeSmtpError({ err })}`)
      }
    },
  })
}

/**
 * What went wrong, e.g. "EAUTH 535 Authentication Credentials Invalid", with email addresses
 * replaced by <address>.
 */
export const describeSmtpError = ({ err }: { err: unknown }): string => {
  const { code, message, response } = (err ?? {}) as {
    code?: unknown
    message?: unknown
    response?: unknown
  }
  const detail = typeof response === 'string' && response ? response : String(message ?? err)
  const text = [typeof code === 'string' ? code : '', detail].filter(Boolean).join(' ')

  return text
    .replace(/<?[^\s<>@"']+@[^\s<>@"']+>?/g, '<address>')
    .replace(/\s+/g, ' ')
    .trim()
}

const parseSecurity = ({ value }: { value: string | undefined }): SmtpSecurity => {
  const security = (value?.trim() || 'starttls').toLowerCase()
  if (security === 'none' || security === 'starttls' || security === 'tls') {
    return security
  }

  throw new Error(`SMTP_SECURITY must be starttls, tls or none, not "${value}"`)
}

const parsePort = ({ value }: { value: string | undefined }): number => {
  if (!value?.trim()) {
    return 587
  }

  const port = Number(value)
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error(`SMTP_PORT must be a port number such as 587, not "${value}"`)
  }

  return port
}
