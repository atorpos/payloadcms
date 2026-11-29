import type {
  CollectionBeforeChangeHook,
  CollectionConfig,
  PayloadRequest,
} from "payload";

import { ValidationError } from "payload";

import { publishedOrLoggedIn } from "../../access/publishedOrLoggedIn";
import { revalidateWebsiteCollection } from "../../hooks/revalidateWebsite";
import { personalWebsiteGroup, richTextField, seoField } from "../fields";
import { appPageKinds } from "../options";

type AppRef = { id: number | string } | number | string | null | undefined;

const appID = (app: AppRef) => (app && typeof app === "object" ? app.id : app);

/** The slugs of the apps of the given app pages, so the website can find their addresses */
const appSlugs = async ({
  docs,
  req,
}: {
  docs: { app?: unknown }[];
  req: PayloadRequest;
}) => {
  const ids = [
    ...new Set(docs.map((doc) => appID(doc.app as AppRef)).filter(Boolean)),
  ];

  if (ids.length === 0) {
    return { apps: [] };
  }

  const { docs: apps } = await req.payload.find({
    collection: "personal-apps",
    depth: 0,
    draft: false,
    overrideAccess: true,
    pagination: false,
    req,
    select: { slug: true },
    where: { id: { in: ids } },
  });

  return { apps: apps.map((app) => app.slug).filter(Boolean) };
};

const revalidate = revalidateWebsiteCollection({ extraBody: appSlugs });

/**
 * Rejects a slug that another page of the same app already uses. Runs for drafts too, which skip
 * field validation, so the editor sees the problem before publishing.
 */
const preventDuplicateSlugs: CollectionBeforeChangeHook = async ({
  data,
  originalDoc,
  req,
}) => {
  const slug = data.slug ?? originalDoc?.slug;
  const app = appID(data.app ?? originalDoc?.app);

  if (!slug || !app) {
    return data;
  }

  const { docs } = await req.payload.find({
    collection: "personal-app-pages",
    depth: 0,
    limit: 1,
    overrideAccess: true,
    pagination: false,
    req,
    select: { slug: true },
    where: {
      and: [
        { slug: { equals: slug } },
        { app: { equals: app } },
        ...(originalDoc?.id ? [{ id: { not_equals: originalDoc.id } }] : []),
      ],
    },
  });

  if (docs[0]) {
    throw new ValidationError(
      {
        collection: "personal-app-pages",
        errors: [
          {
            message: `Another page of this app already uses "${slug}".`,
            path: "slug",
          },
        ],
      },
      req.t,
    );
  }

  return data;
};

/**
 * Pages of an app's site on the personal website, at /<app>/<slug>: its Terms of Use, privacy
 * policy, launch story, support page… The website shows them with the app's name and icon above,
 * the app's menu, and structured data for search engines (an article for a story, a web page
 * otherwise).
 */
export const PersonalAppPages: CollectionConfig = {
  slug: "personal-app-pages",
  access: {
    read: publishedOrLoggedIn,
  },
  admin: {
    defaultColumns: ["title", "app", "kind", "_status", "updatedAt"],
    description:
      "Pages of an app’s site, at /<app>/<slug>, e.g. /hockolic/terms for the Terms of Use of Hockolic.",
    group: personalWebsiteGroup,
    listSearchableFields: ["title", "slug"],
    useAsTitle: "title",
  },
  defaultSort: "order",
  fields: [
    {
      name: "title",
      type: "text",
      required: true,
    },
    {
      name: "description",
      type: "textarea",
      admin: {
        description:
          "One or two sentences under the title, in search results and link previews.",
      },
      required: true,
    },
    {
      name: "heroImage",
      type: "upload",
      admin: { description: "Optional. A wide picture above the text." },
      filterOptions: { mimeType: { contains: "image" } },
      relationTo: "media",
    },
    richTextField({ name: "content", required: true }),
    seoField,
    {
      name: "app",
      type: "relationship",
      admin: { position: "sidebar" },
      relationTo: "personal-apps",
      required: true,
    },
    {
      name: "slug",
      type: "slug",
      admin: {
        description:
          "The page is at /<app>/<slug>, e.g. terms for /hockolic/terms.",
      },
      // One per app (see preventDuplicateSlugs and the index below), not one in all
      unique: false,
      useAsSlug: "title",
    },
    {
      name: "kind",
      type: "select",
      admin: {
        description:
          "How the website presents it, and what it tells search engines.",
        position: "sidebar",
      },
      defaultValue: "page",
      options: appPageKinds,
      required: true,
    },
    {
      name: "menuLabel",
      type: "text",
      admin: {
        description:
          "Shown in the app site’s menu, e.g. Terms. Empty: not in the menu.",
        position: "sidebar",
      },
    },
    {
      name: "order",
      type: "number",
      admin: {
        description: "Order in the menu, smallest first.",
        position: "sidebar",
      },
      defaultValue: 10,
    },
    {
      name: "publishedAt",
      type: "date",
      admin: {
        date: { displayFormat: "d MMM yyyy", pickerAppearance: "dayOnly" },
        description:
          "Shown on a story, e.g. the launch date. Empty: the day it’s first published.",
        position: "sidebar",
      },
      hooks: {
        beforeChange: [
          ({ siblingData, value }) =>
            value ||
            (siblingData._status === "published"
              ? new Date().toISOString()
              : value),
        ],
      },
    },
    {
      name: "effectiveDate",
      type: "date",
      admin: {
        condition: (data) => data?.kind === "terms" || data?.kind === "privacy",
        date: { displayFormat: "d MMM yyyy", pickerAppearance: "dayOnly" },
        description:
          "Shown as “Last updated” at the top. Change it when the text changes.",
        position: "sidebar",
      },
      label: "Last updated",
    },
  ],
  hooks: {
    afterChange: [revalidate.afterChange],
    afterDelete: [revalidate.afterDelete],
    beforeChange: [preventDuplicateSlugs, revalidate.beforeChange],
  },
  // Backstop for preventDuplicateSlugs: one slug per app
  indexes: [{ fields: ["app", "slug"], unique: true }],
  labels: {
    plural: "App pages",
    singular: "App page",
  },
  versions: {
    drafts: true,
  },
};
