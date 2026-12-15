import crypto from 'node:crypto'

/**
 * The challenge a passkey signs, kept in a short-lived cookie signed with PAYLOAD_SECRET rather than
 * in the database, so asking for one (anyone can, to sign in) stores nothing. The cookie is bound to
 * its purpose and, when registering, to the user. A sign-in records the challenge it used on the user
 * (src/passkeys/endpoints.ts), so a passkey response can't be replayed while the cookie still lasts.
 *
 * No Payload imports: tests/passkeys.test.ts runs it directly.
 */

export type ChallengePurpose = 'login' | 'register'

export const CHALLENGE_TTL_SECONDS = 5 * 60

export const challengeCookieName = ({ purpose }: { purpose: ChallengePurpose }) =>
  `payload-passkey-${purpose}`

export const createChallenge = ({
  purpose,
  userID,
}: {
  purpose: ChallengePurpose
  userID?: number | string
}): { challenge: string; cookieValue: string; expires: number } => {
  const challenge = crypto.randomBytes(32).toString('base64url')
  const expires = Math.floor(Date.now() / 1000) + CHALLENGE_TTL_SECONDS
  const payload = challengePayload({ challenge, expires, purpose, userID })

  return { challenge, cookieValue: `${challenge}.${expires}.${signature({ payload })}`, expires }
}

/** The challenge in the cookie, if it was made here for this purpose (and user) and hasn't expired */
export const readChallenge = ({
  purpose,
  userID,
  value,
}: {
  purpose: ChallengePurpose
  userID?: number | string
  value: null | string | undefined
}): { challenge: string; expires: number } | null => {
  if (!value || !process.env.PAYLOAD_SECRET) {
    return null
  }

  const [challenge, expiresText, givenSignature, ...rest] = value.split('.')
  const expires = Number(expiresText)
  if (!challenge || !givenSignature || rest.length || !Number.isSafeInteger(expires)) {
    return null
  }
  if (expires < Date.now() / 1000) {
    return null
  }

  const expected = signature({ payload: challengePayload({ challenge, expires, purpose, userID }) })
  const isValid =
    expected.length === givenSignature.length &&
    crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(givenSignature))

  return isValid ? { challenge, expires } : null
}

export const challengeCookieHeader = ({
  maxAge,
  purpose,
  value,
}: {
  maxAge: number
  purpose: ChallengePurpose
  value: string
}): string => {
  // Matches the auth cookie: only sent over HTTPS once the site is served over HTTPS
  const secure = process.env.SERVER_URL?.startsWith('https://') ? '; Secure' : ''

  return `${challengeCookieName({ purpose })}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Strict${secure}`
}

/** A short, non-reversible record of a used challenge, kept until it would have expired anyway */
export const usedChallengeRecord = ({
  challenge,
  expires,
}: {
  challenge: string
  expires: number
}) => `${crypto.createHash('sha256').update(challenge).digest('base64url').slice(0, 22)}.${expires}`

/** The records still worth keeping: those whose challenge could still be presented */
export const unexpiredRecords = ({ records }: { records: unknown }): string[] =>
  Array.isArray(records)
    ? records.filter(
        (record): record is string =>
          typeof record === 'string' && Number(record.split('.')[1]) >= Date.now() / 1000,
      )
    : []

const challengePayload = ({
  challenge,
  expires,
  purpose,
  userID,
}: {
  challenge: string
  expires: number
  purpose: ChallengePurpose
  userID?: number | string
}) => `${purpose}.${userID ?? '-'}.${challenge}.${expires}`

const signingKey = () =>
  crypto
    .createHmac('sha256', process.env.PAYLOAD_SECRET || '')
    .update('passkey-challenge')
    .digest()

const signature = ({ payload }: { payload: string }) =>
  crypto.createHmac('sha256', signingKey()).update(payload).digest('base64url')
