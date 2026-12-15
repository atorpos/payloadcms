import type { ServerProps } from 'payload'

import { getSafeRedirect } from 'payload/shared'
import React from 'react'

import { relyingPartyFromURL } from '../../passkeys/webauthn'
import { PasskeyLoginButton } from '../PasskeyLoginButton'

/**
 * After the login form: "Sign in with a passkey" (src/passkeys). Nothing when passkeys can't work on
 * this server (SERVER_URL isn't its HTTPS address).
 */
export function PasskeyLogin({ payload, searchParams }: ServerProps) {
  if (!relyingPartyFromURL({ serverURL: process.env.SERVER_URL })) {
    return null
  }

  const { admin: adminRoute, api: apiRoute } = payload.config.routes

  return (
    <PasskeyLoginButton
      apiRoute={apiRoute}
      redirectTo={getSafeRedirect({
        fallbackTo: adminRoute,
        redirectTo: searchParams?.redirect ?? '',
      })}
    />
  )
}
