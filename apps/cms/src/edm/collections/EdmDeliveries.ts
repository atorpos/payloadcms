import type { CollectionConfig } from 'payload'

import { loggedIn } from '../../access/loggedIn'

/**
 * One EDM to one address: whether it went out, and how they answered. Written by ../send.ts and ../answers.ts only, and
 * deleted with the client. One per EDM and address, so nobody gets an EDM twice.
 */
export const EdmDeliveries: CollectionConfig = {
  slug: 'edm-deliveries',
  access: {
    create: () => false,
    delete: () => false,
    read: loggedIn,
    update: () => false,
  },
  admin: {
    defaultColumns: ['email', 'company', 'edm', 'status', 'answer', 'sentAt'],
    description: 'Who got which EDM, and what came back',
    group: false,
    listSearchableFields: ['email', 'company'],
    useAsTitle: 'email',
  },
  defaultSort: '-createdAt',
  fields: [
    {
      name: 'edm',
      type: 'relationship',
      index: true,
      label: 'EDM',
      relationTo: 'edms',
      required: true,
    },
    { name: 'client', type: 'relationship', index: true, relationTo: 'clients' },
    { name: 'email', type: 'text', index: true, required: true },
    // As they were then, for {{name}} and {{company}}
    { name: 'name', type: 'text' },
    { name: 'company', type: 'text' },
    {
      name: 'status',
      type: 'select',
      index: true,
      options: [
        { label: 'Waiting', value: 'waiting' },
        { label: 'Sending', value: 'sending' },
        { label: 'Sent', value: 'sent' },
        { label: 'Refused', value: 'failed' },
        { label: 'Left out', value: 'skipped' },
        { label: 'May have been sent', value: 'unknown' },
      ],
      required: true,
    },
    {
      name: 'answer',
      type: 'select',
      label: 'What came back',
      options: [
        { label: 'Bounced', value: 'bounced' },
        { label: 'Marked as spam', value: 'complained' },
        { label: 'Unsubscribed', value: 'unsubscribed' },
      ],
    },
    {
      name: 'sentAt',
      type: 'date',
      admin: { date: { pickerAppearance: 'dayAndTime' } },
      label: 'Sent',
    },
    {
      name: 'answeredAt',
      type: 'date',
      admin: { date: { pickerAppearance: 'dayAndTime' } },
      label: 'Came back',
    },
    { name: 'problem', type: 'text', label: 'Why not' },
    { name: 'messageId', type: 'text', admin: { hidden: true }, index: true },
    { name: 'claimedAt', type: 'date', admin: { hidden: true } },
  ],
  indexes: [{ fields: ['edm', 'email'], unique: true }],
  labels: {
    plural: 'Sent EDMs',
    singular: 'Sent EDM',
  },
  // Earlier versions would only keep addresses longer than needed
  versions: false,
}
