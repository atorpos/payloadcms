import type { CollectionConfig, FieldAccess } from 'payload'

import { loggedIn } from '../access/loggedIn'
import { applyVerification, prepareVerification } from '../exhibitors/verifiedCompanies'
import { notifyAwozApi, notifyAwozApiOfOrganization } from '../hooks/notifyAwozApi'

/** Only awoz-api changes it: people do in the app */
const keptByTheApp: { update: FieldAccess } = { update: () => false }

/**
 * Companies in the VgemsAI app, as awoz-api keeps them (src/endpoints/appOrganizations.ts): their name, email domain
 * and people, each linked to their client record. People create, join and leave companies in the app, and a company
 * deleted there is deleted here too. The team only decides whether it's verified, and which company on the list it
 * is (../exhibitors/verifiedCompanies.ts).
 */
export const Organizations: CollectionConfig = {
  slug: 'organizations',
  access: {
    create: () => false,
    delete: () => false,
    read: loggedIn,
    update: loggedIn,
  },
  admin: {
    defaultColumns: ['name', 'company', 'verification', 'emailDomain', 'memberCount'],
    description:
      'Companies in the VgemsAI app and the people in them, kept up to date by the app. Filter by Verification: Requested to see which ones ask to be verified.',
    group: 'Business',
    listSearchableFields: ['name', 'emailDomain'],
    useAsTitle: 'name',
  },
  defaultSort: 'name',
  hooks: {
    afterChange: [applyVerification, notifyAwozApiOfOrganization],
    afterDelete: [notifyAwozApi('organizations', 'companies', 'products')],
    beforeChange: [prepareVerification],
  },
  fields: [
    {
      name: 'name',
      type: 'text',
      access: keptByTheApp,
      required: true,
    },
    {
      name: 'emailDomain',
      type: 'text',
      access: keptByTheApp,
      admin: {
        description:
          'People who verify an email at this domain join the company by themselves. Empty when its creator uses a free email such as Gmail.',
      },
      label: 'Email domain',
    },
    {
      name: 'members',
      type: 'array',
      access: keptByTheApp,
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'client',
              type: 'relationship',
              admin: {
                description: 'Their client record, from their app signup',
              },
              relationTo: 'clients',
            },
            {
              name: 'role',
              type: 'select',
              options: [
                { label: 'Admin', value: 'admin' },
                { label: 'Staff', value: 'staff' },
              ],
              required: true,
            },
            {
              name: 'joinedVia',
              type: 'select',
              label: 'Joined',
              options: [
                { label: 'Created the company', value: 'created' },
                { label: 'With their company email', value: 'email' },
                { label: 'With the code, approved by an admin', value: 'code' },
              ],
              required: true,
            },
            {
              name: 'joinedAt',
              type: 'date',
              admin: {
                date: { pickerAppearance: 'dayAndTime' },
              },
              label: 'Since',
            },
          ],
        },
        {
          name: 'appUserId',
          type: 'number',
          admin: {
            description: 'Their account in the app',
          },
          index: true,
          label: 'VgemsAI App Account',
          required: true,
        },
      ],
      labels: {
        plural: 'People',
        singular: 'Person',
      },
    },
    {
      name: 'products',
      type: 'join',
      admin: {
        allowCreate: false,
        defaultColumns: ['name', 'sku', 'review', '_status'],
        description: 'The products it manages in the app',
      },
      collection: 'vigor-products',
      on: 'managedBy',
    },
    {
      // Matched by src/exhibitors/signupCompanies.ts until it's verified
      name: 'company',
      type: 'relationship',
      admin: {
        description:
          'On the company list (Business → Companies). Matched by the name its people entered, which proves nothing: pick the right one before you verify it.',
        position: 'sidebar',
      },
      index: true,
      label: 'Company on the list',
      relationTo: 'companies',
    },
    {
      name: 'verification',
      type: 'select',
      admin: {
        description:
          'Verified: its admins can say which shows the company will exhibit at, add its products in the app, and get the quote requests for them by email. Check first that they work there, e.g. call the number on the company’s own website. Declined: they can’t ask again.',
        position: 'sidebar',
      },
      defaultValue: 'unverified',
      index: true,
      options: [
        { label: 'Not verified', value: 'unverified' },
        { label: 'Requested', value: 'requested' },
        { label: 'Verified', value: 'verified' },
        { label: 'Declined', value: 'declined' },
      ],
    },
    {
      name: 'publishesDirectly',
      type: 'checkbox',
      admin: {
        condition: (data) => data?.verification === 'verified',
        description:
          'What it adds or changes is in the app within minutes, on the Vigor website too for products shown there. Otherwise you publish it: under Vigor website → Products, filter by Review: Waiting.',
        position: 'sidebar',
      },
      defaultValue: false,
      label: 'Publish products without review',
    },
    {
      name: 'verifiedBy',
      type: 'select',
      access: keptByTheApp,
      admin: {
        condition: (data) => data?.verification === 'verified',
        position: 'sidebar',
      },
      label: 'Verified by',
      options: [
        { label: 'Its email domain: the company’s website', value: 'emailDomain' },
        { label: 'The team', value: 'team' },
      ],
    },
    {
      name: 'verifiedAt',
      type: 'date',
      access: keptByTheApp,
      admin: {
        condition: (data) => data?.verification === 'verified',
        date: { pickerAppearance: 'dayAndTime' },
        position: 'sidebar',
      },
      label: 'Verified on',
    },
    {
      name: 'requestedAt',
      type: 'date',
      access: keptByTheApp,
      admin: {
        condition: (data) => Boolean(data?.requestedAt),
        date: { pickerAppearance: 'dayAndTime' },
        position: 'sidebar',
      },
      label: 'Asked on',
    },
    {
      name: 'memberCount',
      type: 'number',
      access: keptByTheApp,
      admin: {
        position: 'sidebar',
      },
      label: 'People',
    },
    {
      name: 'appOrganizationId',
      type: 'number',
      access: keptByTheApp,
      admin: {
        description: 'The company in the app',
        position: 'sidebar',
      },
      index: true,
      label: 'VgemsAI App Company',
      required: true,
      unique: true,
    },
  ],
  labels: {
    plural: 'Organizations',
    singular: 'Organization',
  },
}
