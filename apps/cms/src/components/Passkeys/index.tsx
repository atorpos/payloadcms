'use client'

import { Button } from '@payloadcms/ui'
import React, { useCallback, useEffect, useId, useRef, useState } from 'react'

import type { PasskeySummary } from '../../passkeys/endpoints'
import type { CreationOptionsJSON } from '../../passkeys/browser'

import {
  canUsePasskeys,
  createPasskey,
  passkeyErrorMessage,
  requestJSON,
} from '../../passkeys/browser'
import './index.css'

type Props = {
  apiRoute: string
}

type Listing = { isAvailable: boolean; passkeys: PasskeySummary[] }

const baseClass = 'passkeys'

const formatDate = (value: string) =>
  new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

/**
 * On /admin/2fa once verified: the user's passkeys (src/passkeys), to add one on this device or
 * remove one. A passkey signs in without the password or the authenticator code.
 */
export function Passkeys({ apiRoute }: Props) {
  const headingID = useId()
  const nameID = useId()
  const headingRef = useRef<HTMLHeadingElement>(null)

  const [listing, setListing] = useState<Listing | null>(null)
  const [isSupported, setIsSupported] = useState(true)
  const [name, setName] = useState('')
  const [isBusy, setIsBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')

  const url = `${apiRoute}/users/passkeys`

  const load = useCallback(async () => {
    try {
      setListing(await requestJSON<Listing>({ method: 'GET', url }))
    } catch (err) {
      setError(passkeyErrorMessage({ err }))
    }
  }, [url])

  useEffect(() => {
    setIsSupported(canUsePasskeys())
    void load()
  }, [load])

  const add = async (event: React.FormEvent) => {
    event.preventDefault()
    if (isBusy) {
      return
    }

    setError('')
    setStatus('Follow your browser’s steps to create the passkey…')
    setIsBusy(true)

    try {
      const options = await requestJSON<CreationOptionsJSON>({ url: `${url}/register/options` })
      const credential = await createPasskey({ options })
      const { passkey } = await requestJSON<{ passkey: PasskeySummary }>({
        body: { credential, name },
        url: `${url}/register/verify`,
      })
      setName('')
      setStatus(`Passkey “${passkey.name}” added.`)
      await load()
    } catch (err) {
      setStatus('')
      setError(passkeyErrorMessage({ err }))
    } finally {
      setIsBusy(false)
    }
  }

  const remove = async (passkey: PasskeySummary) => {
    if (
      isBusy ||
      !window.confirm(`Remove the passkey “${passkey.name}”? You won’t be able to sign in with it.`)
    ) {
      return
    }

    setError('')
    setStatus('')
    setIsBusy(true)

    try {
      await requestJSON({ method: 'DELETE', url: `${url}/${encodeURIComponent(passkey.id)}` })
      setStatus(`Passkey “${passkey.name}” removed.`)
      await load()
    } catch (err) {
      setError(passkeyErrorMessage({ err }))
    } finally {
      setIsBusy(false)
      // Its button is gone: keep the keyboard in this section
      headingRef.current?.focus()
    }
  }

  const passkeys = listing?.passkeys ?? []
  const canAdd = listing?.isAvailable && isSupported

  return (
    <section aria-labelledby={headingID} className={baseClass}>
      <h2 id={headingID} ref={headingRef} tabIndex={-1}>
        Passkeys
      </h2>
      <p>
        Sign in with Face ID, Touch ID, Windows Hello, your phone or a security key, without your
        password or a code from the app. Your device checks it is you before using the passkey.
      </p>

      {listing && passkeys.length === 0 && <p>You have no passkeys yet.</p>}
      {passkeys.length > 0 && (
        <ul className={`${baseClass}__list`}>
          {passkeys.map((passkey) => (
            <li className={`${baseClass}__item`} key={passkey.id}>
              <div>
                <strong>{passkey.name}</strong>
                <br />
                <span className={`${baseClass}__meta`}>
                  Added {formatDate(passkey.createdAt)} ·{' '}
                  {passkey.lastUsedAt
                    ? `last used ${formatDate(passkey.lastUsedAt)}`
                    : 'not used yet'}
                  {passkey.backedUp ? ' · synced to your other devices' : ''}
                </span>
              </div>
              <Button
                aria-label={`Remove passkey ${passkey.name}`}
                buttonStyle="secondary"
                onClick={() => void remove(passkey)}
                type="button"
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}

      {listing && !listing.isAvailable && (
        <p>Passkeys are off on this server: SERVER_URL must be the HTTPS address of this CMS.</p>
      )}
      {listing?.isAvailable && !isSupported && <p>This browser can’t use passkeys.</p>}

      {canAdd && (
        <form className={`${baseClass}__form`} onSubmit={add}>
          <label htmlFor={nameID}>Name for a new passkey (optional)</label>
          <input
            autoComplete="off"
            id={nameID}
            maxLength={60}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. MacBook, iPhone"
            value={name}
          />
          <Button buttonStyle="secondary" type="submit">
            Add a passkey
          </Button>
        </form>
      )}

      <p aria-live="polite" className={`${baseClass}__status`}>
        {status}
      </p>
      {error && (
        <p className={`${baseClass}__error`} role="alert">
          {error}
        </p>
      )}
    </section>
  )
}
