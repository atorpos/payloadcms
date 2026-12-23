'use client'

import { Link, NavGroup, useConfig, usePathname } from '@payloadcms/ui'
import { formatAdminURL } from 'payload/shared'
import React from 'react'

const links = [
  { label: 'EDM Contacts', path: '/edm-contacts' },
  { label: 'EDMs', path: '/collections/edms' },
  { label: 'Sent EDMs', path: '/collections/edm-deliveries' },
  { label: 'Do-Not-Email List', path: '/collections/do-not-email' },
  { label: 'Settings', path: '/globals/marketing-settings' },
] as const

/**
 * The sidebar's Marketing group: marketing emails to clients (src/edm). Its first screen isn't a collection, so the
 * whole group is made here and the collections stay out of Payload's own list (`group: false`). Same markup as the
 * sidebar's own links.
 */
export function MarketingNavLinks() {
  const {
    config: {
      routes: { admin: adminRoute },
    },
  } = useConfig()
  const pathname = usePathname()

  return (
    <NavGroup label="Marketing">
      {links.map(({ label, path }) => {
        const href = formatAdminURL({ adminRoute, path })
        const isActive = pathname === href || pathname.startsWith(`${href}/`)

        return (
          <div className="nav__link-wrapper" key={path}>
            <Link
              aria-current={isActive ? (pathname === href ? 'page' : 'location') : undefined}
              className={`nav__link${isActive ? ' nav__link--selected' : ''}`}
              href={href}
              id={`nav-marketing-${path.split('/').at(-1)}`}
              prefetch={false}
            >
              <span className="nav__link-label">{label}</span>
            </Link>
          </div>
        )
      })}
    </NavGroup>
  )
}
