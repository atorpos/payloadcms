import type { AdminViewServerProps, Where } from 'payload'

import { formatAdminURL } from 'payload/shared'
import React from 'react'

import type { EdmDelivery } from '../../payload-types'

import { emailReviews, labelOf, permissions } from '../../edm/options'
import { NhlPage } from '../NhlData/NhlPage'
import './index.css'

const PAGE_SIZE = 50

const LISTS = [
  { label: 'Can receive EDMs', statuses: ['ready'], value: 'ready' },
  { label: 'Has an email, not chosen', statuses: ['notChosen'], value: 'others' },
  { label: 'Not to be emailed', statuses: ['doNotContact', 'doNotEmail'], value: 'blocked' },
] as const

/** `where[and][0][field][operator]=value`, as the admin panel's lists read their filters from the address */
const whereQuery = (value: unknown, key = 'where'): string[] =>
  value && typeof value === 'object'
    ? Object.entries(value).flatMap(([name, inner]) => whereQuery(inner, `${key}[${name}]`))
    : [`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`]

const dayOf = (value: null | string | undefined) =>
  value
    ? new Date(value).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : '—'

/**
 * `/admin/edm-contacts?list=&q=&country=&permission=&check=&page=`: the clients an EDM can go to, those that could be
 * added, and those that never get one. Changing them is done on the client, or for many at once in the Clients list.
 */
export async function EdmContactsView(props: AdminViewServerProps) {
  const { req } = props.initPageResult
  const { payload } = req
  const adminRoute = payload.config.routes.admin
  const url = (path: string) => formatAdminURL({ adminRoute, path: path as `/${string}` })
  const filter = (name: string) => {
    const value = props.searchParams?.[name]
    return (Array.isArray(value) ? value[0] : value)?.trim() ?? ''
  }

  const list = LISTS.find(({ value }) => value === filter('list')) ?? LISTS[0]
  const q = filter('q').slice(0, 100)
  const country = filter('country').slice(0, 100)
  const permission = permissions.some(({ value }) => value === filter('permission'))
    ? filter('permission')
    : ''
  const check = emailReviews.some(({ value }) => value === filter('check')) ? filter('check') : ''
  const asked = Math.max(1, Number.parseInt(filter('page'), 10) || 1)

  const inList: Where = { 'edm.status': { in: [...list.statuses] } }
  const and: Where[] = [inList]
  if (q) {
    and.push({
      or: [{ company: { like: q } }, { contactName: { like: q } }, { email: { like: q } }],
    })
  }
  if (country) and.push({ 'address.country': { equals: country } })
  if (permission) and.push({ 'edm.permission': { equals: permission } })
  if (check) and.push({ 'edm.check.review': { equals: check } })
  const where: Where = { and }

  // NhlPage sends visitors who aren't logged in to the login page: they get no data before that
  const access = { overrideAccess: false, req, user: req.user } as const
  const [contacts, everyone, counts] = req.user
    ? await Promise.all([
        payload.find({
          ...access,
          collection: 'clients',
          depth: 0,
          limit: PAGE_SIZE,
          page: asked,
          select: {
            address: { country: true },
            company: true,
            contactName: true,
            edm: { check: { review: true }, permission: true },
            email: true,
          },
          sort: 'company',
          where,
        }),
        payload.find({
          ...access,
          collection: 'clients',
          depth: 0,
          pagination: false,
          select: { address: { country: true } },
          where: inList,
        }),
        Promise.all(
          LISTS.map(({ statuses }) =>
            payload.count({
              ...access,
              collection: 'clients',
              where: { 'edm.status': { in: [...statuses] } },
            }),
          ),
        ),
      ])
    : [null, null, []]

  const countries = new Map<string, number>()
  for (const { address } of everyone?.docs ?? []) {
    if (address?.country) countries.set(address.country, (countries.get(address.country) ?? 0) + 1)
  }

  const lastSent = new Map<string, EdmDelivery>()
  if (contacts?.docs.length) {
    const { docs } = await payload.find({
      ...access,
      collection: 'edm-deliveries',
      depth: 1,
      pagination: false,
      sort: 'sentAt',
      where: {
        and: [
          { client: { in: contacts.docs.map(({ id }) => id) } },
          { status: { equals: 'sent' } },
        ],
      },
    })
    for (const delivery of docs) {
      const id = typeof delivery.client === 'object' ? delivery.client?.id : delivery.client
      if (id) lastSent.set(id, delivery)
    }
  }

  const filters = { check, country, permission, q }
  const hasFilter = Object.values(filters).some(Boolean)
  /** This screen with other filters or another page */
  const here = (params: Record<string, string>) => {
    const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value))
    return `${url('/edm-contacts')}${query.size ? `?${query}` : ''}`
  }
  const inClients = `${url('/collections/clients')}?${whereQuery(where).join('&')}`
  const total = contacts?.totalDocs ?? 0
  const page = contacts?.page ?? 1

  return (
    <NhlPage
      description="The clients your marketing emails can go to. Tick or untick “Can receive EDMs” on a client, or on many at once in the Clients list."
      props={props}
      section="Marketing"
      title="EDM Contacts"
    >
      <nav aria-label="Lists" className="edm-lists">
        {LISTS.map(({ label, value }, i) => (
          <a
            aria-current={value === list.value ? 'page' : undefined}
            href={here({ list: value })}
            key={value}
          >
            {label} ({counts[i]?.totalDocs ?? 0})
          </a>
        ))}
      </nav>
      <form action={url('/edm-contacts')} className="nhl-data__filters" method="get" role="search">
        <input name="list" type="hidden" value={list.value} />
        <div className="nhl-data__field nhl-data__field--wide">
          <label htmlFor="edm-q">Company, contact or email</label>
          <input defaultValue={q} id="edm-q" name="q" type="search" />
        </div>
        <div className="nhl-data__field">
          <label htmlFor="edm-country">Country</label>
          <select defaultValue={country} id="edm-country" name="country">
            <option value="">All countries</option>
            {[...countries]
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([name, count]) => (
                <option key={name} value={name}>
                  {name} ({count})
                </option>
              ))}
          </select>
        </div>
        <div className="nhl-data__field">
          <label htmlFor="edm-permission">Permission</label>
          <select defaultValue={permission} id="edm-permission" name="permission">
            <option value="">All</option>
            {permissions.map(({ label, value }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="nhl-data__field">
          <label htmlFor="edm-check">Email check</label>
          <select defaultValue={check} id="edm-check" name="check">
            <option value="">All</option>
            {emailReviews.map(({ label, value }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="nhl-data__filter-actions">
          <button className="nhl-data__button" type="submit">
            Search
          </button>
          {hasFilter && <a href={here({ list: list.value })}>Clear</a>}
        </div>
      </form>

      <p className="nhl-data__count">
        {total === 1 ? '1 contact' : `${total} contacts`}
        {(contacts?.totalPages ?? 0) > 1 && ` · page ${page} of ${contacts?.totalPages}`} ·{' '}
        <a href={inClients}>Open in Clients to change several</a>
      </p>
      <div className="nhl-data__table-wrap">
        <table className="nhl-data__table">
          <thead>
            <tr>
              <th>Company</th>
              <th>Contact</th>
              <th>Email</th>
              <th>Country</th>
              <th>Permission</th>
              <th>Email check</th>
              <th>Last EDM</th>
            </tr>
          </thead>
          <tbody>
            {contacts?.docs.map((client) => {
              const last = lastSent.get(client.id)

              return (
                <tr key={client.id}>
                  <td>
                    <a href={url(`/collections/clients/${client.id}`)}>{client.company}</a>
                  </td>
                  <td>{client.contactName || '—'}</td>
                  <td>{client.email || '—'}</td>
                  <td>{client.address?.country || '—'}</td>
                  <td>{labelOf(permissions, client.edm?.permission) || '—'}</td>
                  <td>{labelOf(emailReviews, client.edm?.check?.review) || '—'}</td>
                  <td>
                    {last && typeof last.edm === 'object'
                      ? `${last.edm.title}, ${dayOf(last.sentAt)}`
                      : '—'}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {total === 0 && (
        <p className="nhl-data__empty">
          {hasFilter
            ? 'No contacts match.'
            : list.value === 'ready'
              ? 'Nobody yet: tick “Can receive EDMs” on a client with an email.'
              : 'Nobody.'}
        </p>
      )}
      {(contacts?.totalPages ?? 0) > 1 && (
        <nav aria-label="Pages" className="nhl-data__pages">
          {page > 1 ? (
            <a href={here({ ...filters, list: list.value, page: String(page - 1) })}>← Previous</a>
          ) : (
            <span />
          )}
          {contacts?.hasNextPage && (
            <a href={here({ ...filters, list: list.value, page: String(page + 1) })}>Next →</a>
          )}
        </nav>
      )}
    </NhlPage>
  )
}
