import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { afterEach, test } from 'node:test'

import {
  challengeCookieHeader,
  createChallenge,
  readChallenge,
  unexpiredRecords,
  usedChallengeRecord,
} from '../src/passkeys/challenge.ts'
import {
  decodeCbor,
  PasskeyError,
  readUserHandle,
  relyingPartyFromURL,
  verifyAuthentication,
  verifyRegistration,
} from '../src/passkeys/webauthn.ts'

const originalEnv = { ...process.env }
afterEach(() => {
  process.env = { ...originalEnv }
})

const relyingParty = relyingPartyFromURL({ serverURL: 'https://cms.example.test' })!
const challenge = crypto.randomBytes(32).toString('base64url')

// MARK: A simulated authenticator (synthetic keys, nothing real)

const encodeCbor = (value: unknown): Buffer => {
  const head = (majorType: number, length: number) => {
    if (length < 24) {
      return Buffer.from([(majorType << 5) | length])
    }
    if (length < 256) {
      return Buffer.from([(majorType << 5) | 24, length])
    }
    const bytes = Buffer.alloc(3)
    bytes[0] = (majorType << 5) | 25
    bytes.writeUInt16BE(length, 1)
    return bytes
  }

  if (typeof value === 'number') {
    return value >= 0 ? head(0, value) : head(1, -1 - value)
  }
  if (Buffer.isBuffer(value)) {
    return Buffer.concat([head(2, value.length), value])
  }
  if (typeof value === 'string') {
    const text = Buffer.from(value)
    return Buffer.concat([head(3, text.length), text])
  }
  if (value instanceof Map) {
    return Buffer.concat([
      head(5, value.size),
      ...[...value].flatMap(([key, item]) => [encodeCbor(key), encodeCbor(item)]),
    ])
  }
  throw new Error('not supported here')
}

type KeyKind = 'ed25519' | 'es256' | 'rs256'

const makeAuthenticator = ({ kind }: { kind: KeyKind }) => {
  const { privateKey, publicKey } =
    kind === 'es256'
      ? crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' })
      : kind === 'ed25519'
        ? crypto.generateKeyPairSync('ed25519')
        : crypto.generateKeyPairSync('rsa', { modulusLength: 2048 })
  const jwk = publicKey.export({ format: 'jwk' })
  const b = (value?: string) => Buffer.from(value!, 'base64url')
  const cose =
    kind === 'es256'
      ? new Map<number, unknown>([
          [1, 2],
          [3, -7],
          [-1, 1],
          [-2, b(jwk.x)],
          [-3, b(jwk.y)],
        ])
      : kind === 'ed25519'
        ? new Map<number, unknown>([
            [1, 1],
            [3, -8],
            [-1, 6],
            [-2, b(jwk.x)],
          ])
        : new Map<number, unknown>([
            [1, 3],
            [3, -257],
            [-1, b(jwk.n)],
            [-2, b(jwk.e)],
          ])

  return {
    credentialID: crypto.randomBytes(16),
    publicCose: cose,
    sign: (data: Buffer) =>
      kind === 'ed25519'
        ? crypto.sign(null, data, privateKey)
        : crypto.sign('sha256', data, privateKey),
  }
}

const authenticatorData = ({
  credential,
  flags = 0x05,
  rpID = relyingParty.id,
  signCount = 0,
}: {
  credential?: { cose: Map<number, unknown>; id: Buffer }
  flags?: number
  rpID?: string
  signCount?: number
}) => {
  const counter = Buffer.alloc(4)
  counter.writeUInt32BE(signCount)
  const parts = [
    crypto.createHash('sha256').update(rpID).digest(),
    Buffer.from([credential ? flags | 0x40 : flags]),
    counter,
  ]
  if (credential) {
    const length = Buffer.alloc(2)
    length.writeUInt16BE(credential.id.length)
    parts.push(Buffer.alloc(16), length, credential.id, encodeCbor(credential.cose))
  }
  return Buffer.concat(parts)
}

const clientData = ({
  origin = relyingParty.origin,
  type,
  usedChallenge = challenge,
}: {
  origin?: string
  type: string
  usedChallenge?: string
}) => Buffer.from(JSON.stringify({ challenge: usedChallenge, crossOrigin: false, origin, type }))

const register = ({
  authenticator,
  data = authenticatorData({
    credential: { cose: authenticator.publicCose, id: authenticator.credentialID },
  }),
  json = clientData({ type: 'webauthn.create' }),
}: {
  authenticator: ReturnType<typeof makeAuthenticator>
  data?: Buffer
  json?: Buffer
}) =>
  verifyRegistration({
    credential: {
      id: authenticator.credentialID.toString('base64url'),
      rawId: authenticator.credentialID.toString('base64url'),
      response: {
        attestationObject: encodeCbor(
          new Map<string, unknown>([
            ['fmt', 'none'],
            ['attStmt', new Map()],
            ['authData', data],
          ]),
        ).toString('base64url'),
        clientDataJSON: json.toString('base64url'),
        transports: ['internal', 'hybrid', 'not-a-transport'],
      },
      type: 'public-key',
    },
    expectedChallenge: challenge,
    relyingParty,
  })

const signIn = ({
  authenticator,
  data = authenticatorData({}),
  json = clientData({ type: 'webauthn.get' }),
  stored,
}: {
  authenticator: ReturnType<typeof makeAuthenticator>
  data?: Buffer
  json?: Buffer
  stored: { algorithm: number; publicKey: string; signCount: number }
}) =>
  verifyAuthentication({
    credential: {
      id: authenticator.credentialID.toString('base64url'),
      rawId: authenticator.credentialID.toString('base64url'),
      response: {
        authenticatorData: data.toString('base64url'),
        clientDataJSON: json.toString('base64url'),
        signature: authenticator
          .sign(Buffer.concat([data, crypto.createHash('sha256').update(json).digest()]))
          .toString('base64url'),
        userHandle: Buffer.from('64b7f0c2a1d3e4f5a6b7c8d9').toString('base64url'),
      },
      type: 'public-key',
    },
    expectedChallenge: challenge,
    relyingParty,
    stored,
  })

// MARK: Registration and sign-in

for (const kind of ['es256', 'ed25519', 'rs256'] as const) {
  test(`registers a ${kind} passkey and signs in with it`, () => {
    const authenticator = makeAuthenticator({ kind })
    const registered = register({ authenticator })

    assert.equal(registered.credentialID, authenticator.credentialID.toString('base64url'))
    assert.equal(registered.algorithm, { ed25519: -8, es256: -7, rs256: -257 }[kind])
    assert.deepEqual(registered.transports, ['internal', 'hybrid'])

    const result = signIn({ authenticator, stored: { ...registered, signCount: 0 } })

    assert.deepEqual(result, { backedUp: false, signCount: 0 })
  })
}

test('refuses a sign-in signed by another key', () => {
  const registered = register({ authenticator: makeAuthenticator({ kind: 'es256' }) })

  assert.throws(
    () => signIn({ authenticator: makeAuthenticator({ kind: 'es256' }), stored: registered }),
    /signature is not valid/,
  )
})

test('refuses a response for another challenge, operation, origin or site', () => {
  const authenticator = makeAuthenticator({ kind: 'es256' })
  const registered = register({ authenticator })

  assert.throws(
    () =>
      signIn({
        authenticator,
        json: clientData({ type: 'webauthn.get', usedChallenge: 'x' }),
        stored: registered,
      }),
    /expired/,
  )
  assert.throws(
    () =>
      signIn({ authenticator, json: clientData({ type: 'webauthn.create' }), stored: registered }),
    /another operation/,
  )
  assert.throws(
    () =>
      signIn({
        authenticator,
        json: clientData({ origin: 'https://cms.example.test.evil.test', type: 'webauthn.get' }),
        stored: registered,
      }),
    /another site/,
  )
  assert.throws(
    () =>
      signIn({ authenticator, data: authenticatorData({ rpID: 'evil.test' }), stored: registered }),
    /another site/,
  )
})

test('needs the device to check it is the person (user verification)', () => {
  const authenticator = makeAuthenticator({ kind: 'es256' })
  const registered = register({ authenticator })

  assert.throws(
    () => signIn({ authenticator, data: authenticatorData({ flags: 0x01 }), stored: registered }),
    /check it is you/,
  )
  assert.throws(
    () =>
      register({
        authenticator,
        data: authenticatorData({
          credential: { cose: authenticator.publicCose, id: authenticator.credentialID },
          flags: 0x01,
        }),
      }),
    /check it is you/,
  )
})

test('refuses a signature counter that does not go up, and keeps the new one', () => {
  const authenticator = makeAuthenticator({ kind: 'es256' })
  const registered = register({ authenticator })

  assert.deepEqual(
    signIn({
      authenticator,
      data: authenticatorData({ signCount: 8 }),
      stored: { ...registered, signCount: 7 },
    }),
    { backedUp: false, signCount: 8 },
  )
  assert.throws(
    () =>
      signIn({
        authenticator,
        data: authenticatorData({ signCount: 7 }),
        stored: { ...registered, signCount: 7 },
      }),
    /out of order/,
  )
  assert.throws(
    () =>
      signIn({
        authenticator,
        data: authenticatorData({ signCount: 0 }),
        stored: { ...registered, signCount: 3 },
      }),
    /out of order/,
  )
})

test('refuses a registration whose credential ID differs from the one in its data', () => {
  const authenticator = makeAuthenticator({ kind: 'es256' })

  assert.throws(
    () =>
      register({
        authenticator,
        data: authenticatorData({
          credential: { cose: authenticator.publicCose, id: crypto.randomBytes(16) },
        }),
      }),
    /inconsistent/,
  )
})

test('refuses keys it does not support', () => {
  const authenticator = makeAuthenticator({ kind: 'es256' })
  const p384 = new Map(authenticator.publicCose)
  p384.set(-1, 2)

  assert.throws(
    () =>
      register({
        authenticator,
        data: authenticatorData({ credential: { cose: p384, id: authenticator.credentialID } }),
      }),
    /not supported/,
  )

  const smallRSA = crypto
    .generateKeyPairSync('rsa', { modulusLength: 1024 })
    .publicKey.export({ format: 'jwk' })
  const rsaCose = new Map<number, unknown>([
    [1, 3],
    [3, -257],
    [-1, Buffer.from(smallRSA.n!, 'base64url')],
    [-2, Buffer.from(smallRSA.e!, 'base64url')],
  ])

  assert.throws(
    () =>
      register({
        authenticator,
        data: authenticatorData({ credential: { cose: rsaCose, id: authenticator.credentialID } }),
      }),
    /not supported/,
  )
})

test('reads the user handle and refuses an oversized one', () => {
  assert.equal(
    readUserHandle({ value: Buffer.from('64b7f0c2a1d3e4f5a6b7c8d9').toString('base64url') }),
    '64b7f0c2a1d3e4f5a6b7c8d9',
  )
  assert.equal(readUserHandle({ value: null }), null)
  assert.throws(() => readUserHandle({ value: 'A'.repeat(200) }), PasskeyError)
  assert.throws(() => readUserHandle({ value: 'not base64url!' }), PasskeyError)
})

// MARK: CBOR

test('decodes the CBOR that WebAuthn uses and refuses the rest', () => {
  const decoded = decodeCbor({
    bytes: encodeCbor(
      new Map<unknown, unknown>([
        ['a', 1],
        [-7, Buffer.from([1, 2])],
        [500, 'text'],
      ]),
    ),
  }) as Map<unknown, unknown>

  assert.equal(decoded.get('a'), 1)
  assert.deepEqual(decoded.get(-7), Buffer.from([1, 2]))
  assert.equal(decoded.get(500), 'text')

  // Trailing bytes, a truncated string, a float, an indefinite-length map, a duplicate key
  for (const bytes of [
    Buffer.from([0x01, 0x02]),
    Buffer.from([0x45, 0x01]),
    Buffer.from([0xf9, 0x3c, 0x00]),
    Buffer.from([0xbf, 0xff]),
    Buffer.from([0xa2, 0x01, 0x01, 0x01, 0x02]),
  ]) {
    assert.throws(() => decodeCbor({ bytes }), PasskeyError)
  }

  // Nested too deep
  assert.throws(
    () => decodeCbor({ bytes: Buffer.from([...Array(20).fill(0x81), 0x01]) }),
    PasskeyError,
  )
})

// MARK: Relying party and challenges

test('takes the relying party from SERVER_URL, only over HTTPS (or on localhost)', () => {
  assert.deepEqual(relyingPartyFromURL({ serverURL: 'https://cms.example.test/' }), {
    id: 'cms.example.test',
    name: 'cms.example.test',
    origin: 'https://cms.example.test',
  })
  assert.equal(
    relyingPartyFromURL({ serverURL: 'http://localhost:3000' })?.origin,
    'http://localhost:3000',
  )
  assert.equal(relyingPartyFromURL({ serverURL: 'http://cms.example.test' }), null)
  assert.equal(relyingPartyFromURL({ serverURL: undefined }), null)
})

test('reads back its own challenge cookie, for its purpose and user only', () => {
  process.env.PAYLOAD_SECRET = 'test-secret'
  const made = createChallenge({ purpose: 'register', userID: 'user-1' })

  assert.equal(
    readChallenge({ purpose: 'register', userID: 'user-1', value: made.cookieValue })?.challenge,
    made.challenge,
  )
  assert.equal(
    readChallenge({ purpose: 'register', userID: 'user-2', value: made.cookieValue }),
    null,
  )
  assert.equal(readChallenge({ purpose: 'login', value: made.cookieValue }), null)
  assert.equal(
    readChallenge({ purpose: 'register', userID: 'user-1', value: `${made.cookieValue}x` }),
    null,
  )

  const [value, expires, signature] = made.cookieValue.split('.')
  assert.equal(
    readChallenge({
      purpose: 'register',
      userID: 'user-1',
      value: `${value}.${Number(expires) + 600}.${signature}`,
    }),
    null,
  )

  process.env.PAYLOAD_SECRET = 'another-secret'
  assert.equal(
    readChallenge({ purpose: 'register', userID: 'user-1', value: made.cookieValue }),
    null,
  )
})

test('refuses an expired challenge cookie', (context) => {
  process.env.PAYLOAD_SECRET = 'test-secret'
  const made = createChallenge({ purpose: 'login' })
  context.mock.timers.enable({ apis: ['Date'], now: (made.expires + 1) * 1000 })

  assert.equal(readChallenge({ purpose: 'login', value: made.cookieValue }), null)
})

test('keeps used challenges only until they expire', (context) => {
  const now = 1_800_000_000
  context.mock.timers.enable({ apis: ['Date'], now: now * 1000 })
  const old = usedChallengeRecord({ challenge: 'a', expires: now - 1 })
  const current = usedChallengeRecord({ challenge: 'b', expires: now + 60 })

  assert.deepEqual(unexpiredRecords({ records: [old, current, 42] }), [current])
  assert.deepEqual(unexpiredRecords({ records: null }), [])
  assert.notEqual(
    usedChallengeRecord({ challenge: 'a', expires: now }),
    usedChallengeRecord({ challenge: 'b', expires: now }),
  )
})

test('sets the challenge cookie HttpOnly and strict, Secure over HTTPS', () => {
  process.env.SERVER_URL = 'https://cms.example.test'

  assert.equal(
    challengeCookieHeader({ maxAge: 300, purpose: 'login', value: 'v' }),
    'payload-passkey-login=v; Path=/; Max-Age=300; HttpOnly; SameSite=Strict; Secure',
  )
})
