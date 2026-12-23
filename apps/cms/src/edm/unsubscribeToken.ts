import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto'

/**
 * The code in an EDM's unsubscribe link: whose address it is and which EDM, encrypted (AES-256-GCM) with a key made
 * from PAYLOAD_SECRET. Links stay valid for good, also after the client or the EDM is deleted, nobody can make one
 * for another address, and the address isn't readable in the link or in the web server's log.
 */

const IV_BYTES = 12
const TAG_BYTES = 16

const keyOf = (secret: string) =>
  Buffer.from(hkdfSync('sha256', secret, 'vgems-edm', 'unsubscribe-link', 32))

export const createUnsubscribeToken = ({
  edm,
  email,
  secret,
}: {
  edm: null | string
  email: string
  secret: string
}) => {
  const iv = randomBytes(IV_BYTES)
  const cipher = createCipheriv('aes-256-gcm', keyOf(secret), iv)
  const text = Buffer.concat([cipher.update(JSON.stringify([email, edm]), 'utf8'), cipher.final()])

  return Buffer.concat([iv, cipher.getAuthTag(), text]).toString('base64url')
}

/** Whose link it is, or null for a code that isn't ours */
export const readUnsubscribeToken = ({
  secret,
  token,
}: {
  secret: string
  token: null | string | undefined
}): { edm: null | string; email: string } | null => {
  if (!token || token.length > 1000 || !/^[\w-]+$/.test(token)) {
    return null
  }

  const bytes = Buffer.from(token, 'base64url')

  if (bytes.length <= IV_BYTES + TAG_BYTES) {
    return null
  }

  try {
    const decipher = createDecipheriv('aes-256-gcm', keyOf(secret), bytes.subarray(0, IV_BYTES))
    decipher.setAuthTag(bytes.subarray(IV_BYTES, IV_BYTES + TAG_BYTES))
    const text = Buffer.concat([
      decipher.update(bytes.subarray(IV_BYTES + TAG_BYTES)),
      decipher.final(),
    ]).toString('utf8')
    const [email, edm] = JSON.parse(text) as [unknown, unknown]

    return typeof email === 'string' ? { edm: typeof edm === 'string' ? edm : null, email } : null
  } catch {
    return null
  }
}
