import type { CollectionConfig } from 'payload'

import { loggedIn } from '../../access/loggedIn'
import { normalizeEmail, refreshAfterChange, refreshAfterDelete } from '../eligibility'
import { doNotEmailReasons, optionsOf } from '../options'

/**
 * Addresses no EDM goes to: they unsubscribed, don't work, marked an email as spam, or asked. Kept by address, so it
 * still counts after the client is deleted or imported again. Other emails, e.g. sign-in codes, aren't affected.
 */
export const DoNotEmailList: CollectionConfig = {
  slug: 'do-not-email',
  access: {
    create: loggedIn,
    delete: loggedIn,
    read: loggedIn,
    update: loggedIn,
  },
  admin: {
    defaultColumns: ['email', 'reason', 'edm', 'createdAt'],
    description:
      'Addresses that get no EDMs. Unsubscribing, a bounce or a spam complaint adds one by itself. Only take one off when that person asks for your emails again.',
    group: false,
    listSearchableFields: ['email'],
    useAsTitle: 'email',
  },
  defaultSort: '-createdAt',
  fields: [
    {
      name: 'email',
      type: 'email',
      hooks: {
        beforeValidate: [
          ({ value }) => (typeof value === 'string' ? normalizeEmail(value) : value),
        ],
      },
      required: true,
      unique: true,
    },
    {
      name: 'reason',
      type: 'select',
      defaultValue: 'asked',
      options: optionsOf(doNotEmailReasons),
      required: true,
    },
    {
      name: 'edm',
      type: 'relationship',
      admin: { description: 'The EDM they answered this way', readOnly: true },
      label: 'EDM',
      relationTo: 'edms',
    },
    { name: 'note', type: 'text', maxLength: 300 },
  ],
  hooks: {
    afterChange: [refreshAfterChange],
    afterDelete: [refreshAfterDelete],
  },
  labels: {
    plural: 'Do-not-email list',
    singular: 'Address not to email',
  },
  // Earlier versions would only keep addresses longer than needed
  versions: false,
}
