import type { GlobalConfig } from 'payload'

import { loggedIn } from '../../access/loggedIn'
import { MAX_PER_MINUTE } from '../limits'

/** Who sends the EDMs, and how fast; and which company on the list is your own (../../clients/ownClients.ts) */
export const MarketingSettings: GlobalConfig = {
  slug: 'marketing-settings',
  access: {
    read: loggedIn,
    update: loggedIn,
  },
  admin: {
    // In the sidebar's Marketing group (../../components/Marketing/MarketingNavLinks.tsx)
    group: false,
  },
  fields: [
    {
      name: 'ownCompany',
      type: 'relationship',
      admin: {
        appearance: 'drawer',
        description:
          'Your own company on the company list. Clients the team adds are its clients (“Client of”).',
      },
      label: 'Your company',
      relationTo: 'companies',
    },
    {
      type: 'row',
      fields: [
        {
          name: 'fromName',
          type: 'text',
          admin: { description: 'The sender people see, e.g. Vigor Gems' },
          label: 'Sender name',
          maxLength: 80,
        },
        {
          name: 'fromAddress',
          type: 'email',
          admin: {
            description:
              'On a domain verified with Amazon SES, e.g. news@example.com. Empty: EMAIL_FROM_ADDRESS from the server’s .env.',
          },
          label: 'Sender address',
        },
        {
          name: 'replyTo',
          type: 'email',
          admin: { description: 'Where answers go. Empty: the sender address.' },
          label: 'Reply to',
        },
      ],
    },
    {
      name: 'postalAddress',
      type: 'textarea',
      admin: {
        description:
          'Your business address, at the foot of every EDM. The law requires it in many countries, so no EDM is sent without it.',
        rows: 3,
      },
      label: 'Postal address',
      maxLength: 300,
    },
    {
      name: 'reason',
      type: 'text',
      admin: { description: 'At the foot of every EDM: why they get it' },
      defaultValue:
        'You are receiving this email because you are a client or trade contact of ours.',
      label: 'Why they get it',
      maxLength: 200,
    },
    {
      name: 'perMinute',
      type: 'number',
      admin: {
        description:
          'How many emails go out per minute. Slow is safer: when too many addresses don’t work, the rest is stopped in time.',
      },
      defaultValue: 20,
      label: 'Emails per minute',
      max: MAX_PER_MINUTE,
      min: 1,
      required: true,
    },
  ],
  label: 'Marketing Settings',
}
