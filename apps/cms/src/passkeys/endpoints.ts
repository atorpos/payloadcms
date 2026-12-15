import type { AuthenticatedUser, Endpoint, PayloadRequest } from 'payload'

import { getFieldsToSign, jwtSign } from 'payload'
import { addSessionToUser, generatePayloadCookie, parseCookies } from 'payload/shared'

import type { ChallengePurpose } from './challenge'
import type { AuthenticationCredentialJSON, RegistrationCredentialJSON } from './webauthn'

import {
  createTwoFactorCookieValue,
  MAX_AGE_SECONDS,
  twoFactorCookieHeader,
} from '../twoFactor/cookie'
import {
  CHALLENGE_TTL_SECONDS,
  challengeCookieHeader,
  challengeCookieName,
  createChallenge,
  readChallenge,
  unexpiredRecords,
  usedChallengeRecord,
} from './challenge'
import {
  fromBase64url,
  PasskeyError,
  readUserHandle,
  relyingPartyFromURL,
  SUPPORTED_ALGORITHMS,
  toBase64url,
  verifyAuthentication,
  verifyRegistration,
} from './webauthn'

/**
 * Passkey endpoints on the users collection (`/api/users/passkeys/...`).
 *
 * Adding, listing and removing passkeys needs a logged-in session that passed two-factor (src/proxy.ts
 * refuses the rest). Signing in with one (`/passkeys/login/...`) needs no session: the passkey checks
 * the person on the device (PIN, fingerprint or face) and proves the device, so the new session counts
 * as two-factor verified, like one that entered an authenticator code.
 */

const MAX_PASSKEYS = 10
const MAX_NAME_LENGTH = 60

/** A passkey as kept on the user (the `passkeys` field) */
type StoredPasskey = {
  algorithm: number
  backedUp: boolean
  createdAt: string
  /** The credential ID, base64url */
  id: string
  lastUsedAt: null | string
  name: string
  /** SubjectPublicKeyInfo, DER, base64url */
  publicKey: string
  signCount: number
  transports: string[]
}

/** A passkey as the admin panel sees it: no key material */
export type PasskeySummary = Pick<
  StoredPasskey,
  'backedUp' | 'createdAt' | 'id' | 'lastUsedAt' | 'name'
>

type PasskeyState = {
  email?: null | string
  id: number | string
  lockUntil?: null | string
  passkeys?: unknown
  passkeyUsedChallenges?: unknown
}

export const passkeyEndpoints: Endpoint[] = [
  {
    // The user's passkeys, and whether passkeys work on this server at all
    handler: async (req) => {
      const user = await loadUser({ req })
      if (!user) {
        return error({ message: 'You must be logged in.', status: 401 })
      }

      return Response.json({
        isAvailable: Boolean(relyingParty()),
        passkeys: storedPasskeys({ user }).map(summary),
      })
    },
    method: 'get',
    path: '/passkeys',
  },
  {
    // Starts adding a passkey: the options for navigator.credentials.create()
    handler: async (req) => {
      const rp = relyingParty()
      if (!rp) {
        return unavailable()
      }

      const user = await loadUser({ req })
      if (!user) {
        return error({ message: 'You must be logged in.', status: 401 })
      }

      const passkeys = storedPasskeys({ user })
      if (passkeys.length >= MAX_PASSKEYS) {
        return error({
          message: `You have ${MAX_PASSKEYS} passkeys. Remove one to add another.`,
          status: 409,
        })
      }

      const { challenge, cookieValue } = createChallenge({ purpose: 'register', userID: user.id })
      const account = user.email || String(user.id)

      return Response.json(
        {
          attestation: 'none',
          authenticatorSelection: {
            requireResidentKey: true,
            residentKey: 'required',
            userVerification: 'required',
          },
          challenge,
          excludeCredentials: passkeys.map(({ id, transports }) => ({
            id,
            transports,
            type: 'public-key',
          })),
          pubKeyCredParams: SUPPORTED_ALGORITHMS.map((alg) => ({ alg, type: 'public-key' })),
          rp: { id: rp.id, name: rp.name },
          timeout: CHALLENGE_TTL_SECONDS * 1000,
          // The user handle is the user ID: at sign-in it tells which account the passkey belongs to
          user: {
            displayName: account,
            id: toBase64url({ bytes: Buffer.from(String(user.id)) }),
            name: account,
          },
        },
        { headers: challengeCookie({ purpose: 'register', value: cookieValue }) },
      )
    },
    method: 'post',
    path: '/passkeys/register/options',
  },
  {
    // Finishes adding a passkey with what navigator.credentials.create() returned
    handler: async (req) => {
      const rp = relyingParty()
      if (!rp) {
        return unavailable()
      }

      const user = await loadUser({ req })
      if (!user) {
        return error({ message: 'You must be logged in.', status: 401 })
      }

      const body = (await readBody({ req })) as {
        credential?: RegistrationCredentialJSON
        name?: unknown
      }
      const challenge = readChallenge({
        purpose: 'register',
        userID: user.id,
        value: parseCookies(req.headers).get(challengeCookieName({ purpose: 'register' })),
      })
      if (!challenge) {
        return expired({ purpose: 'register' })
      }

      let registered: ReturnType<typeof verifyRegistration>
      try {
        registered = verifyRegistration({
          credential: body.credential!,
          expectedChallenge: challenge.challenge,
          relyingParty: rp,
        })
      } catch (err) {
        return passkeyErrorResponse({ err, purpose: 'register' })
      }

      const passkeys = storedPasskeys({ user })
      if (passkeys.length >= MAX_PASSKEYS) {
        return error({
          message: `You have ${MAX_PASSKEYS} passkeys. Remove one to add another.`,
          status: 409,
        })
      }
      if (passkeys.some(({ id }) => id === registered.credentialID)) {
        return error({ message: 'This passkey is already added.', status: 409 })
      }

      const passkey: StoredPasskey = {
        algorithm: registered.algorithm,
        backedUp: registered.backedUp,
        createdAt: new Date().toISOString(),
        id: registered.credentialID,
        lastUsedAt: null,
        name: passkeyName({ fallback: `Passkey ${passkeys.length + 1}`, value: body.name }),
        publicKey: registered.publicKey,
        signCount: registered.signCount,
        transports: registered.transports,
      }

      // Before saving: the adapter changes the data it is given
      const added = summary(passkey)

      await saveUser({ data: { passkeys: [...passkeys, passkey] }, id: user.id, req })

      return Response.json(
        { passkey: added },
        { headers: challengeCookie({ maxAge: 0, purpose: 'register', value: '' }) },
      )
    },
    method: 'post',
    path: '/passkeys/register/verify',
  },
  {
    // Removes one of the user's passkeys
    handler: async (req) => {
      const user = await loadUser({ req })
      if (!user) {
        return error({ message: 'You must be logged in.', status: 401 })
      }

      const passkeys = storedPasskeys({ user })
      const remaining = passkeys.filter(({ id }) => id !== req.routeParams?.id)
      if (remaining.length === passkeys.length) {
        return error({ message: 'That passkey was not found.', status: 404 })
      }

      await saveUser({ data: { passkeys: remaining }, id: user.id, req })

      return Response.json({ ok: true })
    },
    method: 'delete',
    path: '/passkeys/:id',
  },
  {
    // Starts signing in: the options for navigator.credentials.get(), for any passkey saved for this site
    handler: () => {
      const rp = relyingParty()
      if (!rp || !process.env.PAYLOAD_SECRET) {
        return unavailable()
      }

      const { challenge, cookieValue } = createChallenge({ purpose: 'login' })

      return Response.json(
        {
          allowCredentials: [],
          challenge,
          rpId: rp.id,
          timeout: CHALLENGE_TTL_SECONDS * 1000,
          userVerification: 'required',
        },
        { headers: challengeCookie({ purpose: 'login', value: cookieValue }) },
      )
    },
    method: 'post',
    path: '/passkeys/login/options',
  },
  {
    // Signs in with what navigator.credentials.get() returned: the same session and cookies as a
    // password login (Payload's login operation), and the two-factor cookie for that session
    handler: async (req) => {
      const rp = relyingParty()
      if (!rp || !process.env.PAYLOAD_SECRET) {
        return unavailable()
      }

      const body = (await readBody({ req })) as { credential?: AuthenticationCredentialJSON }
      const credential = body.credential
      const challenge = readChallenge({
        purpose: 'login',
        value: parseCookies(req.headers).get(challengeCookieName({ purpose: 'login' })),
      })
      if (!challenge) {
        return expired({ purpose: 'login' })
      }

      let userID: null | string
      let credentialID: string
      try {
        userID = readUserHandle({ value: credential?.response?.userHandle })
        credentialID = toBase64url({
          bytes: fromBase64url({ maxBytes: 1023, name: 'credential ID', value: credential?.rawId }),
        })
      } catch (err) {
        return passkeyErrorResponse({ err, purpose: 'login' })
      }

      const user = userID ? await loadUserByID({ id: userID, req }) : null
      const passkey = user
        ? storedPasskeys({ user }).find(({ id }) => id === credentialID)
        : undefined
      if (!user || !passkey) {
        // The same answer whether the account or the passkey is unknown
        return error({
          message: 'This passkey is not set up for an account here. Sign in with your password.',
          status: 400,
        })
      }

      let verified: ReturnType<typeof verifyAuthentication>
      try {
        verified = verifyAuthentication({
          credential: credential!,
          expectedChallenge: challenge.challenge,
          relyingParty: rp,
          stored: passkey,
        })
      } catch (err) {
        return passkeyErrorResponse({ err, purpose: 'login' })
      }

      const usedChallenges = unexpiredRecords({ records: user.passkeyUsedChallenges })
      const record = usedChallengeRecord(challenge)
      if (usedChallenges.includes(record)) {
        return expired({ purpose: 'login' })
      }

      // Payload's lock after too many wrong passwords applies here too
      if (user.lockUntil && new Date(user.lockUntil) > new Date()) {
        return error({
          message: 'This account is locked after too many failed logins. Try again later.',
          status: 401,
        })
      }

      const updates = {
        passkeys: storedPasskeys({ user }).map((stored) =>
          stored.id === passkey.id
            ? {
                ...stored,
                backedUp: verified.backedUp,
                lastUsedAt: new Date().toISOString(),
                signCount: verified.signCount,
              }
            : stored,
        ),
        passkeyUsedChallenges: [...usedChallenges, record],
      }
      await saveUser({ data: updates, id: user.id, req })

      // addSessionToUser writes the whole user back, so it starts from the user as now stored (the
      // adapter changes the data object it is given, so that can't be merged in instead)
      const savedUser = await loadUserByID({ id: user.id, req })
      if (!savedUser) {
        return error({ message: 'That account no longer exists.', status: 400 })
      }

      const { sid, token } = await startSession({ req, user: savedUser })

      const headers = new Headers()
      headers.append(
        'Set-Cookie',
        generatePayloadCookie({
          collectionAuthConfig: req.payload.collections.users.config.auth,
          cookiePrefix: req.payload.config.cookiePrefix,
          token,
        }),
      )
      headers.append(
        'Set-Cookie',
        twoFactorCookieHeader({
          maxAge: MAX_AGE_SECONDS,
          value: createTwoFactorCookieValue({ session: { sid, userID: user.id } }),
        }),
      )
      headers.append(
        'Set-Cookie',
        challengeCookieHeader({ maxAge: 0, purpose: 'login', value: '' }),
      )

      return Response.json({ user: { email: user.email, id: user.id } }, { headers })
    },
    method: 'post',
    path: '/passkeys/login/verify',
  },
]

/**
 * Logs the user in as Payload's login operation does after a correct password: a new session on the
 * user, then a token for it. The users collection has no beforeLogin/afterLogin hooks; add their
 * calls here if it ever gets some.
 */
const startSession = async ({ req, user }: { req: PayloadRequest; user: PasskeyState }) => {
  const collectionConfig = req.payload.collections.users.config
  const authenticatedUser = user as unknown as AuthenticatedUser

  const { sid } = await addSessionToUser({
    collectionConfig,
    payload: req.payload,
    req,
    user: authenticatedUser,
  })

  const { token } = await jwtSign({
    fieldsToSign: getFieldsToSign({
      collectionConfig,
      email: String(user.email ?? ''),
      sid,
      user: authenticatedUser,
    }),
    secret: req.payload.secret,
    tokenExpiration: collectionConfig.auth.tokenExpiration,
  })

  return { sid, token }
}

const relyingParty = () => relyingPartyFromURL({ serverURL: process.env.SERVER_URL })

const error = ({ message, status }: { message: string; status: number }) =>
  Response.json({ errors: [{ message }] }, { status })

const unavailable = () =>
  error({
    message: 'Passkeys need SERVER_URL to be the HTTPS address of this CMS.',
    status: 503,
  })

const expired = ({ purpose }: { purpose: ChallengePurpose }) =>
  Response.json(
    { errors: [{ message: 'The passkey request expired. Try again.' }] },
    { headers: challengeCookie({ maxAge: 0, purpose, value: '' }), status: 400 },
  )

const passkeyErrorResponse = ({ err, purpose }: { err: unknown; purpose: ChallengePurpose }) => {
  if (!(err instanceof PasskeyError)) {
    throw err
  }

  // A failed attempt uses up the challenge: the next one asks for a new one
  return Response.json(
    { errors: [{ message: err.message }] },
    { headers: challengeCookie({ maxAge: 0, purpose, value: '' }), status: 400 },
  )
}

const challengeCookie = ({
  maxAge = CHALLENGE_TTL_SECONDS,
  purpose,
  value,
}: {
  maxAge?: number
  purpose: ChallengePurpose
  value: string
}) => ({ 'Set-Cookie': challengeCookieHeader({ maxAge, purpose, value }) })

const readBody = async ({ req }: { req: PayloadRequest }): Promise<Record<string, unknown>> => {
  const body = (await req.json?.().catch(() => null)) as unknown
  return body && typeof body === 'object' ? (body as Record<string, unknown>) : {}
}

const passkeyName = ({ fallback, value }: { fallback: string; value: unknown }) => {
  // Printable text only: it is shown back in the admin panel
  const name =
    typeof value === 'string' ? value.replace(/\p{C}/gu, '').trim().slice(0, MAX_NAME_LENGTH) : ''
  return name || fallback
}

const summary = ({ backedUp, createdAt, id, lastUsedAt, name }: StoredPasskey): PasskeySummary => ({
  backedUp,
  createdAt,
  id,
  lastUsedAt,
  name,
})

/** The passkeys kept on the user, skipping anything that isn't one */
const storedPasskeys = ({ user }: { user: PasskeyState }): StoredPasskey[] =>
  Array.isArray(user.passkeys)
    ? user.passkeys.filter(
        (passkey): passkey is StoredPasskey =>
          Boolean(passkey) &&
          typeof passkey.id === 'string' &&
          typeof passkey.publicKey === 'string' &&
          typeof passkey.algorithm === 'number' &&
          typeof passkey.signCount === 'number',
      )
    : []

const loadUser = async ({ req }: { req: PayloadRequest }) => {
  if (!req.user || req.user.collection !== 'users') {
    return null
  }

  return loadUserByID({ id: req.user.id, req })
}

/** The stored user, including the fields the API never exposes; null for an ID that can't be one */
const loadUserByID = async ({ id, req }: { id: number | string; req: PayloadRequest }) => {
  try {
    return await req.payload.db.findOne<PasskeyState>({
      collection: 'users',
      req,
      where: { id: { equals: id } },
    })
  } catch {
    return null
  }
}

const saveUser = async ({
  data,
  id,
  req,
}: {
  data: Partial<Omit<PasskeyState, 'id'>>
  id: number | string
  req: PayloadRequest
}) => {
  await req.payload.db.updateOne({
    collection: 'users',
    data,
    id,
    req,
    returning: false,
  })
}
