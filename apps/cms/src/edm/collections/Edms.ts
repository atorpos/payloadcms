import type { Access, CollectionConfig, Condition } from 'payload'

import {
  AlignFeature,
  BoldFeature,
  FixedToolbarFeature,
  HeadingFeature,
  HorizontalRuleFeature,
  InlineToolbarFeature,
  ItalicFeature,
  lexicalEditor,
  LinkFeature,
  OrderedListFeature,
  ParagraphFeature,
  UnderlineFeature,
  UnorderedListFeature,
  UploadFeature,
} from '@payloadcms/richtext-lexical'

import { loggedIn } from '../../access/loggedIn'
import { edmAdminEndpoints } from '../adminEndpoints'
import { MAX_CHOSEN } from '../limits'
import { keepSentEdm, prepareEdm } from '../prepare'
import { unknownPlaceholders } from '../render'

const canStillChange: Access = ({ req }) =>
  req.user ? { status: { in: ['draft', 'failed', 'queued'] } } : false

const isWritten: Condition = (data) => data?.content !== 'html'
const isPasted: Condition = (data) => data?.content === 'html'

const sending = (siblingData: unknown) =>
  ['now', 'scheduled'].includes((siblingData as { delivery?: string })?.delivery ?? '')

const checkPlaceholders =
  ({ isHtml }: { isHtml: boolean }) =>
  (value: null | string | undefined) => {
    const unknown = unknownPlaceholders(value ?? '', { isHtml })

    return (
      !unknown.length ||
      `{{${unknown[0]}}} isn’t known. You can use {{name}}, {{company}}${isHtml ? ', {{page}} and {{unsubscribe}}' : ''}.`
    )
  }

/**
 * Marketing emails ("EDMs"): what's in them, who gets them and when. Saving one with Send on "Now" or "At a set time"
 * queues it; ../send.ts sends it over SMTP (Amazon SES) and writes back how it went. Once it's going out it can't be
 * changed any more, only stopped and continued.
 */
export const Edms: CollectionConfig = {
  slug: 'edms',
  access: {
    create: loggedIn,
    delete: canStillChange,
    read: loggedIn,
    // Read-only in the admin panel once it goes out; prepareEdm refuses it everywhere else
    update: canStillChange,
  },
  admin: {
    components: {
      beforeListTable: ['/components/Marketing/EdmListSummary#EdmListSummary'],
    },
    defaultColumns: ['title', 'status', 'sendAt', 'results.sent', 'results.bounced', 'pageUrl'],
    description:
      'Marketing emails to your clients. Write one, look at it under Preview, send yourself a test, then choose who gets it and when.',
    // In the sidebar's Marketing group (../../components/Marketing/MarketingNavLinks.tsx)
    group: false,
    listSearchableFields: ['title', 'subject', 'pageUrl'],
    useAsTitle: 'title',
  },
  defaultSort: '-createdAt',
  endpoints: edmAdminEndpoints,
  fields: [
    {
      name: 'title',
      type: 'text',
      admin: { description: 'For your team only, e.g. Christmas 2026' },
      label: 'Name',
      maxLength: 120,
      required: true,
    },
    {
      name: 'pageUrl',
      type: 'text',
      admin: {
        description:
          'The web page of this EDM, e.g. https://www.example.com/edm/christmas. The photo, the button and “View in browser” in the email open it.',
      },
      label: 'EDM page URL',
      maxLength: 1000,
      validate: (value: null | string | undefined) =>
        !value || /^https:\/\/\S+$/.test(value) || 'Enter a full URL starting with https://',
    },
    {
      type: 'collapsible',
      label: 'Email',
      fields: [
        {
          name: 'subject',
          type: 'text',
          admin: {
            description:
              'You can write {{name}} and {{company}}, or {{name|there}} for when there’s no name.',
          },
          maxLength: 150,
          required: true,
          validate: (value: null | string | undefined) =>
            !value?.trim() ? 'Write a subject.' : checkPlaceholders({ isHtml: false })(value),
        },
        {
          name: 'preheader',
          type: 'text',
          admin: { description: 'What mail apps show after the subject in the list of emails' },
          label: 'Preview text',
          maxLength: 150,
          validate: checkPlaceholders({ isHtml: false }),
        },
        {
          name: 'content',
          type: 'radio',
          defaultValue: 'write',
          label: 'Content',
          options: [
            { label: 'Write it here', value: 'write' },
            { label: 'Paste HTML', value: 'html' },
          ],
          required: true,
        },
        {
          name: 'image',
          type: 'upload',
          admin: { condition: isWritten, description: 'Optional, at the top' },
          filterOptions: { mimeType: { contains: 'image/' } },
          label: 'Photo',
          relationTo: 'media',
        },
        {
          name: 'body',
          type: 'richText',
          admin: { condition: isWritten },
          editor: lexicalEditor({
            features: () => [
              FixedToolbarFeature(),
              InlineToolbarFeature(),
              ParagraphFeature(),
              HeadingFeature({ enabledHeadingSizes: ['h2', 'h3'] }),
              BoldFeature(),
              ItalicFeature(),
              UnderlineFeature(),
              LinkFeature({ enabledCollections: [] }),
              UnorderedListFeature(),
              OrderedListFeature(),
              AlignFeature(),
              HorizontalRuleFeature(),
              UploadFeature({ enabledCollections: ['media'] }),
            ],
          }),
          label: 'Text',
        },
        {
          name: 'buttonLabel',
          type: 'text',
          admin: {
            condition: (data) => isWritten(data, {}, {} as never) && Boolean(data?.pageUrl),
            description: 'Opens the EDM page. Empty: no button.',
          },
          defaultValue: 'See the collection',
          label: 'Button',
          maxLength: 60,
        },
        {
          name: 'html',
          type: 'code',
          admin: {
            condition: isPasted,
            description:
              'From your designer, with the styles on each element and full image addresses (https://…, not images inside the HTML). {{page}} is the EDM page and {{unsubscribe}} the unsubscribe link; your address and the unsubscribe link are added at the end in any case.',
            language: 'html',
          },
          label: 'HTML',
          validate: (value: null | string | undefined) =>
            /<script\b/i.test(value ?? '')
              ? 'Take out the <script>: mail apps ignore it, and many mark such an email as spam.'
              : checkPlaceholders({ isHtml: true })(value),
        },
      ],
    },
    {
      name: 'audience',
      type: 'group',
      admin: {
        description:
          'Only contacts marked “Can receive EDMs” (Marketing → EDM Contacts), and never an address on the do-not-email list.',
      },
      fields: [
        {
          name: 'to',
          type: 'radio',
          defaultValue: 'all',
          label: 'Who',
          options: [
            { label: 'All EDM contacts', value: 'all' },
            { label: 'Those in some countries', value: 'countries' },
            { label: 'Chosen contacts', value: 'chosen' },
          ],
          required: true,
        },
        {
          name: 'countries',
          type: 'text',
          admin: {
            condition: (_data, siblingData) => siblingData?.to === 'countries',
            description: 'As on the clients, e.g. Hong Kong. Press Enter after each.',
          },
          hasMany: true,
          validate: (value: unknown, { siblingData }: { siblingData: unknown }) =>
            (siblingData as { to?: string })?.to !== 'countries' ||
            (Array.isArray(value) && value.length > 0) ||
            'Enter at least one country.',
        },
        {
          name: 'clients',
          type: 'relationship',
          admin: {
            appearance: 'drawer',
            condition: (_data, siblingData) => siblingData?.to === 'chosen',
          },
          filterOptions: { 'edm.status': { equals: 'ready' } },
          hasMany: true,
          label: 'Contacts',
          maxRows: MAX_CHOSEN,
          relationTo: 'clients',
          validate: (value: unknown, { siblingData }: { siblingData: unknown }) =>
            (siblingData as { to?: string })?.to !== 'chosen' ||
            (Array.isArray(value) && value.length > 0) ||
            'Choose at least one contact.',
        },
        {
          name: 'permission',
          type: 'radio',
          admin: {
            description:
              'Many countries only allow marketing emails to people who agreed, or to existing customers under conditions, e.g. Canada, the UK, the EU, Australia and Singapore. Who chose this is kept with the EDM.',
          },
          label: 'Permission',
          options: [
            { label: 'Only contacts who agreed (Permission: Agreed)', value: 'agreed' },
            { label: 'Also contacts without permission on record', value: 'marked' },
          ],
          validate: (value: unknown, { data }: { data: unknown }) =>
            !sending(data) || Boolean(value) || 'Choose who it may go to before you send it.',
        },
      ],
    },
    {
      name: 'delivery',
      type: 'radio',
      defaultValue: 'draft',
      hooks: {
        // A copy of a sent one waits until someone chooses to send it
        beforeDuplicate: [() => 'draft'],
      },
      label: 'Send',
      options: [
        { label: 'Not yet (draft)', value: 'draft' },
        { label: 'Now', value: 'now' },
        { label: 'At a set time', value: 'scheduled' },
      ],
      required: true,
    },
    {
      name: 'sendAt',
      type: 'date',
      admin: {
        condition: (_data, siblingData) => siblingData?.delivery === 'scheduled',
        date: { pickerAppearance: 'dayAndTime' },
      },
      index: true,
      label: 'Send at',
      timezone: true,
      validate: (value: unknown, { siblingData }: { siblingData: unknown }) =>
        (siblingData as { delivery?: string })?.delivery !== 'scheduled' ||
        Boolean(value) ||
        'Choose when to send it.',
    },
    {
      name: 'actions',
      type: 'ui',
      admin: {
        components: { Field: '/components/Marketing/EdmActions#EdmActions' },
        position: 'sidebar',
      },
    },
    {
      name: 'status',
      type: 'select',
      admin: { position: 'sidebar', readOnly: true },
      defaultValue: 'draft',
      index: true,
      options: [
        { label: 'Draft', value: 'draft' },
        { label: 'Waiting to send', value: 'queued' },
        { label: 'Sending', value: 'sending' },
        { label: 'Stopped', value: 'paused' },
        { label: 'Sent', value: 'sent' },
        { label: 'Failed', value: 'failed' },
      ],
      required: true,
    },
    {
      name: 'problem',
      type: 'text',
      admin: {
        condition: (data) => Boolean(data?.problem),
        position: 'sidebar',
        readOnly: true,
      },
      label: 'What went wrong',
    },
    {
      name: 'sentAt',
      type: 'date',
      admin: {
        condition: (data) => Boolean(data?.sentAt),
        date: { pickerAppearance: 'dayAndTime' },
        position: 'sidebar',
        readOnly: true,
      },
      label: 'Finished',
    },
    {
      name: 'scheduledBy',
      type: 'relationship',
      admin: {
        condition: (data) => Boolean(data?.scheduledBy),
        description: 'Who chose to send it, to whom',
        position: 'sidebar',
        readOnly: true,
      },
      label: 'Sent by',
      relationTo: 'users',
    },
    {
      name: 'results',
      type: 'group',
      admin: {
        condition: (data) => ['paused', 'sending', 'sent'].includes(data?.status),
        position: 'sidebar',
      },
      fields: (
        [
          ['recipients', 'Contacts', 'Who it goes to'],
          ['sent', 'Sent', 'Taken by the mail server'],
          ['failed', 'Refused', 'Not taken by the mail server'],
          ['skipped', 'Left out', 'They unsubscribed or changed meanwhile'],
          ['bounced', 'Bounced', 'The address doesn’t work: never sent to again'],
          ['complained', 'Marked as spam', 'Never sent to again'],
          ['unsubscribed', 'Unsubscribed', 'Never sent to again'],
        ] as const
      ).map(([name, label, description]) => ({
        name,
        type: 'number' as const,
        admin: { description, readOnly: true },
        label,
      })),
    },
    // For ../send.ts only
    { name: 'startedAt', type: 'date', admin: { hidden: true } },
    { name: 'recipientsAt', type: 'date', admin: { hidden: true } },
    { name: 'tries', type: 'number', admin: { hidden: true } },
    {
      name: 'accepted',
      type: 'group',
      admin: { hidden: true },
      fields: [
        { name: 'bounced', type: 'number' },
        { name: 'complained', type: 'number' },
        { name: 'sent', type: 'number' },
      ],
    },
    {
      name: 'deliveries',
      type: 'join',
      admin: {
        allowCreate: false,
        condition: (data) => Boolean(data?.recipientsAt),
        defaultColumns: ['email', 'company', 'status', 'answer', 'sentAt'],
        description: 'One line per contact',
      },
      collection: 'edm-deliveries',
      defaultLimit: 20,
      label: 'Contacts it goes to',
      on: 'edm',
    },
  ],
  hooks: {
    beforeChange: [prepareEdm],
    beforeDelete: [keepSentEdm],
  },
  labels: {
    plural: 'EDMs',
    singular: 'EDM',
  },
}
