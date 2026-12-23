import { createVerify, X509Certificate } from 'node:crypto'

/** Messages of an Amazon SNS topic, whether they're genuine, and what SES reports in them (./sesEvents.ts) */

export type SnsMessage = {
  Message: string
  MessageId: string
  Signature: string
  SignatureVersion: string
  SigningCertURL: string
  Subject?: string
  SubscribeURL?: string
  Timestamp: string
  Token?: string
  TopicArn: string
  Type: 'Notification' | 'SubscriptionConfirmation' | 'UnsubscribeConfirmation'
}

const FIELDS: Record<string, readonly (keyof SnsMessage)[]> = {
  Notification: ['Message', 'MessageId', 'Subject', 'Timestamp', 'TopicArn', 'Type'],
  SubscriptionConfirmation: [
    'Message',
    'MessageId',
    'SubscribeURL',
    'Timestamp',
    'Token',
    'TopicArn',
    'Type',
  ],
}

/** Only SNS itself: the certificate and the confirmation are fetched from there */
export const isSnsUrl = (value: string | undefined) => {
  try {
    const { hostname, port, protocol, username } = new URL(value ?? '')
    return (
      protocol === 'https:' &&
      !port &&
      !username &&
      /^sns\.[a-z0-9-]+\.amazonaws\.com(?:\.cn)?$/.test(hostname)
    )
  } catch {
    return false
  }
}

/** What SNS signed: each field's name and value on lines of their own, in this order */
export const signedText = (message: SnsMessage) =>
  (FIELDS[message.Type] ?? [])
    .filter((field) => message[field] !== undefined)
    .map((field) => `${field}\n${message[field]}\n`)
    .join('')

export const isSignedBySns = ({
  certificate,
  message,
}: {
  certificate: string
  message: SnsMessage
}) => {
  const algorithm = { '1': 'RSA-SHA1', '2': 'RSA-SHA256' }[message.SignatureVersion]

  if (!algorithm || !FIELDS[message.Type]) {
    return false
  }

  try {
    const { publicKey, validFrom, validTo } = new X509Certificate(certificate)

    return (
      Date.parse(validFrom) <= Date.now() &&
      Date.now() <= Date.parse(validTo) &&
      createVerify(algorithm)
        .update(signedText(message), 'utf8')
        .verify(publicKey, message.Signature, 'base64')
    )
  } catch {
    return false
  }
}

export type SesEvent = {
  bounce?: { bouncedRecipients?: { emailAddress?: string }[]; bounceType?: string }
  complaint?: { complainedRecipients?: { emailAddress?: string }[] }
  /** Of a configuration set's events; `notificationType` of an identity's notifications */
  eventType?: string
  mail?: { messageId?: string }
  notificationType?: string
}

/** The addresses an event says not to email again, and why */
export const answersIn = (event: SesEvent) => {
  const type = event.eventType ?? event.notificationType
  const addresses = (recipients: { emailAddress?: string }[] | undefined) =>
    (recipients ?? []).flatMap(({ emailAddress }) => {
      // "Name <address>" in some reports
      const address = emailAddress?.match(/<([^<>]+)>\s*$/)?.[1] ?? emailAddress
      return address?.includes('@') ? address.trim() : []
    })

  if (type === 'Bounce' && event.bounce?.bounceType === 'Permanent') {
    return { answer: 'bounced' as const, emails: addresses(event.bounce.bouncedRecipients) }
  }
  if (type === 'Complaint') {
    return {
      answer: 'complained' as const,
      emails: addresses(event.complaint?.complainedRecipients),
    }
  }
  return null
}
