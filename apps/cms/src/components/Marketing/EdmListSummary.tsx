import type { BeforeListTableServerProps } from 'payload'

import { formatAdminURL } from 'payload/shared'
import React from 'react'

import { missingSetting } from '../../edm/prepare'
import './index.css'

/** Above the list of EDMs: how many contacts can get one, and what's still to be set */
export async function EdmListSummary({ payload }: BeforeListTableServerProps) {
  const adminRoute = payload.config.routes.admin
  const ready = { 'edm.status': { equals: 'ready' } }
  const [contacts, agreed, settings] = await Promise.all([
    payload.count({ collection: 'clients', overrideAccess: true, where: ready }),
    payload.count({
      collection: 'clients',
      overrideAccess: true,
      where: { and: [ready, { 'edm.permission': { equals: 'agreed' } }] },
    }),
    payload.findGlobal({ slug: 'marketing-settings', depth: 0, overrideAccess: true }),
  ])
  const missing = missingSetting({ payload, settings })

  return (
    <div className="edm-summary">
      <p>
        <a href={formatAdminURL({ adminRoute, path: '/edm-contacts' })}>
          {contacts.totalDocs === 1 ? '1 contact' : `${contacts.totalDocs} contacts`}
        </a>{' '}
        can receive EDMs, {agreed.totalDocs} of them with their agreement on record.
      </p>
      {missing && (
        <p>
          <strong>Before the first one:</strong> {missing}{' '}
          <a href={formatAdminURL({ adminRoute, path: '/globals/marketing-settings' })}>Settings</a>
        </p>
      )}
    </div>
  )
}
