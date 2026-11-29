/**
 * Adds the apps' sites in scripts/app-sites/<app>/ to the personal website, as drafts: the app's
 * site (App sites, at /<app>) with its icon, and its pages (App pages, at /<app>/<page>), e.g.
 * Hockolic's site, Terms of Use and launch story (README: "App sites").
 *
 *   pnpm payload run scripts/import-app-sites.ts --dry-run   # only show what would happen
 *   pnpm payload run scripts/import-app-sites.ts             # import
 *   pnpm payload run scripts/import-app-sites.ts --update    # also replace the text of what exists
 *
 * On the server, deploy/import-app-sites.sh runs this inside Docker.
 *
 * Each app's folder has:
 *   site.json      the App site's fields; `intro`, `steps[].text` and `privacy.content` in Markdown
 *   icon.png       the app icon, uploaded to Media (`icon` in site.json names it and its alt text)
 *   pages/*.md     its App pages: frontmatter (title, slug, description, kind, menuLabel, order,
 *                  effectiveDate, publishedAt) and the text in Markdown
 *
 * These are only the first versions: from then on, they're edited in the admin panel. Spots such
 * as **[ADD CONTACT EMAIL]** are listed here and are filled in there before publishing.
 *
 * What already exists (an app with the same slug, a page of that app with the same slug) is
 * skipped, so running it again is safe and keeps your edits. With --update, the text here is saved
 * as a new draft of it instead: the published version stays live until that draft is published,
 * and the earlier text stays under Versions. The icon is uploaded only while the app has none.
 */
/* eslint-disable no-console -- a command-line script */
import type { MongooseAdapter } from "@payloadcms/db-mongodb";
import type { SanitizedServerEditorConfig } from "@payloadcms/richtext-lexical";
import type { RichTextField } from "payload";

import {
  convertMarkdownToLexical,
  editorConfigFactory,
} from "@payloadcms/richtext-lexical";
import { readdir, readFile, stat } from "fs/promises";
import matter from "gray-matter";
import path from "path";
import { getPayload } from "payload";
import { fileURLToPath } from "url";

import type { PersonalApp, PersonalAppPage } from "../src/payload-types";

import config from "../src/payload.config";

const OPTIONS = ["--dry-run", "--update"];
const SITES_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "app-sites",
);
/** What to fill in before publishing, e.g. [ADD CONTACT EMAIL] */
const PLACEHOLDER = /\[ADD [A-Z ]+\]/g;

type SiteFile = {
  icon?: { alt: string; file: string };
  intro?: string;
  privacy?: { content?: string; title?: string };
  slug: string;
  steps?: { text: string; title: string }[];
} & Omit<
  PersonalApp,
  | "createdAt"
  | "icon"
  | "id"
  | "intro"
  | "privacy"
  | "slug"
  | "steps"
  | "updatedAt"
>;

type PageFrontmatter = Pick<
  PersonalAppPage,
  "description" | "kind" | "slug" | "title"
> & {
  effectiveDate?: Date | string;
  menuLabel?: string;
  order?: number;
  publishedAt?: Date | string;
};

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const update = args.includes("--update");
// A mistyped --dry-run must not run a real import
const unknownArgs = args.filter((arg) => !OPTIONS.includes(arg));

if (unknownArgs.length) {
  console.error(`Unknown option: ${unknownArgs.join(" ")}`);
  console.error(
    "Usage: pnpm payload run scripts/import-app-sites.ts [--dry-run] [--update]",
  );
  process.exit(1);
}

const payload = await getPayload({ config });

// On a new database, MongoDB is still creating collections and indexes in the background, and a
// write in a transaction meanwhile fails with "Transaction ... has been aborted". An index that
// can't be built, e.g. because an older one with the same name exists, doesn't stop the import.
const models = Object.values((payload.db as MongooseAdapter).connection.models);
const indexBuilds = await Promise.allSettled(
  models.map((model) => model.init()),
);

indexBuilds.forEach((result, index) => {
  if (result.status === "rejected") {
    console.warn(
      `Warning: MongoDB couldn't build an index in "${models[index]!.collection.name}" (README: "Troubleshooting"): ${result.reason instanceof Error ? result.reason.message : String(result.reason)}\n`,
    );
  }
});

// Imports don't tell the website: drafts aren't shown there
const context = { disableRevalidate: true };
// Every rich text of App sites and App pages uses the personal website's editor
const editorConfig = editorConfigFactory.fromField({
  field: payload.collections["personal-app-pages"].config.flattenedFields.find(
    (field) => field.name === "content",
  ) as RichTextField,
}) as SanitizedServerEditorConfig;
const toRichText = (markdown: string) =>
  convertMarkdownToLexical({ editorConfig, markdown });

const placeholdersIn = (text: string) => [...new Set(text.match(PLACEHOLDER))];
const toISODate = (value?: Date | string) =>
  value ? new Date(value).toISOString() : undefined;

const apps = (await readdir(SITES_DIR, { withFileTypes: true }))
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();
let added = 0;
let skipped = 0;
let updated = 0;
const reminders: string[] = [];

if (dryRun) {
  console.log("Dry run: nothing is saved.\n");
}

for (const folder of apps) {
  const dir = path.join(SITES_DIR, folder);
  const siteText = await readFile(path.join(dir, "site.json"), "utf8");
  const site = JSON.parse(siteText) as SiteFile;
  const { icon, intro, privacy, steps, ...fields } = site;

  console.log(`${site.name} (/${site.slug})`);

  const { docs } = await payload.find({
    collection: "personal-apps",
    depth: 0,
    draft: true,
    limit: 1,
    overrideAccess: true,
    pagination: false,
    where: { slug: { equals: site.slug } },
  });
  let app = docs[0];

  if (app && !update) {
    skipped++;
    console.log(
      `  skip    the app's site  [already exists; --update replaces its text]`,
    );
  } else {
    if (app) {
      updated++;
      console.log(`  update  the app's site  (as a new draft)`);
    } else {
      added++;
      console.log(`  add     the app's site`);
    }

    reminders.push(
      ...placeholdersIn(siteText).map((spot) => `${site.name}: ${spot}`),
    );

    if (!fields.appStoreId) {
      reminders.push(
        `${site.name}: App Store ID (App Store tab), without it the page has no download buttons`,
      );
    }

    if (!dryRun) {
      const iconID =
        app?.icon ?? (icon ? await uploadImage({ dir, ...icon }) : undefined);
      const data = {
        ...fields,
        _status: "draft" as const,
        ...(iconID && { icon: iconID }),
        ...(intro && { intro: toRichText(intro) }),
        ...(privacy && {
          privacy: {
            ...privacy,
            content: privacy.content ? toRichText(privacy.content) : null,
          },
        }),
        ...(steps && {
          steps: steps.map((step) => ({
            ...step,
            text: toRichText(step.text),
          })),
        }),
      } as unknown as Omit<PersonalApp, "createdAt" | "id" | "updatedAt">;

      app = app
        ? await payload.update({
            id: app.id,
            collection: "personal-apps",
            context,
            data,
            draft: true,
            overrideAccess: true,
          })
        : await payload.create({
            collection: "personal-apps",
            context,
            data,
            draft: true,
            overrideAccess: true,
          });
    }
  }

  const pagesDir = path.join(dir, "pages");
  const pageFiles = (await isDirectory(pagesDir))
    ? (await readdir(pagesDir)).filter((file) => file.endsWith(".md")).sort()
    : [];

  for (const file of pageFiles) {
    const source = await readFile(path.join(pagesDir, file), "utf8");
    const { content: markdown, data } = matter(source);
    const page = data as PageFrontmatter;

    const existing = app
      ? (
          await payload.find({
            collection: "personal-app-pages",
            depth: 0,
            draft: true,
            limit: 1,
            overrideAccess: true,
            pagination: false,
            where: {
              and: [
                { app: { equals: app.id } },
                { slug: { equals: page.slug } },
              ],
            },
          })
        ).docs[0]
      : undefined;

    if (existing && !update) {
      skipped++;
      console.log(
        `  skip    ${page.title}  [already exists; --update replaces its text]`,
      );
      continue;
    }

    if (existing) {
      updated++;
      console.log(`  update  ${page.title}  (as a new draft)`);
    } else {
      added++;
      console.log(`  add     ${page.title}  (/${site.slug}/${page.slug})`);
    }

    reminders.push(
      ...placeholdersIn(markdown).map((spot) => `${page.title}: ${spot}`),
    );

    if (dryRun || !app) {
      continue;
    }

    const pageData = {
      _status: "draft" as const,
      app: app.id,
      content: toRichText(markdown) as unknown as PersonalAppPage["content"],
      description: page.description,
      effectiveDate: toISODate(page.effectiveDate),
      kind: page.kind,
      menuLabel: page.menuLabel,
      order: page.order,
      publishedAt: toISODate(page.publishedAt),
      slug: page.slug,
      title: page.title,
    };

    if (existing) {
      await payload.update({
        id: existing.id,
        collection: "personal-app-pages",
        context,
        data: pageData,
        draft: true,
        overrideAccess: true,
      });
    } else {
      await payload.create({
        collection: "personal-app-pages",
        context,
        data: pageData,
        draft: true,
        overrideAccess: true,
      });
    }
  }

  console.log("");
}

console.log(
  `${dryRun ? "Would add" : "Added"} ${added} and ${dryRun ? "update" : "updated"} ${updated} as drafts, skipped ${skipped} that already exist.`,
);

if (reminders.length) {
  console.log(
    `\nFill in before publishing:\n${[...new Set(reminders)].map((spot) => `  - ${spot}`).join("\n")}`,
  );
}

if (added || updated) {
  console.log(
    `\nNext: in the admin panel, under Personal website → App sites and App pages, fill those in and press Publish on each.
Then they're on the website at /<app> and /<app>/<page>, e.g. /hockolic and /hockolic/terms.`,
  );
}

process.exit(0);

async function isDirectory(dir: string) {
  return stat(dir).then(
    (stats) => stats.isDirectory(),
    () => false,
  );
}

/** Uploads an image of the app's folder to Media, stored like uploads in the admin panel */
async function uploadImage({
  alt,
  dir,
  file,
}: {
  alt: string;
  dir: string;
  file: string;
}) {
  const data = await readFile(path.join(dir, file));
  const media = await payload.create({
    collection: "media",
    data: { alt },
    file: { name: file, data, mimetype: "image/png", size: data.length },
    overrideAccess: true,
  });

  return media.id;
}
