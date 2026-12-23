import type { Field } from 'payload'

import {
  addressTypes,
  edmStatuses,
  emailReviews,
  mailDomainChecks,
  optionsOf,
  permissions,
} from './options'

const url = (value: null | string | undefined) =>
  !value || /^https?:\/\/\S+$/.test(value) || 'Enter a full URL, e.g. https://…'

/** "EDMs" on a client: whether it gets our marketing emails (./eligibility.ts) */
export const edmClientFields: Field = {
  name: 'edm',
  type: 'group',
  admin: {
    description:
      'Marketing emails from your own company. Another company in the VgemsAI app needs its own permission.',
  },
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'receives',
          type: 'checkbox',
          admin: {
            description:
              'Tick the contacts an EDM may go to. Listed under Marketing → EDM Contacts.',
          },
          defaultValue: false,
          index: true,
          label: 'Can receive EDMs',
        },
        {
          name: 'permission',
          type: 'select',
          admin: {
            description:
              'Whether they agreed to marketing emails from you. Many countries require it, e.g. Canada, the UK and the EU. “Do not contact” always wins.',
          },
          defaultValue: 'notDocumented',
          options: optionsOf(permissions),
        },
      ],
    },
    {
      name: 'permissionNote',
      type: 'text',
      admin: {
        condition: (_data, siblingData) => siblingData?.permission === 'agreed',
        description:
          'How and when they agreed, e.g. “Gave a card for our mailing list, March 2027”',
      },
      label: 'How they agreed',
      maxLength: 300,
      validate: (value: null | string | undefined, { siblingData }: { siblingData: unknown }) =>
        (siblingData as { permission?: string })?.permission !== 'agreed' ||
        Boolean(value?.trim()) ||
        'Say how and when they agreed: you may have to show it.',
    },
    {
      name: 'status',
      type: 'select',
      admin: {
        description: 'Worked out from the fields here and the do-not-email list',
        readOnly: true,
      },
      index: true,
      label: 'EDM status',
      options: optionsOf(edmStatuses),
    },
    {
      type: 'collapsible',
      admin: {
        description: 'What a review of the address and the company found',
        initCollapsed: true,
      },
      label: 'Email check',
      fields: [
        {
          name: 'check',
          type: 'group',
          fields: [
            {
              type: 'row',
              fields: [
                {
                  name: 'review',
                  type: 'select',
                  index: true,
                  label: 'Result',
                  options: optionsOf(emailReviews),
                },
                {
                  name: 'mailDomain',
                  type: 'select',
                  label: 'Mail domain',
                  options: optionsOf(mailDomainChecks),
                },
                {
                  name: 'addressType',
                  type: 'select',
                  label: 'Kind of address',
                  options: optionsOf(addressTypes),
                },
              ],
            },
            {
              name: 'notes',
              type: 'text',
              admin: { description: 'What to look at, e.g. an earlier bounce' },
              maxLength: 500,
            },
            {
              type: 'row',
              fields: [
                {
                  name: 'evidence',
                  type: 'text',
                  admin: { description: 'What shows the company is active' },
                  maxLength: 300,
                },
                {
                  name: 'evidenceUrl',
                  type: 'text',
                  admin: { description: 'The page the address is on' },
                  label: 'Address found at',
                  maxLength: 1000,
                  validate: url,
                },
                {
                  name: 'checkedAt',
                  type: 'date',
                  admin: { date: { displayFormat: 'd MMM yyyy', pickerAppearance: 'dayOnly' } },
                  label: 'Checked on',
                },
              ],
            },
          ],
          label: false,
        },
      ],
    },
    {
      name: 'sent',
      type: 'join',
      admin: {
        allowCreate: false,
        defaultColumns: ['edm', 'status', 'sentAt'],
        description: 'The EDMs sent to them, newest first',
      },
      collection: 'edm-deliveries',
      defaultSort: '-createdAt',
      label: 'EDMs sent',
      on: 'client',
    },
  ],
  label: 'EDMs',
}
