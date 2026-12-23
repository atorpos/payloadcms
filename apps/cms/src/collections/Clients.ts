import type { CollectionConfig } from 'payload'

import { loggedIn } from '../access/loggedIn'
import { ownCompanyDefault, releaseClient } from '../clients/ownClients'
import { edmClientFields } from '../edm/clientFields'
import { prepareEdmStatus } from '../edm/eligibility'

/**
 * Client records: contact details, type of business and how important the client is.
 * Internal only: every operation, including reading, requires a logged-in user.
 *
 * Where they're from:
 * - the old client files (deploy/import-clients.sh) and the team: clients of your own company ("Client of",
 *   ../clients/ownClients.ts);
 * - people who sign up in the VgemsAI app or on the Vigor website: added as leads by POST /api/app/clients
 *   (../endpoints/appClients.ts), and linked to their company on the company list
 *   (../exhibitors/signupCompanies.ts). Someone who was a client before has both records, linked: the app shows and
 *   changes only its own.
 */
export const Clients: CollectionConfig = {
  slug: 'clients',
  access: {
    create: loggedIn,
    delete: loggedIn,
    read: loggedIn,
    update: loggedIn,
  },
  admin: {
    defaultColumns: [
      'company',
      'contactName',
      'businessType',
      'importance',
      'status',
      'address.country',
    ],
    group: 'Business',
    listSearchableFields: ['company', 'contactName', 'email', 'clientCodes'],
    useAsTitle: 'company',
  },
  defaultSort: 'company',
  hooks: {
    beforeChange: [prepareEdmStatus],
    beforeDelete: [releaseClient],
  },
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'company',
          type: 'text',
          required: true,
        },
        {
          name: 'contactName',
          type: 'text',
          admin: {
            description: 'Main contact person',
          },
        },
        {
          name: 'jobTitle',
          type: 'text',
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'email',
          type: 'email',
          index: true,
        },
        {
          name: 'phone',
          type: 'text',
          admin: {
            description: 'With country code, e.g. +852 1234 5678',
          },
        },
        {
          name: 'website',
          type: 'text',
          validate: (value: null | string | undefined) =>
            !value || /^https?:\/\/\S+$/.test(value) || 'Enter a full URL, e.g. https://…',
        },
      ],
    },
    {
      name: 'address',
      type: 'group',
      fields: [
        {
          name: 'street',
          type: 'text',
        },
        {
          type: 'row',
          fields: [
            {
              name: 'city',
              type: 'text',
            },
            {
              name: 'state',
              type: 'text',
              label: 'State / Province',
            },
          ],
        },
        {
          type: 'row',
          fields: [
            {
              name: 'postalCode',
              type: 'text',
              label: 'ZIP / Postal Code',
            },
            {
              name: 'country',
              type: 'text',
            },
          ],
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'businessType',
          type: 'select',
          options: [
            { label: 'Retailer', value: 'retailer' },
            { label: 'Wholesaler', value: 'wholesaler' },
            { label: 'Distributor', value: 'distributor' },
            { label: 'Manufacturer', value: 'manufacturer' },
            { label: 'E-commerce', value: 'ecommerce' },
            { label: 'Brand', value: 'brand' },
            { label: 'Agency / Services', value: 'services' },
            { label: 'Other', value: 'other' },
          ],
        },
        {
          name: 'industry',
          type: 'text',
          admin: {
            description: 'e.g. Jewelry, Fashion, Electronics',
          },
        },
      ],
    },
    {
      name: 'notes',
      type: 'textarea',
    },
    {
      type: 'collapsible',
      admin: { initCollapsed: true },
      label: 'More contact details',
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'otherContacts',
              type: 'text',
              hasMany: true,
              label: 'Other contact people',
            },
            {
              name: 'otherCompanyNames',
              type: 'text',
              hasMany: true,
              label: 'Other company names',
            },
          ],
        },
        {
          type: 'row',
          fields: [
            { name: 'otherPhones', type: 'text', hasMany: true, label: 'Other phone numbers' },
            { name: 'fax', type: 'text', label: 'Fax or mobile' },
          ],
        },
      ],
    },
    {
      type: 'collapsible',
      admin: {
        description: 'From the old client files, as they were',
        initCollapsed: true,
      },
      label: 'Old records',
      fields: [
        {
          name: 'clientCodes',
          type: 'text',
          admin: { description: 'The client’s codes there, e.g. C-1024. You can search for them.' },
          hasMany: true,
          index: true,
          label: 'Client codes',
        },
        {
          name: 'oldWebDomains',
          type: 'text',
          hasMany: true,
          label: 'Web domains',
        },
        {
          name: 'unreadableEmail',
          type: 'text',
          admin: { description: 'An address that isn’t one as written: correct it and put it under Email' },
          label: 'Unreadable email',
        },
        {
          name: 'sourceRecords',
          type: 'text',
          admin: { description: 'The files and rows it was in', readOnly: true },
          hasMany: true,
          index: true,
          label: 'Found in',
        },
      ],
    },
    edmClientFields,
    {
      name: 'events',
      type: 'join',
      admin: {
        description: 'Events where you met or worked with this client (set on the event).',
      },
      collection: 'events',
      on: 'clients',
    },
    {
      name: 'chatSessions',
      type: 'join',
      admin: {
        defaultColumns: ['title', 'summary', 'messageCount', 'lastMessageAt'],
        description: 'Their conversations in the VgemsAI app, newest first (kept 90 days).',
      },
      collection: 'chat-sessions',
      defaultSort: '-lastMessageAt',
      label: 'VgemsAI App Chats',
      on: 'client',
    },
    {
      // Many clients belong to one company, and a client can belong to several: when a company in the VgemsAI app
      // gets its own clients one day, it's added here next to yours
      name: 'clientOf',
      type: 'relationship',
      admin: {
        appearance: 'drawer',
        description:
          'The company on the list (Business → Companies) whose client this is: your own, set under Marketing → Settings, or also others. Empty for people who only signed up in the VgemsAI app.',
        position: 'sidebar',
      },
      defaultValue: ownCompanyDefault,
      hasMany: true,
      index: true,
      label: 'Client of',
      relationTo: 'companies',
    },
    {
      // Set when the emails match (../clients/ownClients.ts). Never sent to the app
      name: 'signup',
      type: 'relationship',
      admin: {
        condition: (data) => Boolean(data?.signup),
        description:
          'The record of their sign-up in the VgemsAI app or on the website, found by the same email. What they change there is there.',
        position: 'sidebar',
      },
      filterOptions: { appUserId: { exists: true } },
      index: true,
      label: 'VgemsAI sign-up',
      relationTo: 'clients',
    },
    {
      name: 'earlierRecords',
      type: 'join',
      admin: {
        allowCreate: false,
        condition: (data) => Boolean(data?.appUserId),
        defaultColumns: ['company', 'contactName', 'clientOf'],
        description: 'Client records from before they signed up, with the same email',
      },
      collection: 'clients',
      label: 'Client before',
      on: 'signup',
    },
    {
      name: 'companyRecord',
      type: 'relationship',
      admin: {
        description:
          'Their company on the company list (Business → Companies). Set when they sign up or change their company, by the name, country and website they entered: it doesn’t show they work there.',
        position: 'sidebar',
      },
      index: true,
      label: 'Company on the list',
      relationTo: 'companies',
    },
    {
      name: 'importance',
      type: 'select',
      admin: {
        description: 'How important this client is to the business',
        position: 'sidebar',
      },
      options: [
        { label: '★★★★★ Critical', value: '5' },
        { label: '★★★★ High', value: '4' },
        { label: '★★★ Medium', value: '3' },
        { label: '★★ Low', value: '2' },
        { label: '★ Minimal', value: '1' },
      ],
    },
    {
      name: 'status',
      type: 'select',
      admin: {
        description: 'Not confirmed: an old client; whether the business still exists isn’t known',
        position: 'sidebar',
      },
      defaultValue: 'lead',
      options: [
        { label: 'Lead', value: 'lead' },
        { label: 'Active', value: 'active' },
        { label: 'Inactive', value: 'inactive' },
        { label: 'Not confirmed', value: 'unconfirmed' },
      ],
      required: true,
    },
    {
      name: 'source',
      type: 'text',
      admin: {
        description: 'How you found them, e.g. a referral or an event',
        position: 'sidebar',
      },
    },
    {
      name: 'appUserId',
      type: 'number',
      admin: {
        description: 'Signed up in the VgemsAI app: the ID of their account there. Set by the app.',
        position: 'sidebar',
        readOnly: true,
      },
      index: true,
      label: 'VgemsAI App Account',
    },
  ],
}
