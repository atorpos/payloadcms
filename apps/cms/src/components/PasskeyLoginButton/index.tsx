'use client'

import { Button } from '@payloadcms/ui'
import React, { useEffect, useState } from 'react'

import type { RequestOptionsJSON } from '../../passkeys/browser'

import {
  canUsePasskeys,
  getPasskey,
  passkeyErrorMessage,
  requestJSON,
} from '../../passkeys/browser'
import './index.css'

type Props = {
  apiRoute: string
  /** Where to go once signed in: the login page's own (already checked) redirect */
  redirectTo: string
}

const baseClass = 'passkey-login'

/** Signs in with any passkey saved for this site; the session it starts is two-factor verified */
export function PasskeyLoginButton({ apiRoute, redirectTo }: Props) {
  const [isSupported, setIsSupported] = useState(false)
  const [isWaiting, setIsWaiting] = useState(false)
  const [error, setError] = useState('')

  // Known only in the browser; rendering nothing until then keeps the server render the same
  useEffect(() => setIsSupported(canUsePasskeys()), [])

  if (!isSupported) {
    return null
  }

  const signIn = async () => {
    // Not disabled while waiting, so keyboard focus stays on the button
    if (isWaiting) {
      return
    }

    setError('')
    setIsWaiting(true)

    try {
      const options = await requestJSON<RequestOptionsJSON>({
        url: `${apiRoute}/users/passkeys/login/options`,
      })
      const credential = await getPasskey({ options })
      await requestJSON({ body: { credential }, url: `${apiRoute}/users/passkeys/login/verify` })
      window.location.assign(redirectTo)
    } catch (err) {
      setError(passkeyErrorMessage({ err }))
      setIsWaiting(false)
    }
  }

  return (
    <div className={baseClass}>
      <p className={`${baseClass}__or`}>or</p>
      <Button buttonStyle="secondary" onClick={signIn} type="button">
        Sign in with a passkey
      </Button>
      <p aria-live="polite" className={`${baseClass}__status`}>
        {isWaiting ? 'Waiting for your passkey…' : ''}
      </p>
      {error && (
        <p className={`${baseClass}__error`} role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
