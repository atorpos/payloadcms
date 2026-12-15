/**
 * The browser side of passkeys: turns the server's JSON options (base64url) into what
 * navigator.credentials expects, and the passkey it returns back into JSON for the server
 * (src/passkeys/endpoints.ts). Browser code only: no Node imports.
 */

export type CreationOptionsJSON = {
  attestation: AttestationConveyancePreference
  authenticatorSelection: AuthenticatorSelectionCriteria
  challenge: string
  excludeCredentials: { id: string; transports?: string[]; type: 'public-key' }[]
  pubKeyCredParams: PublicKeyCredentialParameters[]
  rp: PublicKeyCredentialRpEntity
  timeout: number
  user: { displayName: string; id: string; name: string }
}

export type RequestOptionsJSON = {
  challenge: string
  rpId: string
  timeout: number
  userVerification: UserVerificationRequirement
}

export const canUsePasskeys = (): boolean =>
  typeof window !== 'undefined' &&
  window.isSecureContext &&
  typeof window.PublicKeyCredential === 'function' &&
  Boolean(navigator.credentials)

export const createPasskey = async ({ options }: { options: CreationOptionsJSON }) => {
  const credential = (await navigator.credentials.create({
    publicKey: {
      ...options,
      challenge: fromBase64url({ value: options.challenge }),
      excludeCredentials: options.excludeCredentials.map(({ id, transports }) => ({
        id: fromBase64url({ value: id }),
        transports: transports as AuthenticatorTransport[] | undefined,
        type: 'public-key' as const,
      })),
      user: { ...options.user, id: fromBase64url({ value: options.user.id }) },
    },
  })) as null | PublicKeyCredential

  if (!credential) {
    throw new Error('No passkey was created. Try again.')
  }

  const response = credential.response as AuthenticatorAttestationResponse

  return {
    id: credential.id,
    rawId: toBase64url({ buffer: credential.rawId }),
    response: {
      attestationObject: toBase64url({ buffer: response.attestationObject }),
      clientDataJSON: toBase64url({ buffer: response.clientDataJSON }),
      transports: typeof response.getTransports === 'function' ? response.getTransports() : [],
    },
    type: credential.type,
  }
}

/** Asks for any passkey saved for this site: the person picks one, so no email is needed first */
export const getPasskey = async ({ options }: { options: RequestOptionsJSON }) => {
  const credential = (await navigator.credentials.get({
    publicKey: {
      allowCredentials: [],
      challenge: fromBase64url({ value: options.challenge }),
      rpId: options.rpId,
      timeout: options.timeout,
      userVerification: options.userVerification,
    },
  })) as null | PublicKeyCredential

  if (!credential) {
    throw new Error('No passkey was chosen. Try again.')
  }

  const response = credential.response as AuthenticatorAssertionResponse

  return {
    id: credential.id,
    rawId: toBase64url({ buffer: credential.rawId }),
    response: {
      authenticatorData: toBase64url({ buffer: response.authenticatorData }),
      clientDataJSON: toBase64url({ buffer: response.clientDataJSON }),
      signature: toBase64url({ buffer: response.signature }),
      userHandle: response.userHandle ? toBase64url({ buffer: response.userHandle }) : null,
    },
    type: credential.type,
  }
}

/** What to tell the person when the browser or the server refused */
export const passkeyErrorMessage = ({ err }: { err: unknown }): string => {
  if (err instanceof DOMException) {
    switch (err.name) {
      case 'AbortError':
      case 'NotAllowedError':
        return 'The passkey request was cancelled or timed out. Try again.'
      case 'InvalidStateError':
        return 'This device already has a passkey for your account.'
      case 'NotSupportedError':
        return 'This device has no kind of passkey this site can use.'
      case 'SecurityError':
        return 'Passkeys don’t work at this address.'
    }
  }

  return err instanceof Error && err.message ? err.message : 'Something went wrong. Try again.'
}

/** A request to the CMS's own API with the session cookies; throws the API's error message */
export const requestJSON = async <T = Record<string, unknown>>({
  body,
  method = 'POST',
  url,
}: {
  body?: object
  method?: 'DELETE' | 'GET' | 'POST'
  url: string
}): Promise<T> => {
  const res = await fetch(url, {
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'include',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    method,
  })
  const data = await res.json().catch(() => ({}))

  if (!res.ok) {
    throw new Error(data?.errors?.[0]?.message || 'Something went wrong. Try again.')
  }

  return data as T
}

const fromBase64url = ({ value }: { value: string }): ArrayBuffer => {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/')
  const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='))
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes.buffer
}

const toBase64url = ({ buffer }: { buffer: ArrayBuffer }): string => {
  let binary = ''
  for (const byte of new Uint8Array(buffer)) {
    binary += String.fromCharCode(byte)
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
