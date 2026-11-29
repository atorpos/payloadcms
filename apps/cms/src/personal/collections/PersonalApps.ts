import type { CollectionConfig, TextFieldSingleValidation } from "payload";

import { publishedOrLoggedIn } from "../../access/publishedOrLoggedIn";
import { revalidateWebsiteCollection } from "../../hooks/revalidateWebsite";
import {
  isLink,
  personalWebsiteGroup,
  richTextField,
  seoField,
} from "../fields";
import { appCategories, appSymbols } from "../options";

const revalidate = revalidateWebsiteCollection();

/** Addresses of the website that an app can't take */
const RESERVED_SLUGS = [
  "api",
  "blog",
  "flickr",
  "page",
  "photos",
  "projects",
  "tags",
];

const validateAppSlug: TextFieldSingleValidation = (value) =>
  value && RESERVED_SLUGS.includes(value)
    ? `"/${value}" is already a part of the website. Choose another slug.`
    : true;

const validateAppStoreId: TextFieldSingleValidation = (value) =>
  !value || /^\d{6,12}$/.test(value)
    ? true
    : "The number in the app’s App Store link, e.g. 6830228333 for apps.apple.com/app/id6830228333.";

const validateOptionalLink: TextFieldSingleValidation = (value) =>
  !value || isLink(value)
    ? true
    : "Use a page of the website such as /hockolic/terms, or a full URL.";

/**
 * An app's own little site on the personal website, e.g. /hockolic: what the app does, how it
 * works, its screenshots, Free and Pro, questions and answers, with the App Store link throughout.
 * Its pages (Terms of Use, the launch story…) are in App pages, at /<app>/<page>.
 *
 * The website (layouts/Product.jsx there) also turns it into structured data for search engines
 * (schema.org MobileApplication, FAQPage, offers) and lists it in /llms.txt for AI assistants.
 */
export const PersonalApps: CollectionConfig = {
  slug: "personal-apps",
  access: {
    read: publishedOrLoggedIn,
  },
  admin: {
    defaultColumns: ["name", "slug", "_status", "updatedAt"],
    description:
      "An app’s own site on the website, at /<slug>. Its Terms of Use, launch story and other pages are in App pages.",
    group: personalWebsiteGroup,
    listSearchableFields: ["name", "slug"],
    useAsTitle: "name",
  },
  defaultPopulate: {
    // What an app page receives about its app
    name: true,
    slug: true,
  },
  defaultSort: "name",
  fields: [
    {
      type: "tabs",
      tabs: [
        {
          fields: [
            {
              type: "row",
              fields: [
                {
                  name: "name",
                  type: "text",
                  admin: { description: "e.g. Hockolic" },
                  required: true,
                },
                {
                  name: "platforms",
                  type: "text",
                  admin: {
                    description:
                      "Shown small above the name, e.g. iPhone · iPad · App Clip",
                  },
                },
              ],
            },
            {
              name: "tagline",
              type: "textarea",
              admin: {
                description:
                  "The big sentence under the name: what the app is for, in a line or two.",
              },
              required: true,
            },
            richTextField({
              name: "intro",
              description: "A paragraph or two under the tagline.",
            }),
            {
              name: "icon",
              type: "upload",
              admin: {
                description: "The app icon, a square PNG (1024 × 1024).",
              },
              filterOptions: { mimeType: { contains: "image" } },
              relationTo: "media",
            },
            {
              name: "heroImage",
              type: "upload",
              admin: {
                description:
                  "Optional. Shown beside the name instead of the icon, e.g. the app on an iPhone.",
              },
              filterOptions: { mimeType: { contains: "image" } },
              relationTo: "media",
            },
          ],
          label: "Introduction",
        },
        {
          fields: [
            {
              type: "row",
              fields: [
                {
                  name: "appStoreId",
                  type: "text",
                  admin: {
                    description:
                      "The number in the app’s App Store link (App Store Connect → App Information → Apple ID). Without it, the page has no download buttons.",
                  },
                  label: "App Store ID",
                  validate: validateAppStoreId,
                },
                {
                  name: "category",
                  type: "select",
                  admin: { description: "For search engines" },
                  defaultValue: "UtilitiesApplication",
                  options: appCategories,
                },
              ],
            },
            {
              type: "row",
              fields: [
                {
                  name: "operatingSystem",
                  type: "text",
                  admin: {
                    description: "e.g. iOS 27.2 or later, iPadOS 27.2 or later",
                  },
                },
                {
                  name: "released",
                  type: "date",
                  admin: {
                    date: {
                      displayFormat: "d MMM yyyy",
                      pickerAppearance: "dayOnly",
                    },
                    description: "When the app came out on the App Store",
                  },
                },
              ],
            },
            {
              name: "languages",
              type: "text",
              admin: {
                description:
                  "Language codes, e.g. en, fr-CA. Press Enter after each one.",
              },
              hasMany: true,
            },
            {
              name: "priceNote",
              type: "text",
              admin: {
                description:
                  "One line under the download button, e.g. Free to download. Hockolic Pro is $2.99 a month or $24.99 a year.",
              },
            },
            {
              name: "offer",
              type: "group",
              admin: {
                description:
                  "Optional. A banner under the introduction, e.g. a launch offer. Leave the title empty to hide it.",
              },
              fields: [
                {
                  type: "row",
                  fields: [
                    { name: "title", type: "text" },
                    {
                      name: "label",
                      type: "text",
                      admin: { description: "The button text" },
                    },
                    {
                      name: "link",
                      type: "text",
                      admin: { description: "e.g. /hockolic/launch" },
                      validate: validateOptionalLink,
                    },
                  ],
                },
                { name: "text", type: "textarea" },
              ],
            },
          ],
          label: "App Store",
        },
        {
          fields: [
            {
              name: "featuresTitle",
              type: "text",
              defaultValue: "What it does",
            },
            {
              name: "features",
              type: "array",
              admin: {
                description:
                  "Tiles of three, each with an icon, a title and a sentence or two.",
                initCollapsed: true,
              },
              fields: [
                {
                  type: "row",
                  fields: [
                    { name: "title", type: "text", required: true },
                    {
                      name: "symbol",
                      type: "select",
                      defaultValue: "check",
                      options: appSymbols,
                    },
                  ],
                },
                { name: "text", type: "textarea", required: true },
              ],
              labels: { plural: "Features", singular: "Feature" },
            },
            {
              name: "screenshots",
              type: "array",
              admin: {
                description:
                  "Screenshots shown side by side, in order. Phone screenshots work best (portrait).",
                initCollapsed: true,
              },
              fields: [
                {
                  name: "image",
                  type: "upload",
                  filterOptions: { mimeType: { contains: "image" } },
                  relationTo: "media",
                  required: true,
                },
                { name: "caption", type: "text" },
              ],
              labels: { plural: "Screenshots", singular: "Screenshot" },
            },
            {
              name: "stepsTitle",
              type: "text",
              defaultValue: "How it works",
            },
            {
              name: "steps",
              type: "array",
              admin: {
                description: "Numbered steps, each with an optional picture.",
                initCollapsed: true,
              },
              fields: [
                { name: "title", type: "text", required: true },
                richTextField({ name: "text", required: true }),
                {
                  name: "image",
                  type: "upload",
                  filterOptions: { mimeType: { contains: "image" } },
                  relationTo: "media",
                },
              ],
              labels: { plural: "Steps", singular: "Step" },
            },
            {
              name: "privacy",
              type: "group",
              admin: {
                description:
                  "Optional. What the app keeps, where, and what it shares.",
              },
              fields: [
                { name: "title", type: "text", defaultValue: "Your data" },
                richTextField({ name: "content" }),
              ],
            },
          ],
          label: "Features",
        },
        {
          fields: [
            {
              name: "pricing",
              type: "group",
              fields: [
                { name: "title", type: "text", defaultValue: "Free and Pro" },
                { name: "intro", type: "textarea" },
                {
                  name: "plans",
                  type: "array",
                  admin: {
                    description:
                      "Cards side by side, e.g. the free app and the subscription.",
                  },
                  fields: [
                    {
                      type: "row",
                      fields: [
                        {
                          name: "name",
                          type: "text",
                          admin: { description: "e.g. Hockolic Pro" },
                          required: true,
                        },
                        {
                          name: "price",
                          type: "text",
                          admin: { description: "e.g. $2.99" },
                          required: true,
                        },
                        {
                          name: "period",
                          type: "text",
                          admin: { description: "e.g. / month" },
                        },
                      ],
                    },
                    {
                      name: "alternative",
                      type: "text",
                      admin: {
                        description:
                          "A second line under the price, e.g. or $24.99 a year",
                      },
                    },
                    {
                      name: "features",
                      type: "text",
                      admin: {
                        description:
                          "What it includes, one per line. Press Enter after each one.",
                      },
                      hasMany: true,
                    },
                    {
                      name: "note",
                      type: "text",
                      admin: { description: "Small text at the bottom" },
                    },
                    {
                      name: "highlighted",
                      type: "checkbox",
                      admin: {
                        description: "Outline this card in the accent color",
                      },
                    },
                  ],
                  labels: { plural: "Plans", singular: "Plan" },
                },
                {
                  name: "footnote",
                  type: "textarea",
                  admin: {
                    description:
                      "Under the cards, e.g. how the subscription renews",
                  },
                },
              ],
            },
            {
              name: "faqTitle",
              type: "text",
              defaultValue: "Questions and answers",
            },
            {
              name: "faq",
              type: "array",
              admin: {
                description:
                  "Also given to search engines as a FAQ, and to AI assistants in /llms.txt. Answers are plain text.",
                initCollapsed: true,
              },
              fields: [
                { name: "question", type: "text", required: true },
                { name: "answer", type: "textarea", required: true },
              ],
              label: "FAQ",
              labels: { plural: "Questions", singular: "Question" },
            },
            {
              name: "download",
              type: "group",
              admin: {
                description:
                  "The closing section, with the download button again.",
              },
              fields: [
                { name: "title", type: "text" },
                { name: "text", type: "textarea" },
              ],
            },
          ],
          label: "Pricing & FAQ",
        },
        {
          fields: [
            seoField,
            {
              name: "aiSummary",
              type: "textarea",
              admin: {
                description:
                  "A plain, factual summary for AI assistants and search engines: what the app is, who it’s for, what it does and what it costs. Shown in /llms.txt and the page’s structured data.",
              },
              label: "Summary for AI assistants",
            },
            {
              name: "keywords",
              type: "text",
              admin: {
                description:
                  "e.g. NHL salary cap, hockey pool. Press Enter after each one.",
              },
              hasMany: true,
            },
          ],
          label: "SEO & AI",
        },
      ],
    },
    {
      name: "slug",
      type: "slug",
      admin: {
        description:
          "The app’s site is at /<slug>, e.g. hockolic for /hockolic.",
      },
      useAsSlug: "name",
      validate: validateAppSlug,
    },
  ],
  hooks: {
    afterChange: [revalidate.afterChange],
    afterDelete: [revalidate.afterDelete],
    beforeChange: [revalidate.beforeChange],
  },
  labels: {
    plural: "App sites",
    singular: "App site",
  },
  versions: {
    drafts: true,
  },
};
