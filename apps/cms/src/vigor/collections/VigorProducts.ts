import type {
  Access,
  ArrayFieldValidation,
  CollectionConfig,
  Condition,
  FieldAccess,
  SelectField,
  Where,
} from 'payload'

import { array, text, textarea } from 'payload/shared'

import type { ProductOptions, Variant } from '../productVariants'

import { notifyAwozApi } from '../../hooks/notifyAwozApi'
import { prepareManagedProduct, validateManager } from '../companyProducts'
import { bodyField, imageField, requiredInEnglish, slugField, sortOrderField } from '../fields'
import { badges, gemstones, grades, metals, productCategories, units } from '../options'
import { materialsOf, variantsProblem } from '../productVariants'
import { revalidateVigorAfterChange, revalidateVigorAfterDelete } from '../revalidate'

/**
 * Logged-in users see every product; everyone else, including the website, only published products
 * that aren't hidden ("Hide on the website") or only for the app, nor of a company that manages its
 * products itself and isn't verified any more. A hidden product is never sent outside the admin panel.
 */
const publishedAndShown: Access = ({ req }) => {
  const shown: Where = {
    and: [
      { _status: { equals: 'published' } },
      { hidden: { not_equals: true } },
      { appOnly: { not_equals: true } },
      {
        or: [
          { managedBy: { exists: false } },
          { 'managedBy.verification': { equals: 'verified' } },
        ],
      },
    ],
  }
  return req.user ? true : shown
}

/**
 * The price and the old-website fields are for editors only: the website and other visitors never
 * get them
 */
const loggedInOnly: FieldAccess = ({ req }) => Boolean(req.user)

/** Shown only on products imported from the old website */
const isLegacy: Condition = (data) => Boolean(data?.legacyCode)

/** Shown only on products a company manages in the VgemsAI app */
const isManaged: Condition = (data) => Boolean(data?.managedBy)

/** In "Prices by combination", only what the product itself comes in can be chosen */
const onlyTheProducts =
  (choices: (product: ProductOptions) => string[]): SelectField['filterOptions'] =>
  ({ data, options }) => {
    const offered = choices(data)
    return options.filter((option) =>
      offered.includes(typeof option === 'string' ? option : option.value),
    )
  }

const validateVariants: ArrayFieldValidation = (value, options) => {
  const rows = array(value, options)

  if (rows !== true) {
    return rows
  }

  return (
    // The rows as the fields below define them, and the product they're in
    variantsProblem({
      product: options.data as ProductOptions,
      variants: (value ?? []) as Variant[],
    }) ?? true
  )
}

/** The Vigor website's catalog: /products and a page per product at /products/<slug> */
export const VigorProducts: CollectionConfig = {
  slug: 'vigor-products',
  access: {
    read: publishedAndShown,
  },
  admin: {
    defaultColumns: [
      'name',
      'sku',
      'category',
      'price',
      'badge',
      'legacyHint',
      'review',
      'hidden',
      '_status',
    ],
    description:
      'Your products, and those verified companies add in the VgemsAI app. Filter by Review: Waiting to see what companies added or changed; publish a product to approve it.',
    group: 'Vigor website',
    listSearchableFields: ['name', 'sku', 'slug'],
    useAsTitle: 'name',
  },
  defaultSort: 'sortOrder',
  fields: [
    {
      name: 'name',
      type: 'text',
      localized: true,
      required: true,
      validate: requiredInEnglish(text),
    },
    {
      type: 'row',
      fields: [
        {
          name: 'category',
          type: 'select',
          options: productCategories,
          required: true,
        },
        {
          name: 'badge',
          type: 'select',
          admin: {
            description: 'Products with a badge are featured on the home page.',
          },
          options: badges,
        },
      ],
    },
    {
      name: 'stones',
      type: 'select',
      admin: {
        description: 'Every gemstone this style comes in.',
      },
      hasMany: true,
      label: 'Gemstones',
      options: gemstones,
      required: true,
    },
    {
      name: 'sizes',
      type: 'text',
      admin: {
        description:
          'Every size this style comes in, one at a time, e.g. 8 mm, 12 × 28 mm, US 6. If a gemstone comes in fewer sizes, say so in the body.',
      },
      hasMany: true,
      label: 'Sizes',
    },
    {
      type: 'row',
      fields: [
        {
          name: 'metal',
          type: 'select',
          label: 'Material',
          options: metals,
          required: true,
        },
        {
          name: 'otherMetals',
          type: 'select',
          admin: {
            description: 'Other materials this style also comes in, if any.',
          },
          hasMany: true,
          label: 'Also comes in',
          options: metals,
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'grades',
          type: 'select',
          admin: {
            description: 'Every quality grade this style comes in. Empty: the app asks for none.',
          },
          hasMany: true,
          options: grades,
        },
        {
          name: 'weight',
          type: 'text',
          admin: {
            description: 'Optional, e.g. 1.20 ct emerald, 0.45 ct diamonds; inner length 19 cm',
          },
          label: 'Weight and details',
          localized: true,
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'moq',
          type: 'number',
          defaultValue: 1,
          label: 'Minimum order',
          min: 1,
          required: true,
        },
        {
          name: 'unit',
          type: 'select',
          defaultValue: 'piece',
          options: units,
          required: true,
        },
      ],
    },
    {
      // Never on the website: the VgemsAI app shows it to signed-in users only
      // (src/endpoints/appProducts.ts)
      name: 'price',
      type: 'number',
      access: { read: loggedInOnly },
      admin: {
        description:
          'Optional, in US dollars per unit (above), for every combination not listed below. Only people signed in to the VgemsAI app see it; the website and its visitors never get it. Empty: "price on request". Publish the change to apply it.',
        step: 0.01,
      },
      label: 'Price (USD)',
      min: 0,
    },
    {
      // What a buyer picked in the app gets the price and SKU of the row that fits it best
      // (../productVariants.ts; awoz-api and the app follow the same rule)
      name: 'variants',
      type: 'array',
      admin: {
        components: { RowLabel: '/components/VariantRowLabel#VariantRowLabel' },
        description:
          'Optional: a price and SKU of its own for a gemstone, size, grade and material. Leave a choice empty when it doesn’t matter, e.g. only a grade for one price per grade. When several rows fit what a buyer picked, the one with the most choices filled in counts; among equals, the first.',
        initCollapsed: true,
      },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'stone',
              type: 'select',
              admin: { placeholder: 'Any' },
              filterOptions: onlyTheProducts((product) => product.stones ?? []),
              label: 'Gemstone',
              options: gemstones,
            },
            {
              name: 'size',
              type: 'text',
              admin: { description: 'As in Sizes above. Empty: any.' },
            },
            {
              name: 'grade',
              type: 'select',
              admin: { placeholder: 'Any' },
              filterOptions: onlyTheProducts((product) => product.grades ?? []),
              options: grades,
            },
            {
              name: 'metal',
              type: 'select',
              admin: { placeholder: 'Any' },
              filterOptions: onlyTheProducts(materialsOf),
              label: 'Material',
              options: metals,
            },
          ],
        },
        {
          type: 'row',
          fields: [
            {
              name: 'price',
              type: 'number',
              access: { read: loggedInOnly },
              admin: {
                description:
                  'Per unit. Empty: on request, also when the product has a price above. Never on the website.',
                step: 0.01,
              },
              label: 'Price (USD)',
              min: 0,
            },
            {
              name: 'sku',
              type: 'text',
              admin: { description: 'Empty: the product’s SKU' },
              hooks: {
                beforeDuplicate: [({ value }) => (value ? `${value}-COPY` : value)],
              },
              label: 'SKU',
            },
          ],
        },
      ],
      label: 'Prices by combination',
      labels: {
        plural: 'Combinations',
        singular: 'Combination',
      },
      maxRows: 200,
      validate: validateVariants,
    },
    {
      name: 'summary',
      type: 'textarea',
      localized: true,
      required: true,
      validate: requiredInEnglish(textarea),
    },
    bodyField,
    imageField({
      description:
        'Optional product photo: the first one in the app, and the one on the website. Without one, the website draws the piece from its gemstone and metal.',
    }),
    {
      name: 'photos',
      type: 'upload',
      admin: {
        description:
          'Optional: the other photos of this product, in the order the VgemsAI app shows them after the one above. The website shows only the one above.',
      },
      filterOptions: { mimeType: { contains: 'image/' } },
      hasMany: true,
      label: 'More photos',
      maxRows: 9,
      relationTo: 'media',
    },
    {
      // The app shows its name to everyone (../../endpoints/appProducts.ts), the website doesn't yet
      name: 'company',
      type: 'relationship',
      access: { read: loggedInOnly },
      admin: {
        // A list to search and filter, e.g. by "On the list from": thousands of companies
        appearance: 'drawer',
        description:
          'The company this product comes from: one of Business → Companies, from an exhibitor list, a sign-up or added by you. The VgemsAI app shows its name to everyone. Empty: none is shown.',
        position: 'sidebar',
      },
      index: true,
      relationTo: 'companies',
    },
    {
      name: 'hidden',
      type: 'checkbox',
      admin: {
        description:
          'Takes the product off the website (its page, the catalog, search and Vigor AI) without unpublishing or deleting it. Publish the change to apply it; untick and publish to show it again.',
        position: 'sidebar',
      },
      defaultValue: false,
      label: 'Hide on the website',
    },
    {
      name: 'appOnly',
      type: 'checkbox',
      access: { read: loggedInOnly },
      admin: {
        description:
          'Shows the product in the VgemsAI app and not on the website. On for what companies add in the app. Publish the change to apply it.',
        position: 'sidebar',
      },
      defaultValue: false,
      label: 'Only in the VgemsAI app',
    },
    {
      // Set for what a company adds in the app; the team can hand one of its own to a company, or take it back
      name: 'managedBy',
      type: 'relationship',
      access: { read: loggedInOnly },
      admin: {
        appearance: 'drawer',
        description:
          'The verified company whose admins change this product in the VgemsAI app, and delete it. It’s shown only while that company is verified. Empty: only you do.',
        position: 'sidebar',
      },
      filterOptions: { verification: { equals: 'verified' } },
      hooks: { beforeDuplicate: [() => null] },
      index: true,
      label: 'Managed by',
      relationTo: 'organizations',
      validate: validateManager,
    },
    {
      name: 'review',
      type: 'select',
      access: { read: loggedInOnly },
      admin: {
        condition: isManaged,
        description:
          'Waiting: the company added or changed it. Publish it to approve it; until then the app shows what was published before, if anything. To decline it, choose Declined, say why below, and save it as a draft. To also take a published one off, unpublish it.',
        position: 'sidebar',
      },
      index: true,
      options: [
        { label: 'Waiting', value: 'waiting' },
        { label: 'Approved', value: 'approved' },
        { label: 'Declined', value: 'declined' },
      ],
    },
    {
      name: 'reviewNote',
      type: 'textarea',
      access: { read: loggedInOnly },
      admin: {
        condition: (data) => Boolean(data?.managedBy) && data?.review === 'declined',
        description: 'The company reads this in the app',
        position: 'sidebar',
      },
      label: 'Why it’s declined',
      maxLength: 500,
    },
    slugField({ from: 'name' }),
    {
      name: 'sku',
      type: 'text',
      admin: {
        position: 'sidebar',
      },
      hooks: {
        beforeDuplicate: [({ value }) => (value ? `${value}-COPY` : value)],
      },
      label: 'SKU',
      required: true,
      unique: true,
    },
    sortOrderField,
    // Filled in by scripts/import-legacy-catalog.ts, to check an imported product before publishing it
    {
      name: 'legacyCode',
      type: 'text',
      access: { read: loggedInOnly },
      admin: {
        condition: isLegacy,
        description: 'Style code on the old website',
        position: 'sidebar',
        readOnly: true,
      },
      index: true,
      label: 'Old website: code',
    },
    {
      name: 'legacyHint',
      type: 'select',
      access: { read: loggedInOnly },
      admin: {
        condition: isLegacy,
        description:
          'What the old records suggest. Likely: photo and several records, seen 2012 or later. Old: no photo, only seen before 2010. Doubtful: inactive in the 2016 stock list.',
        position: 'sidebar',
        readOnly: true,
      },
      label: 'Old website: hint',
      options: [
        { label: 'Likely', value: 'likely' },
        { label: 'Check', value: 'check' },
        { label: 'Old', value: 'old' },
        { label: 'Doubtful', value: 'doubtful' },
      ],
    },
    {
      name: 'legacyLastSeen',
      type: 'number',
      access: { read: loggedInOnly },
      admin: {
        condition: isLegacy,
        description: 'Latest year an old record shows it',
        position: 'sidebar',
        readOnly: true,
      },
      label: 'Old website: last seen',
    },
    {
      name: 'legacyNotes',
      type: 'textarea',
      access: { read: loggedInOnly },
      admin: {
        condition: isLegacy,
        description:
          'Everything the old website knew about this style: its stones and sizes, where it was seen, the text of the old catalogs, and what the import had to guess. Not shown on the website.',
        readOnly: true,
        rows: 14,
      },
      label: 'Old website: notes',
    },
    {
      // When the import last wrote this product: if it's still a draft that nobody has saved since,
      // running the import again may rebuild it from the old catalog
      name: 'legacyImportedAt',
      type: 'date',
      access: { read: loggedInOnly },
      admin: { hidden: true },
    },
  ],
  hooks: {
    afterChange: [revalidateVigorAfterChange, notifyAwozApi('products', 'organizations')],
    afterDelete: [revalidateVigorAfterDelete, notifyAwozApi('products', 'organizations')],
    beforeChange: [prepareManagedProduct],
  },
  labels: {
    plural: 'Products',
    singular: 'Product',
  },
  versions: {
    drafts: true,
  },
}
