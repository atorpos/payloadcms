import type { Field } from 'payload'

import { internalField } from '../twoFactor/fields'

/** Fields the passkey endpoints (./endpoints.ts) keep on each user, never readable through the API */
export const passkeyFields: Field[] = [
  // The user's passkeys, each { id, name, publicKey, algorithm, signCount, transports, backedUp,
  // createdAt, lastUsedAt }; the public keys aren't secret, but nothing outside the endpoints needs them
  internalField({ name: 'passkeys', type: 'json' }),
  // The challenges recently used to sign in, until they expire (see ./challenge.ts)
  internalField({ name: 'passkeyUsedChallenges', type: 'json' }),
]
