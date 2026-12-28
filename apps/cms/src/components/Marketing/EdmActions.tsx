'use client'

import {
  Button,
  toast,
  useAuth,
  useConfig,
  useDocumentInfo,
  useFormFields,
  useFormModified,
  useRouter,
} from '@payloadcms/ui'
import React, { useCallback, useEffect, useState } from 'react'

import './index.css'

const baseClass = 'edm-actions'

type Audience = {
  countries: { count: number; name: string }[]
  inAudience: number
  missing: null | string
  problem: null | string
  recipients: number
  withoutPermission: number
}

const contacts = (count: number) => (count === 1 ? '1 contact' : `${count} contacts`)

/**
 * Preview, test, and stop or continue, in the sidebar of an EDM (src/edm/adminEndpoints.ts), with how many contacts it
 * would go to. All of it is about the EDM as it was last saved.
 */
export function EdmActions() {
  const { id, lastUpdateTime } = useDocumentInfo()
  const {
    config: {
      routes: { api },
      serverURL,
    },
  } = useConfig()
  const { user } = useAuth()
  const router = useRouter()
  const isModified = useFormModified()
  const status = useFormFields(([fields]) => fields.status?.value)
  const [audience, setAudience] = useState<Audience | null>(null)
  const [problem, setProblem] = useState('')
  const [to, setTo] = useState(user?.email ?? '')
  const [working, setWorking] = useState<null | string>(null)
  const base = `${serverURL}${api}/edms/${id}`

  const call = useCallback(
    async (path: string, body?: unknown) => {
      const res = await fetch(`${base}/${path}`, {
        body: body ? JSON.stringify(body) : undefined,
        credentials: 'include',
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        method: path === 'audience' ? 'GET' : 'POST',
      })
      const data = (await res.json().catch(() => ({}))) as { errors?: { message: string }[] }

      if (!res.ok) throw new Error(data.errors?.[0]?.message || `The CMS answered ${res.status}.`)
      return data
    },
    [base],
  )

  useEffect(() => {
    let isCurrent = true

    if (id) {
      call('audience')
        .then((data) => {
          if (isCurrent) {
            setAudience(data as unknown as Audience)
            setProblem('')
          }
        })
        .catch((error: Error) => {
          if (isCurrent) setProblem(error.message)
        })
    }
    return () => {
      isCurrent = false
    }
  }, [call, id, lastUpdateTime])

  if (!id) {
    return <p className={`${baseClass}__hint`}>Save it to preview it and send yourself a test.</p>
  }

  const run = async (path: string, done: string, body?: unknown) => {
    setWorking(path)

    try {
      await call(path, body)
      toast.success(done)
      if (path !== 'test') router.refresh()
    } catch (error) {
      toast.error((error as Error).message)
    } finally {
      setWorking(null)
    }
  }

  const isOpen = status === 'draft' || status === 'failed' || status === 'queued'

  return (
    <div className={baseClass}>
      {isModified && (
        <p className={`${baseClass}__hint`}>
          Save your changes first: this is about the saved EDM.
        </p>
      )}
      <Button buttonStyle="secondary" el="anchor" margin={false} newTab url={`${base}/preview`}>
        Preview
      </Button>
      {/* Not a form: the EDM's own form is around it */}
      <div className={`${baseClass}__test`}>
        <label htmlFor="edm-test-to">Send a test to</label>
        <input
          id="edm-test-to"
          onChange={(event) => setTo(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              // It would save the EDM
              event.preventDefault()
              void run('test', `Sent to ${to}.`, { to })
            }
          }}
          type="email"
          value={to}
        />
        <Button
          buttonStyle="secondary"
          disabled={Boolean(working) || !to}
          margin={false}
          onClick={() => void run('test', `Sent to ${to}.`, { to })}
        >
          {working === 'test' ? 'Sending…' : 'Send test'}
        </Button>
      </div>
      {status === 'sending' && (
        <Button
          buttonStyle="destructive"
          disabled={Boolean(working)}
          margin={false}
          onClick={() => void run('stop', 'Stopped. Those who haven’t got it yet won’t.')}
        >
          Stop sending
        </Button>
      )}
      {status === 'paused' && (
        <Button
          disabled={Boolean(working)}
          margin={false}
          onClick={() => void run('continue', 'It goes on within a minute.')}
        >
          Continue sending
        </Button>
      )}
      {isOpen && audience && (
        <div className={`${baseClass}__audience`} role="status">
          <p>
            <strong>Goes to {contacts(audience.recipients)}</strong>
            {audience.inAudience > audience.recipients &&
              `; ${audience.inAudience - audience.recipients} more have no permission on record`}
            .
          </p>
          {audience.withoutPermission > 0 && (
            <p>{contacts(audience.withoutPermission)} of these without permission on record.</p>
          )}
          {audience.countries.length > 0 && (
            <p className={`${baseClass}__hint`}>
              {audience.countries.map(({ count, name }) => `${name} ${count}`).join(' · ')}
            </p>
          )}
          {audience.missing && <p className={`${baseClass}__problem`}>{audience.missing}</p>}
          {audience.problem && <p className={`${baseClass}__problem`}>{audience.problem}</p>}
        </div>
      )}
      {problem && (
        <p className={`${baseClass}__problem`} role="alert">
          {problem}
        </p>
      )}
    </div>
  )
}
