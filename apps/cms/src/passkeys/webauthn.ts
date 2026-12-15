import crypto from 'node:crypto'

/**
 * The WebAuthn checks behind passkey sign-in (W3C Web Authentication, Level 3): registering a passkey
 * and signing in with one. Registration asks for no attestation, so any attestation statement the
 * authenticator sends is ignored, as with "none": a logged-in, two-factor verified user registers a
 * key that they hold. Passkeys use ES256 (P-256), EdDSA (Ed25519) or RS256 keys.
 *
 * No Payload imports: tests/passkeys.test.ts runs it directly.
 */

/** COSE algorithm IDs, in the order the browser should prefer them */
export const SUPPORTED_ALGORITHMS = [-8, -7, -257] as const

export type PasskeyAlgorithm = (typeof SUPPORTED_ALGORITHMS)[number]

/** Where passkeys belong: the CMS's own domain and origin, from SERVER_URL */
export type RelyingParty = { id: string; name: string; origin: string }

/** What the browser's `PublicKeyCredential` holds after `navigator.credentials.create()`, base64url-encoded */
export type RegistrationCredentialJSON = {
  id: string
  rawId: string
  response: { attestationObject: string; clientDataJSON: string; transports?: unknown }
  type: string
}

/** What the browser's `PublicKeyCredential` holds after `navigator.credentials.get()`, base64url-encoded */
export type AuthenticationCredentialJSON = {
  id: string
  rawId: string
  response: {
    authenticatorData: string
    clientDataJSON: string
    signature: string
    userHandle?: null | string
  }
  type: string
}

export type VerifiedRegistration = {
  algorithm: PasskeyAlgorithm
  /** Whether the passkey is synced to other devices (e.g. iCloud Keychain, Google Password Manager) */
  backedUp: boolean
  /** base64url */
  credentialID: string
  /** SubjectPublicKeyInfo, DER, base64url */
  publicKey: string
  signCount: number
  transports: string[]
}

export type StoredCredential = {
  algorithm: number
  publicKey: string
  signCount: number
}

export class PasskeyError extends Error {}

const TRANSPORTS = new Set(['ble', 'cable', 'hybrid', 'internal', 'nfc', 'smart-card', 'usb'])

/** Upper bounds on what a browser sends, so a request can't make the server parse megabytes */
const MAX_BYTES = {
  attestationObject: 16 * 1024,
  authenticatorData: 4 * 1024,
  clientDataJSON: 4 * 1024,
  credentialID: 1023,
  signature: 1024,
  userHandle: 64,
}

const FLAG_USER_PRESENT = 0x01
const FLAG_USER_VERIFIED = 0x04
const FLAG_BACKUP_STATE = 0x10
const FLAG_ATTESTED_CREDENTIAL_DATA = 0x40

export const relyingPartyFromURL = ({ serverURL }: { serverURL: string | undefined }) => {
  try {
    const url = new URL(serverURL || '')
    const isSecure = url.protocol === 'https:' || url.hostname === 'localhost'

    return isSecure && url.hostname
      ? ({ id: url.hostname, name: url.hostname, origin: url.origin } satisfies RelyingParty)
      : null
  } catch {
    return null
  }
}

export const toBase64url = ({ bytes }: { bytes: Uint8Array }): string =>
  Buffer.from(bytes).toString('base64url')

export const fromBase64url = ({
  maxBytes,
  name,
  value,
}: {
  maxBytes: number
  name: string
  value: unknown
}): Buffer => {
  if (
    typeof value !== 'string' ||
    !/^[\w-]*$/.test(value) ||
    value.length > Math.ceil((maxBytes * 4) / 3)
  ) {
    throw new PasskeyError(`The passkey response has no valid ${name}.`)
  }

  return Buffer.from(value, 'base64url')
}

export const verifyRegistration = ({
  credential,
  expectedChallenge,
  relyingParty,
}: {
  credential: RegistrationCredentialJSON
  expectedChallenge: string
  relyingParty: RelyingParty
}): VerifiedRegistration => {
  if (credential?.type !== 'public-key' || !credential.response) {
    throw new PasskeyError('That is not a passkey.')
  }

  checkClientData({
    clientDataJSON: fromBase64url({
      maxBytes: MAX_BYTES.clientDataJSON,
      name: 'client data',
      value: credential.response.clientDataJSON,
    }),
    expectedChallenge,
    expectedType: 'webauthn.create',
    relyingParty,
  })

  const attestation = decodeCbor({
    bytes: fromBase64url({
      maxBytes: MAX_BYTES.attestationObject,
      name: 'attestation',
      value: credential.response.attestationObject,
    }),
  })
  const authenticatorDataBytes = attestation instanceof Map ? attestation.get('authData') : null
  if (!(authenticatorDataBytes instanceof Buffer)) {
    throw new PasskeyError('The passkey response has no authenticator data.')
  }

  const authenticatorData = parseAuthenticatorData({ bytes: authenticatorDataBytes, relyingParty })
  if (!authenticatorData.credential) {
    throw new PasskeyError('The passkey response has no new credential.')
  }

  const rawID = fromBase64url({
    maxBytes: MAX_BYTES.credentialID,
    name: 'credential ID',
    value: credential.rawId,
  })
  if (!rawID.equals(authenticatorData.credential.id)) {
    throw new PasskeyError('The passkey response is inconsistent.')
  }

  const { algorithm, publicKey } = publicKeyFromCose({
    cose: authenticatorData.credential.publicKey,
  })
  const transports = Array.isArray(credential.response.transports)
    ? credential.response.transports.filter(
        (transport): transport is string =>
          typeof transport === 'string' && TRANSPORTS.has(transport),
      )
    : []

  return {
    algorithm,
    backedUp: authenticatorData.isBackedUp,
    credentialID: toBase64url({ bytes: rawID }),
    publicKey: toBase64url({ bytes: publicKey }),
    signCount: authenticatorData.signCount,
    transports,
  }
}

/**
 * Checks a sign-in with a stored passkey. Returns its new signature counter and backup state. A counter
 * that doesn't go up (when the authenticator keeps one) may mean a copied key, so it is refused.
 */
export const verifyAuthentication = ({
  credential,
  expectedChallenge,
  relyingParty,
  stored,
}: {
  credential: AuthenticationCredentialJSON
  expectedChallenge: string
  relyingParty: RelyingParty
  stored: StoredCredential
}): { backedUp: boolean; signCount: number } => {
  if (credential?.type !== 'public-key' || !credential.response) {
    throw new PasskeyError('That is not a passkey.')
  }

  const clientDataJSON = fromBase64url({
    maxBytes: MAX_BYTES.clientDataJSON,
    name: 'client data',
    value: credential.response.clientDataJSON,
  })
  checkClientData({ clientDataJSON, expectedChallenge, expectedType: 'webauthn.get', relyingParty })

  const authenticatorDataBytes = fromBase64url({
    maxBytes: MAX_BYTES.authenticatorData,
    name: 'authenticator data',
    value: credential.response.authenticatorData,
  })
  const authenticatorData = parseAuthenticatorData({ bytes: authenticatorDataBytes, relyingParty })

  const signedData = Buffer.concat([
    authenticatorDataBytes,
    crypto.createHash('sha256').update(clientDataJSON).digest(),
  ])
  const signature = fromBase64url({
    maxBytes: MAX_BYTES.signature,
    name: 'signature',
    value: credential.response.signature,
  })

  if (
    !isSignatureValid({
      algorithm: stored.algorithm,
      data: signedData,
      publicKey: stored.publicKey,
      signature,
    })
  ) {
    throw new PasskeyError('The passkey signature is not valid.')
  }

  const isCounted = authenticatorData.signCount > 0 || stored.signCount > 0
  if (isCounted && authenticatorData.signCount <= stored.signCount) {
    throw new PasskeyError('This passkey was used out of order. Remove it and add it again.')
  }

  return { backedUp: authenticatorData.isBackedUp, signCount: authenticatorData.signCount }
}

/** The user handle a passkey returns at sign-in: the user ID given to it when it was registered */
export const readUserHandle = ({ value }: { value: unknown }): null | string => {
  if (value === null || value === undefined || value === '') {
    return null
  }

  return fromBase64url({ maxBytes: MAX_BYTES.userHandle, name: 'user handle', value }).toString(
    'utf8',
  )
}

const checkClientData = ({
  clientDataJSON,
  expectedChallenge,
  expectedType,
  relyingParty,
}: {
  clientDataJSON: Buffer
  expectedChallenge: string
  expectedType: 'webauthn.create' | 'webauthn.get'
  relyingParty: RelyingParty
}) => {
  let clientData: { challenge?: unknown; crossOrigin?: unknown; origin?: unknown; type?: unknown }
  try {
    clientData = JSON.parse(clientDataJSON.toString('utf8'))
  } catch {
    throw new PasskeyError('The passkey response has no valid client data.')
  }

  if (clientData?.type !== expectedType) {
    throw new PasskeyError('The passkey response is for another operation.')
  }
  if (
    typeof clientData.challenge !== 'string' ||
    !isSameString({ a: clientData.challenge, b: expectedChallenge })
  ) {
    throw new PasskeyError('The passkey request expired. Try again.')
  }
  if (clientData.origin !== relyingParty.origin || clientData.crossOrigin === true) {
    throw new PasskeyError('The passkey response is for another site.')
  }
}

const parseAuthenticatorData = ({
  bytes,
  relyingParty,
}: {
  bytes: Buffer
  relyingParty: RelyingParty
}) => {
  if (bytes.length < 37) {
    throw new PasskeyError('The passkey response has no valid authenticator data.')
  }

  const rpIDHash = crypto.createHash('sha256').update(relyingParty.id).digest()
  if (!crypto.timingSafeEqual(bytes.subarray(0, 32), rpIDHash)) {
    throw new PasskeyError('The passkey is for another site.')
  }

  const flags = bytes[32]!
  if (!(flags & FLAG_USER_PRESENT) || !(flags & FLAG_USER_VERIFIED)) {
    // A passkey sign-in stands for two factors only when the device checked the person (PIN, Face ID, …)
    throw new PasskeyError('The passkey must check it is you (PIN, fingerprint or face).')
  }

  const result = {
    credential: null as { id: Buffer; publicKey: Map<unknown, unknown> } | null,
    isBackedUp: Boolean(flags & FLAG_BACKUP_STATE),
    signCount: bytes.readUInt32BE(33),
  }

  if (flags & FLAG_ATTESTED_CREDENTIAL_DATA) {
    // 16-byte AAGUID, 2-byte length, the credential ID, then its COSE public key
    if (bytes.length < 55) {
      throw new PasskeyError('The passkey response has no valid credential.')
    }

    const idLength = bytes.readUInt16BE(53)
    if (idLength === 0 || idLength > MAX_BYTES.credentialID || bytes.length < 55 + idLength) {
      throw new PasskeyError('The passkey response has no valid credential.')
    }

    const { end, value } = decodeCborItem({ bytes, depth: 0, offset: 55 + idLength })
    if (!(value instanceof Map) || end > bytes.length) {
      throw new PasskeyError('The passkey response has no valid public key.')
    }

    result.credential = { id: Buffer.from(bytes.subarray(55, 55 + idLength)), publicKey: value }
  }

  return result
}

/** A COSE key (RFC 9053) as a SubjectPublicKeyInfo DER key that node:crypto reads */
const publicKeyFromCose = ({
  cose,
}: {
  cose: Map<unknown, unknown>
}): { algorithm: PasskeyAlgorithm; publicKey: Buffer } => {
  const keyType = cose.get(1)
  const algorithm = cose.get(3)
  const bytes = (label: number, length?: number) => {
    const value = cose.get(label)
    if (!(value instanceof Buffer) || (length !== undefined && value.length !== length)) {
      throw new PasskeyError('This kind of passkey is not supported.')
    }
    return value.toString('base64url')
  }

  let jwk: crypto.JsonWebKey
  if (keyType === 2 && algorithm === -7 && cose.get(-1) === 1) {
    jwk = { crv: 'P-256', kty: 'EC', x: bytes(-2, 32), y: bytes(-3, 32) }
  } else if (keyType === 1 && algorithm === -8 && cose.get(-1) === 6) {
    jwk = { crv: 'Ed25519', kty: 'OKP', x: bytes(-2, 32) }
  } else if (keyType === 3 && algorithm === -257) {
    jwk = { e: bytes(-2), kty: 'RSA', n: bytes(-1) }
  } else {
    throw new PasskeyError('This kind of passkey is not supported.')
  }

  let key: crypto.KeyObject
  try {
    key = crypto.createPublicKey({ format: 'jwk', key: jwk })
  } catch {
    throw new PasskeyError('The passkey has no valid public key.')
  }

  if (key.asymmetricKeyType === 'rsa' && (key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) {
    throw new PasskeyError('This kind of passkey is not supported.')
  }

  return {
    algorithm: algorithm as PasskeyAlgorithm,
    publicKey: key.export({ format: 'der', type: 'spki' }),
  }
}

const isSignatureValid = ({
  algorithm,
  data,
  publicKey,
  signature,
}: {
  algorithm: number
  data: Buffer
  publicKey: string
  signature: Buffer
}): boolean => {
  try {
    const key = crypto.createPublicKey({
      format: 'der',
      key: Buffer.from(publicKey, 'base64url'),
      type: 'spki',
    })

    switch (algorithm) {
      case -7:
        return crypto.verify('sha256', data, { dsaEncoding: 'der', key }, signature)
      case -8:
        return crypto.verify(null, data, key, signature)
      case -257:
        return crypto.verify(
          'sha256',
          data,
          { key, padding: crypto.constants.RSA_PKCS1_PADDING },
          signature,
        )
      default:
        return false
    }
  } catch {
    return false
  }
}

const isSameString = ({ a, b }: { a: string; b: string }) =>
  a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b))

// MARK: CBOR

/**
 * Decodes one CBOR item (RFC 8949) taking up all the bytes. Only what WebAuthn uses: integers, byte
 * and text strings, arrays, maps, true/false/null, definite lengths. Maps become `Map`s, byte strings
 * `Buffer`s.
 */
export const decodeCbor = ({ bytes }: { bytes: Buffer }): unknown => {
  const { end, value } = decodeCborItem({ bytes, depth: 0, offset: 0 })
  if (end !== bytes.length) {
    throw new PasskeyError('The passkey response is not valid CBOR.')
  }
  return value
}

const MAX_CBOR_DEPTH = 8
const MAX_CBOR_ITEMS = 256

const decodeCborItem = ({
  bytes,
  depth,
  offset,
}: {
  bytes: Buffer
  depth: number
  offset: number
}): { end: number; value: unknown } => {
  const invalid = () => new PasskeyError('The passkey response is not valid CBOR.')

  if (depth > MAX_CBOR_DEPTH || offset >= bytes.length) {
    throw invalid()
  }

  const initial = bytes[offset]!
  const majorType = initial >> 5
  const info = initial & 0x1f
  let position = offset + 1

  const readLength = (): number => {
    if (info < 24) {
      return info
    }
    const size = { 24: 1, 25: 2, 26: 4, 27: 8 }[info]
    if (!size || position + size > bytes.length) {
      throw invalid()
    }
    const length =
      size === 8 ? Number(bytes.readBigUInt64BE(position)) : bytes.readUIntBE(position, size)
    position += size
    if (!Number.isSafeInteger(length)) {
      throw invalid()
    }
    return length
  }

  switch (majorType) {
    case 0:
    case 1: {
      const number = readLength()
      return { end: position, value: majorType === 0 ? number : -1 - number }
    }
    case 2:
    case 3: {
      const length = readLength()
      if (position + length > bytes.length) {
        throw invalid()
      }
      const content = bytes.subarray(position, position + length)
      return {
        end: position + length,
        value: majorType === 2 ? Buffer.from(content) : content.toString('utf8'),
      }
    }
    case 4: {
      const length = readLength()
      if (length > MAX_CBOR_ITEMS) {
        throw invalid()
      }
      const items: unknown[] = []
      for (let i = 0; i < length; i++) {
        const item = decodeCborItem({ bytes, depth: depth + 1, offset: position })
        items.push(item.value)
        position = item.end
      }
      return { end: position, value: items }
    }
    case 5: {
      const length = readLength()
      if (length > MAX_CBOR_ITEMS) {
        throw invalid()
      }
      const map = new Map<unknown, unknown>()
      for (let i = 0; i < length; i++) {
        const key = decodeCborItem({ bytes, depth: depth + 1, offset: position })
        const value = decodeCborItem({ bytes, depth: depth + 1, offset: key.end })
        if (map.has(key.value)) {
          throw invalid()
        }
        map.set(key.value, value.value)
        position = value.end
      }
      return { end: position, value: map }
    }
    case 7: {
      const simple = { 20: false, 21: true, 22: null } as Record<number, boolean | null>
      if (info in simple) {
        return { end: position, value: simple[info] }
      }
      throw invalid()
    }
    default:
      // Tags (6) and indefinite lengths aren't used by WebAuthn
      throw invalid()
  }
}
