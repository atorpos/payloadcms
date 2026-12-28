# Payload CMS on EC2 (MongoDB on a separate EC2)

## Development planning and agent instructions

- [AGENTS.md](AGENTS.md) — permanent CMS engineering rules (in addition to the upstream root guide).
- [CLAUDE.md](CLAUDE.md) — Claude Code entry point; launch Claude from apps/cms.
- [ROADMAP.md](ROADMAP.md) — proposed priorities and approved work tracking.
- [CHANGELOG.md](CHANGELOG.md) — app-specific release history.
- [Architecture](docs/ARCHITECTURE.md) and [API guide](docs/API.md) — integration and ownership references.
- [Feature specifications](docs/features/README.md) — reusable template for substantial changes.


This folder is a deployable Payload app that runs **this branch's `packages/` source**. It's not
the npm release. The Docker build compiles `payload`, `@payloadcms/next`, `ui`, `db-mongodb`,
`richtext-lexical`, `storage-s3`, `transformer-sharp`, `translations` and `graphql` from `packages/`,
packs them into tarballs and installs the app against them. This is the same approach Payload's CI
uses to test templates.

```
                 Internet
                    │  80 / 443
        ┌───────────▼─────────────── EC2 #2: app server ─┐
        │  caddy (reverse proxy, automatic HTTPS)        │
        │    └─► cms (Next.js + Payload, port 3006)      │
        │          └─ /app/media  → docker volume "media"│
        └───────────┬────────────────────────────────────┘
                    │ 27017 (private VPC network only)
        ┌───────────▼─────────────── EC2 #1: database ───┐
        │  MongoDB (auth enabled)                        │
        └────────────────────────────────────────────────┘
```

| File                                       | Purpose                                                                                |
| ------------------------------------------ | -------------------------------------------------------------------------------------- |
| `src/payload.config.ts`                    | Payload config: MongoDB via `DATABASE_URL`, `SERVER_URL`, CORS/CSRF                    |
| `src/endpoints/health.ts`                  | `GET /api/health`: pings MongoDB (used by the Docker healthcheck)                      |
| `src/storage/s3.ts`                        | Optional S3 storage for uploads, turned on by `S3_BUCKET`                              |
| `src/collections/Media.ts`                 | Uploads, and the smaller copies made of each image (see "Image sizes")                 |
| `src/personal/`                            | Pages, settings and projects of the personal website (see "Personal website")          |
| `src/collections/Posts.ts`                 | Blog posts for the personal website (see "Personal website")                           |
| `scripts/import-personal-website.ts`       | Copies the personal website's current content into the CMS (see "Personal website")    |
| `src/collections/Pages.ts`, `src/sites.ts` | Pages for each website and app (see "Pages for several websites and apps")             |
| `src/collections/Profiles.ts`              | Profiles: bio, links, skills, work history, education                                  |
| `src/collections/Clients.ts`               | Private client records: contacts, business type, importance (see "Clients and events") |
| `src/collections/Events.ts`                | Private records of sales events and exhibitions worldwide                              |
| `scripts/import-events.ts`                 | Imports events from a JSON file (see "Importing events")                               |
| `src/maps/`, `src/hooks/locateEvent.ts`    | Finds each event's coordinates in Apple Maps (see "Event locations")                   |
| `scripts/locate-events.ts`                 | Looks up the coordinates of events saved earlier (see "Event locations")               |
| `src/endpoints/appEvents.ts`               | Upcoming events for the VgemsAI app (see "The VgemsAI app")                            |
| `src/endpoints/appProducts.ts`             | The catalog with prices, for the VgemsAI app (see "Products" under "The VgemsAI app")  |
| `src/endpoints/appEventDiscovery.ts`       | Trade shows Claude finds every week (see "Events found by Claude")                     |
| `src/endpoints/appMarketNews.ts`           | Weekly market articles awoz-api drafts in Vigor website → News (see "Market news")    |
| `src/collections/Companies.ts`, `…/EventExhibitors.ts`, `src/exhibitors/`, `src/endpoints/appExhibitorDiscovery.ts`, `src/endpoints/appCompanies.ts` | Companies exhibiting at events, from their official exhibitor lists (see "Exhibitors") |
| `src/collections/PushNotifications.ts`, `src/endpoints/appPushNotifications.ts` | Push notifications to the VgemsAI app (see "Push notifications") |
| `src/endpoints/appClients.ts`              | VgemsAI app signups as clients, and their Account screen (see "The VgemsAI app")       |
| `src/endpoints/appChat.ts`                 | Saves VgemsAI app chats, deletes app accounts' data (see "The VgemsAI app")            |
| `src/collections/ChatSessions.ts`, `…/ChatMessages.ts` | VgemsAI app conversations, deleted after 90 days (see "Chats")             |
| `src/collections/HockeyMembers.ts`, `src/endpoints/hockeyMembers.ts` | Profiles of the HockeyPoolCap app's accounts (see "The HockeyPoolCap app") |
| `src/collections/HockeyFantasyLeagues.ts`, `src/endpoints/hockeyFantasyLeague.ts`, `src/endpoints/hockeyFantasyPoints.ts` | The fantasy league each of those accounts sets up in the app: its teams, theirs marked as theirs, and each team's points counted every night |
| `src/collections/HockeyFantasyTeams.ts`, `src/endpoints/hockeyFantasyTeams.ts` | Their fantasy teams from before the app had leagues |
| `src/collections/HockeyPushNotifications.ts`, `src/endpoints/hockeyPushNotifications.ts` | Push notifications to the HockeyPoolCap app (see "Push notifications to the HockeyPoolCap app") |
| `src/components/NhlData`, `src/nhl`, `src/endpoints/nhlData.ts`, `src/endpoints/nhlTrades.ts` | The NHL Data screens: the HockeyPoolCap API's teams, players, stats and trades, read and changed there (see "NHL data", "NHL trades and their articles") |
| `src/components/HockeyAccounts`, `src/hockeyAccounts`, `src/endpoints/hockeyAccounts.ts` | The HockeyPoolCap Accounts screens: the Hockolic app's accounts, read and changed in the API (see "HockeyPoolCap accounts") |
| `src/app/(frontend)/ios-app/`, `scripts/import-legal-pages.ts` | Privacy Policy and Terms of Use of the app and the Vigor website (see "Privacy policy and terms of use") |
| `src/vigor/`, `src/locales.ts`             | Content of the Vigor website in four languages (see "Vigor website")                   |
| `scripts/import-vigor.ts`                  | Copies the Vigor website's current content into the CMS (see "Vigor website")          |
| `scripts/import-legacy-catalog.ts`         | Old website's products in as drafts (see "Products from the old website")              |
| `scripts/publish-legacy-products.ts`       | Publishes them in every language (see "Products from the old website")                 |
| `scripts/import-app-page.ts`, `scripts/app-page/` | The first version of the Vigor website's VgemsAI app page (see "VgemsAI app page") |
| `src/collections/OfferCodes.ts`, `src/offerCodes/`, `scripts/import-offer-codes.ts` | One-time-use App Store offer codes that the personal website hands out (see "App Store offer codes") |
| `src/timezones.ts`, `src/zonedTime.ts`     | Time zones offered for event dates, and days at midnight in a time zone                |
| `src/proxy.ts`, `src/twoFactor/`           | Two-factor authentication for every login (see "Two-factor authentication")            |
| `src/passkeys/`, `src/components/Passkey*` | Signing in with a passkey instead of the password and code (see "Passkeys")            |
| `src/email/smtp.ts`                        | Sends emails such as "forgot password" over SMTP, e.g. Amazon SES (see "Email")        |
| `src/hooks/revalidateWebsite.ts`           | Tells the personal website to refresh its pages when its content changes               |
| `Dockerfile`                               | Multi-stage build from the repo root → small standalone image                          |
| `docker-compose.yml`, `Caddyfile`          | Production stack on the app EC2                                                        |
| `.env.example`                             | Every setting the server needs                                                         |
| `deploy/setup-app-server.sh`               | One-time bootstrap of a fresh EC2 (Docker, swap, clone)                                |
| `deploy/check-db.sh`                       | Checks that the app EC2 can reach and write to MongoDB                                 |
| `deploy/deploy.sh`                         | Build + (re)start + wait until healthy                                                 |
| `deploy/import-events.sh`                  | Runs the events import on the server                                                   |
| `deploy/locate-events.sh`                  | Looks up the coordinates of events on the server                                       |
| `deploy/import-personal-website.sh`        | Runs the personal website import on the server                                         |
| `deploy/import-vigor.sh`                   | Runs the Vigor website import on the server                                            |
| `deploy/import-legacy-catalog.sh`          | Runs the import of the old website's products on the server                            |
| `deploy/publish-legacy-products.sh`        | Publishes the imported products on the server                                          |
| `deploy/import-app-page.sh`                | Adds the VgemsAI app page's first version on the server                                |
| `deploy/import-legal-pages.sh`             | Adds the Privacy Policy and Terms of Use on the server                                 |
| `deploy/import-offer-codes.sh`             | Adds App Store offer codes from Apple's CSV on the server                              |
| `deploy/mongodb/create-payload-user.js`    | Creates the MongoDB user for Payload (run on the DB EC2)                               |
| `scripts/pack-local-packages.mjs`          | Packs `packages/*` into tarballs for the app (used by the Dockerfile)                  |

---

## 1. AWS networking (security groups)

Put both instances in the **same VPC** and connect through the database's **private IP**.

| Security group | Inbound rule                  | Source                                          |
| -------------- | ----------------------------- | ----------------------------------------------- |
| `cms-app-sg`   | TCP 80, TCP 443 (and UDP 443) | `0.0.0.0/0` (and `::/0` for IPv6)               |
| `cms-app-sg`   | TCP 22                        | your IP only                                    |
| `mongodb-sg`   | TCP 27017                     | **the security group `cms-app-sg`** (not an IP) |
| `mongodb-sg`   | TCP 22                        | your IP only                                    |

Never open 27017 to `0.0.0.0/0`.

App instance size: the Docker build compiles the admin panel and needs about 6 GB of memory.
Use **t3.large / t4g.large (8 GB)** or bigger. The setup script adds 8 GB of swap, so a
4 GB instance also works, but builds will be slower. Give it at least **30 GB** of disk.

## 2. Prepare MongoDB (EC2 #1)

SSH into the MongoDB server.

**a) Make sure authentication is enabled.** If `mongosh` connects without credentials and
`show dbs` works, auth is off. Create an admin first while auth is still off:

```bash
mongosh --eval 'db.getSiblingDB("admin").createUser({ user: "admin", pwd: passwordPrompt(), roles: ["root"] })'
```

**b) Edit `/etc/mongod.conf`** so MongoDB listens on its private IP and requires auth:

```yaml
net:
  port: 27017
  bindIp: 127.0.0.1,10.0.1.23 # <- this server's PRIVATE IP (hostname -I)
security:
  authorization: enabled
```

```bash
sudo systemctl restart mongod
```

**c) Create the Payload user** (copy `deploy/mongodb/create-payload-user.js` to the server):

```bash
PAYLOAD_DB_PASSWORD='choose-a-strong-password' \
  mongosh -u admin -p --authenticationDatabase admin create-payload-user.js
```

The user only gets `readWrite` on the `payload` database.

> Payload also runs on a standalone (non-replica-set) MongoDB. Transactions are turned off
> automatically in that case. If you later convert it to a replica set, add
> `&replicaSet=<name>` to `DATABASE_URL` and Payload will use transactions.

## 3. Bootstrap the app server (EC2 #2, once)

Works on **Amazon Linux 2023** and **Ubuntu 22.04/24.04**, x86_64 or ARM (Graviton):

```bash
curl -fsSL https://raw.githubusercontent.com/atorpos/payloadcms/op-uat-mongodb/apps/cms/deploy/setup-app-server.sh -o setup.sh
sudo bash setup.sh                      # or: sudo bash setup.sh <repo-url> <branch>
exit                                    # log out and back in so docker works without sudo
```

It installs Docker (with Compose and Buildx), git and 8 GB of swap, then clones the repo to
`~/payloadcms` and creates `apps/cms/.env` from the example. If the repo is private, clone it
yourself first with a deploy key or token; the script skips cloning when `~/payloadcms` exists.

## 4. Configure `.env`

```bash
cd ~/payloadcms/apps/cms
nano .env
```

| Variable                                                    | Value                                                                                                          |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                              | `mongodb://payload:<password>@<mongo-private-ip>:27017/payload?authSource=admin`                               |
| `PAYLOAD_SECRET`                                            | output of `openssl rand -hex 32`. Keep it stable; changing it logs everyone out                                |
| `SERVER_URL`                                                | exactly what you type in the browser, no trailing slash: `http://<ec2-public-ip>` or `https://cms.example.com` |
| `SITE_ADDRESS`                                              | `:80` for plain HTTP on the IP, or `cms.example.com` for automatic HTTPS                                       |
| `CORS_ORIGINS`                                              | optional, comma-separated frontend origins that call the API with cookies                                      |
| `WEBSITE_URL`, `WEBSITE_REVALIDATE_SECRET`                  | optional, refresh the personal website as soon as its content changes (see "Personal website")                 |
| `VIGOR_WEBSITE_URL`, `VIGOR_WEBSITE_REVALIDATE_SECRET`      | optional, refresh the Vigor website as soon as its content changes (see "Vigor website")                       |
| `OPENAI_API_KEY`, `OPENAI_MODEL`                            | optional, write the title, alt text, description and tags of photos with AI (see "Photos")                     |
| `APPLE_MAPS_*`                                              | optional, team ID, key ID and private key to put events on the map with Apple Maps (see "Event locations")     |
| `SMTP_*`, `EMAIL_FROM_ADDRESS`, `EMAIL_FROM_NAME`           | optional, send "forgot password" emails, e.g. through Amazon SES (see "Email")                                 |
| `AWOZ_API_URL`                                              | optional but recommended, awoz-api's address, e.g. `https://api.example.com`: the app shows what you change within seconds (see "What the app shows") |
| `MARKET_NEWS_IMAGE_HOSTS`                                   | optional, where market news photos may be downloaded from, comma-separated; `upload.wikimedia.org` by default (see "Market news") |

URL-encode special characters in the MongoDB password: `@` → `%40`, `:` → `%3A`, `/` → `%2F`,
`#` → `%23`, `?` → `%3F`.

Then verify the connection:

```bash
./deploy/check-db.sh
# ping ok: true / database: payload / authenticated as: [...] / write access: ok
```

## 5. Deploy

```bash
./deploy/deploy.sh
```

The first build takes about 5–10 minutes (it compiles the Payload packages). Later builds reuse
Docker's cache: when only the app changes (e.g. `apps/cms/src`), the package build is skipped and a
redeploy takes a minute or two. Changes under `packages/` rebuild the packages. When the script
prints `CMS is healthy`, open `SERVER_URL/admin` and create the first admin user.

## 6. Domain + HTTPS

1. Create a DNS `A` record `cms.example.com` → the app EC2's **Elastic IP**. Allocate one so
   the address survives instance stop/start.
2. In `.env` set `SITE_ADDRESS=cms.example.com` and `SERVER_URL=https://cms.example.com`.
3. `./deploy/deploy.sh`. Caddy obtains and renews the Let's Encrypt certificate by itself.

With an `https://` `SERVER_URL`, the auth cookie is marked `Secure` automatically.

## Day-to-day operations

```bash
cd ~/payloadcms/apps/cms
./deploy/deploy.sh --pull          # update to the latest commit of the branch and redeploy
docker compose ps                  # status (cms should be "healthy")
docker compose logs -f cms         # application logs
docker compose restart cms         # restart without rebuilding
curl -s localhost/api/health       # {"database":"up","status":"ok"}
```

**Backups**

`deploy/backup.sh` backs up the database (`DATABASE_URL`, wherever MongoDB runs) and, while uploads are stored on this
server rather than in S3, the media. It checks that each backup can be read and deletes those older than 14 days. Run
it once by hand on the app server, then nightly from cron (`crontab -e`):

```bash
./deploy/backup.sh
```

```
15 4 * * * $HOME/payloadcms/apps/cms/deploy/backup.sh >> $HOME/backups/cms.log 2>&1
```

- `BACKUP_S3_URI` in `.env` also copies each one to a private S3 bucket (needs the AWS CLI and permission to write
  there). Without it, losing the server loses its backups.
- `./deploy/backup.sh --restore` prints the commands that restore one. Try them on a spare database now and then.
- With S3 storage for uploads, turn on the bucket's versioning: the script leaves those files out.

## Image sizes

Every image uploaded to Media (JPEG, PNG, WebP, AVIF, GIF, TIFF) is stored as is, plus three smaller
copies whose longer side (width or height) is at most:

| Name      | Longer side | Example: 4000×3000 photo | Example: 3000×4000 photo |
| --------- | ----------- | ------------------------ | ------------------------ |
| `max1440` | 1440 px     | 1440×1080                | 1080×1440                |
| `max720`  | 720 px      | 720×540                  | 540×720                  |
| `max640`  | 640 px      | 640×480                  | 480×640                  |

The proportions never change, phone photos are turned upright first, and an image that is already
smaller keeps its own size rather than being enlarged. The copies drop the photo's metadata (such as
GPS location); the original keeps it. Other files (PDF, SVG, …) are stored without copies.

The copies are saved next to the original (in S3 when it's on) and deleted or replaced with it.
Each read returns them under `variants`, with the full-size file in `url`, `width` and `height`:

```json
{
  "url": "https://cdn.example.com/media/…",
  "width": 4000,
  "height": 3000,
  "variants": {
    "max1440": { "url": "https://cdn.example.com/media/…", "width": 1440, "height": 1080 },
    "max720": { "url": "https://cdn.example.com/media/…", "width": 720, "height": 540 },
    "max640": { "url": "https://cdn.example.com/media/…", "width": 640, "height": 480 }
  }
}
```

Images uploaded before this was added have no copies; replace the file in the admin panel to make
them. To change the sizes, edit `mediaVariants` in `src/collections/Media.ts`.

## Uploads in S3

By default, uploads are saved on the app server. Set `S3_BUCKET` to store them in S3 instead:

1. You upload a file in the admin panel (or `POST /api/media`).
2. Payload writes it to `s3://<S3_BUCKET>/<S3_PREFIX>/<filename>`.
3. The media document in MongoDB records `filename`, `prefix` (the S3 folder), `mimeType`,
   `filesize`, `width`/`height` and `url`.
4. Every read (REST, GraphQL, Local API) returns `url` as the public S3 or CloudFront address
   (`<S3_PUBLIC_URL>/<prefix>/<filename>`). Frontends load the file straight from there,
   not through Payload.
5. Deleting the document deletes the object in S3. Replacing the file replaces the object.

### a) Create the bucket

Create it in the same region as the EC2. Keep **Object Ownership = Bucket owner enforced**
(the default; ACLs off).

To make files public, pick **one** option:

- **Simple: public bucket policy.** Under _Block public access_, untick only the two
  _"...bucket policies"_ options, then add this bucket policy. It makes only the `media/`
  folder readable:

  ```json
  {
    "Version": "2012-10-17",
    "Statement": [
      {
        "Sid": "PublicReadMedia",
        "Effect": "Allow",
        "Principal": "*",
        "Action": "s3:GetObject",
        "Resource": "arn:aws:s3:::YOUR-BUCKET/media/*"
      }
    ]
  }
  ```

- **Recommended for production: CloudFront.** Keep the bucket fully private, create a
  CloudFront distribution with an _Origin Access Control_ to the bucket, and set
  `S3_PUBLIC_URL=https://<distribution>.cloudfront.net` (or your CDN domain). You get HTTPS on
  your own domain, caching, and no public bucket.

### b) Give the app EC2 access (IAM role, no keys in `.env`)

Create an IAM role for EC2 with this policy and attach it to the **app** instance
(_Actions → Security → Modify IAM role_):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:PutObject", "s3:GetObject", "s3:DeleteObject", "s3:AbortMultipartUpload"],
      "Resource": "arn:aws:s3:::YOUR-BUCKET/media/*"
    },
    {
      "Effect": "Allow",
      "Action": "s3:ListBucket",
      "Resource": "arn:aws:s3:::YOUR-BUCKET",
      "Condition": { "StringLike": { "s3:prefix": "media/*" } }
    }
  ]
}
```

Docker containers can only read the instance role when the metadata hop limit is **2**. Many
AMIs, including Ubuntu, default to 1. Run this once from any machine with the AWS CLI:

```bash
aws ec2 modify-instance-metadata-options --instance-id <app-instance-id> \
  --http-tokens required --http-put-response-hop-limit 2 --http-endpoint enabled
```

Without a role, you can instead put an IAM user's `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY`
in `.env`.

### c) Configure and redeploy

```bash
# apps/cms/.env
S3_BUCKET=your-bucket
S3_REGION=ap-southeast-1
S3_PREFIX=media
S3_PUBLIC_URL=            # empty = https://your-bucket.s3.ap-southeast-1.amazonaws.com
```

```bash
./deploy/deploy.sh
```

Upload an image in the admin panel. `GET /api/media` should now return `"url": "https://…"`
pointing at S3, and the file should be in the bucket under `media/`. Photos of the personal website go to
`media/photos/` (`S3_PHOTOS_PREFIX` to change it).

### d) Files uploaded before switching

Older uploads are still in the local `media` volume. Copy them to the bucket and record their
folder, so their URLs keep working:

```bash
# on the app EC2 (uses the instance role)
docker run --rm -v payload-cms_media:/media amazon/aws-cli s3 sync /media s3://YOUR-BUCKET/media/
# on the MongoDB EC2 (use your own container name and admin credentials)
docker exec -it mongo mongosh -u admin -p --authenticationDatabase admin payload \
  --eval 'db.media.updateMany({ prefix: { $in: [null, ""] } }, { $set: { prefix: "media" } })'
```

S3-compatible storage (Cloudflare R2, MinIO, …) works too. Set `S3_ENDPOINT`, and for MinIO
also `S3_FORCE_PATH_STYLE=true`.

## Personal website

Everything under **Personal website** in the admin panel is the content of the personal website
([atorpos/personalwebsite](https://github.com/atorpos/personalwebsite), setup in its `docs/payload-cms.md`), together
with its pages in **Pages**. The code is in `src/personal/` and `src/collections/Posts.ts`. The website reads published
content without logging in; drafts are only visible to logged-in users.

| In the admin panel | On the website                                                                                              |
| ------------------ | ----------------------------------------------------------------------------------------------------------- |
| Posts              | The blog: `/blog/<slug>`, the post lists, tag pages, featured posts on the home page, the RSS feed          |
| Projects           | The cards on `/projects` and a page per project at `/projects/<slug>`                                       |
| Photos             | The photo portfolio: a page per photo at `/photos/<album>/<slug>`, tag pages at `/photos/tags/<tag>`        |
| Photo albums       | The albums ("catalogs") on `/photos`, each at `/photos/<slug>`                                              |
| Site settings      | Site name, browser tab titles, default description, X handle, main menu and social links                    |
| Home page          | `/`: name, job titles, introduction, button (e.g. your resume), key figures, featured posts, logos          |
| About page         | `/about`: photo, numbered sections, call to action, skill sets with levels and icons, employment, education |
| Services page      | `/services`: introduction, button and a tile per service                                                    |
| Projects page      | The texts of `/projects` and the GitHub repositories shown there                                            |
| Photos page        | The texts of `/photos`                                                                                      |
| Blog page          | The texts of `/blog`                                                                                        |
| Contact page       | The texts of `/contact` and the contact details next to the form                                            |
| Pages              | Pages whose **Sites** include **Personal website**, at `/<slug>`, e.g. `/privacy-policy`                    |
| App sites          | An app's own site, at `/<slug>`, e.g. `/hockolic` (see "App sites" below)                                   |
| App pages          | The pages of an app's site, at `/<app>/<slug>`, e.g. `/hockolic/terms` and `/hockolic/launch`               |

**Pages and Site settings** have no drafts (with MongoDB, Payload gives every global with drafts an index with the same
name, so all but one of them fail to build): **Save** puts the change live, and the **Versions** tab can restore an
earlier save. Until a page or Site settings is saved for the first time, the website keeps showing its own Markdown
file or `theme.config.js`, so pages can move to the CMS one at a time.

**Posts, projects, app sites, app pages, photos and photo albums** have drafts: **Save Draft** keeps changes private, **Publish** makes them
public.

- **Icons** (skills, services, "Expert In" logos, project logos) must be SVG files; only those can be chosen. The
  website puts them inline so they take the theme's colors.
- **Buttons** link to a page of the website (`/contact`), a full URL, or an uploaded file such as a resume.
- **Menu icons, social platforms and contact detail types** are in `src/personal/options.ts`. The website maps each
  value to an icon (`components/SiteIcons.jsx`): when you add one, add it there too.

### Copying the website's content into the CMS (once)

`deploy/import-personal-website.sh` reads the website repo the way the website does (`theme.config.js`, the pages in
`content/` and the projects in `content/projects`), uploads its images and icons to Media and saves everything;
projects are published. On the app server:

```bash
cd ~/payloadcms/apps/cms
./deploy/import-personal-website.sh https://github.com/atorpos/personalwebsite --dry-run   # preview, nothing is saved
./deploy/import-personal-website.sh https://github.com/atorpos/personalwebsite
```

- The repo is cloned from its default branch; use `<url>#<branch>` for another branch, or the path of a checkout on
  the server. A private repo needs a URL with access, e.g. `https://<token>@github.com/...`.
- Pages and Site settings that were already saved in the CMS, projects with the same slug and files already in Media
  are skipped, so running it again is safe and keeps your edits.
- The output ends with what to check in the admin panel, e.g. a project logo that isn't an SVG.
- Blog posts aren't copied; the website keeps showing its Markdown posts next to the CMS's.

Locally, run `pnpm payload run scripts/import-personal-website.ts <website-folder> [--dry-run]` in this folder instead.

### App sites

An app gets a small site of its own on the personal website: **App sites** has its main page (`/hockolic`), **App
pages** the pages under it (`/hockolic/terms`, `/hockolic/launch`). The website shows them in its `Product` and
`AppDocument` layouts, with the App Store's Smart App Banner, structured data for search engines (MobileApplication
with its offers, FAQPage, an Article for a story, breadcrumbs), `/sitemap-apps.xml`, and `/llms.txt` for AI assistants.

| App site tab   | What it is                                                                                                   |
| -------------- | ------------------------------------------------------------------------------------------------------------ |
| Introduction   | Name, platforms, tagline, intro, icon (a square PNG) and an optional picture beside the name                 |
| App Store      | App Store ID (the download buttons), category, OS, release date, languages, a price line, an optional banner |
| Features       | Feature tiles with icons, screenshots, numbered steps with pictures, and a "Your data" section               |
| Pricing & FAQ  | Plan cards (e.g. Free and Pro, one highlighted), questions and answers, and the closing download section     |
| SEO & AI       | Search title, description and preview image, a plain summary for AI assistants, keywords                     |

An **App page** belongs to an app and has a **Kind**: *Terms of Use* and *Privacy policy* show **Last updated** and a
table of contents, *Story* shows its date and is an article for search engines. A **Menu label** puts it in the app
site's menu, in **Order**. Its slug is unique within its app, so every app can have its own `terms`.

The first version of Hockolic's site, Terms of Use, Privacy Policy, Support page and launch story is in `scripts/app-sites/hockolic/`. To add it, as
drafts, on the app server:

```bash
cd ~/payloadcms/apps/cms
./deploy/import-app-sites.sh --dry-run   # preview, nothing is saved
./deploy/import-app-sites.sh
```

It lists what to fill in before publishing (the App Store ID, and in the Terms of Use, the Privacy Policy and Support
your legal name, contact email, mailing address and governing law). Fill those in under **Personal website → App sites / App
pages**, then **Publish** the site and each page. What exists already is skipped; `--update` saves the text here as new
drafts instead. Another app: add a folder like `hockolic/` (`site.json`, `icon.png`, `pages/*.md`).

### Posts

| Field        | On the website                                                                                      |
| ------------ | --------------------------------------------------------------------------------------------------- |
| Title        | Post title                                                                                          |
| Description  | Text on post cards, in search results and in the RSS feed                                           |
| Images       | The first one is the cover on post cards; all of them form the gallery at the top of the post       |
| Content      | The post: headings, lists, quotes, links (to URLs, posts or projects), images, code, YouTube videos |
| Slug         | The URL, `/blog/<slug>`. Generated from the title once and kept when the title changes              |
| Published At | The post date. Filled in when the post is first published                                           |
| Featured     | Lists the post under "Featured" on the home page                                                    |
| Tags         | Tag chips. A tag links to `/tags/<tag>` when the website has `content/tags/<tag>.md`                |
| SEO          | Optional title and description for search engines and link previews                                 |

### Photos

1. Create an album in **Photo albums** (e.g. "Street", "Japan 2025") and publish it.
2. In **Photos**, click **Bulk Upload** and drop in your photos (JPEG, PNG or WebP, up to 50 MB each). To set the
   album of all of them at once, click **Edit all**, choose **Album**, pick the album and click **Apply Changes**.
3. With `OPENAI_API_KEY` set, uploading fills in each photo's empty title, alt text, description and tags (a few
   seconds per photo). Review them, then **Publish** (or **Save draft** to publish later).

Each photo is one upload, stored like Media (in S3 when it's on, under `<S3_PREFIX>/photos/`, so the bucket policy and
IAM role for Media cover it). On upload the CMS:

- reads the capture date, camera, lens and settings from the file's EXIF data into **Taken on** and **Camera**
- stores the photo turned upright, at most 4096 px on its longer side, and **without its metadata**: the GPS location
  that most phones record would otherwise be public with the file
- makes copies whose longer side is at most 480, 960, 1600 and 2560 px (`photoVariants` in
  `src/personal/collections/PersonalPhotos.ts`); the website picks the size that fits the screen

| Field       | On the website                                                                                    |
| ----------- | ------------------------------------------------------------------------------------------------- |
| Title       | The photo's heading, browser tab title and name in search results                                 |
| Alt text    | What the photo shows, for screen readers and image search; not shown on the page                  |
| Description | The text below the photo, its search result snippet and link preview text                         |
| Location    | Shown with the photo, e.g. "Kyoto, Japan". AI uses it too; the CMS never reads the GPS location   |
| Camera      | Camera, lens and settings below the photo                                                         |
| Album       | The album it's in (required); its page is `/photos/<album>/<slug>`                                |
| Tags        | Links to `/photos/tags/<tag>`, the photos of every album with that tag; also filters on the album |
| Slug        | Generated from the title once and kept when the title changes                                     |
| Taken on    | The date below the photo                                                                          |
| Featured    | Shown on `/photos`. Without any featured photos, `/photos` shows the 12 latest                    |

**Order:** drag photos (in **Photos**) and albums (in **Photo albums**) into the order the website shows them in.
Moving a photo to another album changes its address; its old address redirects to the new one.

**AI texts** come from the OpenAI API (`src/personal/photos/describePhoto.ts`): the CMS sends a 1024 px copy of the
photo with the album, the location and the tags already in use, so new photos get the same tags. It only fills empty
fields, and an upload never fails because of it: when OpenAI is unreachable or answers with an error, the photo is saved
with the file name as its title, and `docker compose logs cms` says `Could not write the texts of <file> with AI`.
**Generate with AI** in a photo's sidebar writes new texts for a saved photo into the form, unsaved, so you can review
them first. `OPENAI_MODEL` picks another model that understands images (default `gpt-5-mini`, a small and inexpensive
one). After setting or changing these, run `./deploy/deploy.sh`.

### Refreshing the website

The website refreshes its pages from the CMS about once a minute. To update it the moment you save a page or Site
settings, or publish, edit, unpublish or delete a post, project, photo, album or page, give both sides the same secret
(`openssl rand -hex 32`):

1. Website: set `REVALIDATE_SECRET=<secret>` and redeploy it.
2. CMS `.env`: set `WEBSITE_URL=https://<your-website>` and `WEBSITE_REVALIDATE_SECRET=<secret>`, then run
   `./deploy/deploy.sh`.

After a change, `docker compose logs cms` shows `Revalidated website` with the refreshed pages, or
`Could not revalidate` with the reason. Saving Site settings refreshes every page.

The website reads the API from its own server, so it doesn't need to be in `CORS_ORIGINS`. With uploads in
S3, set `PAYLOAD_MEDIA_URL` on the website to `S3_PUBLIC_URL` (or `https://<bucket>.s3.<region>.amazonaws.com`
when that is empty) so it is allowed to load the images.

## App Store offer codes

**App Store → Offer codes** holds one-time-use App Store offer codes, such as the 500 LockinMinder launch codes.
The personal website's redeem link, `https://www.altawoz.com/lockinminder/redeem`, gives each visitor the next
available code, marks it **Given out** and sends them to Apple's redeem page, which installs the app with the
offer. The code is in `src/collections/OfferCodes.ts` and `src/offerCodes/`.

```
 Visitor ─► website: /lockinminder/redeem ─ taps "Get LockinMinder Pro free" ─► website: /api/lockinminder/redeem
                                                                                  │ POST /api/offer-codes/claim
                                                                                  ▼ (X-API-Key)
                                                            CMS: the next available code becomes "Given out"
 Visitor ◄─ App Store: https://apps.apple.com/redeem?...&code=<code> ◄────────────┘
```

Opening the link gives nothing away: only the button does, so link previews (iMessage, Slack, LinkedIn) and email
link scanners don't use up codes. A visitor who taps again gets the same code back (the website remembers it in a
cookie), and one network (IP address, or IPv6 /64) gets at most 10 codes in 24 hours
(`OFFER_CODES_PER_NETWORK_PER_DAY`). The CMS keeps only a keyed hash of that network, never the IP address.

### Setting it up (once)

1. Generate a key: `openssl rand -hex 32`.
2. CMS `.env`: `OFFER_CODES_API_KEY=<key>`, then `./deploy/deploy.sh`.
3. Website: set `OFFER_CODES_API_KEY=<key>` (next to its `PAYLOAD_URL`) and redeploy it.

Until both have the key, the redeem page still works but says that codes aren't available, with a plain App Store
button, and the CMS answers 404 on the offer code endpoints.

### Importing codes

App Store Connect exports the codes as a CSV with one `code,redeem link` per line. Copy it to the app server and
import it there; **never commit it**, since every code in it is a free unlock.

```bash
scp OfferCodeOneTimeUseCodes_*.csv <user>@<app-server>:~/offer-codes.csv

cd ~/payloadcms/apps/cms
./deploy/import-offer-codes.sh ~/offer-codes.csv --dry-run                         # checks every line, saves nothing
./deploy/import-offer-codes.sh ~/offer-codes.csv --batch "Launch, November 2026"   # imports
rm ~/offer-codes.csv
```

- Every line is checked first. A line that isn't a code, or a redeem link of another app (its `id` isn't the app's
  Apple ID, `6830228333` for LockinMinder), stops the import before anything is saved.
- Codes already in the CMS are skipped, so running it again, or importing a file that overlaps an earlier one, is
  safe and never makes a given-out code available again.
- `--expires YYYY-MM-DD`: the expiry date App Store Connect shows for the codes. They aren't given out from that
  day on. It can also be set per code in the admin panel.
- `--app <app>` for codes of another app, once it is in `offerCodeApps` (`src/offerCodes/offerCodes.ts`).

Locally, run `pnpm payload run scripts/import-offer-codes.ts <file.csv> [options]` in this folder instead.

### Tracking codes

Above the list, **Offer codes** shows per app how many codes are available, how many were given out (and how many
in the last 24 hours), and how many are disabled or expired. The list starts with the codes given out most recently.

| Status    | Meaning                                                                        |
| --------- | ------------------------------------------------------------------------------ |
| Available | Not given out yet; the redeem link hands these out                             |
| Given out | A visitor received it (**Given out** says when, **Given out through** how)     |
| Disabled  | Never given out, e.g. a code you want to keep back                             |

Apple doesn't tell the CMS whether a code was actually redeemed, so **Given out** means that someone received it.

- **Give a code by hand** (e.g. to a reviewer): open an available code, copy its **Redeem link**, set the status to
  **Given out** and save. The time and "By hand" are filled in; add who you gave it to under **Note**.
- **Hand a code out again**, e.g. one that someone never used: set it back to **Available**.
- **Filter** the list by status or batch with **Filters**, and search it by code, batch or note.

### Endpoints

For the website's server only, with `X-API-Key: <OFFER_CODES_API_KEY>`:

```bash
# Gives out the next available code. `ip` (the visitor's) is optional and is only kept as a hash.
curl -X POST https://cms.example.com/api/offer-codes/claim -H "X-API-Key: $KEY" \
  -H 'Content-Type: application/json' -d '{"app": "lockinminder", "ip": "203.0.113.7"}'
# 200 {"app":"lockinminder","available":499,"claimedAt":"…","code":"ABCD…","url":"https://apps.apple.com/redeem?…"}
# 410 none left · 429 that network reached its daily limit · 401 wrong key · 404 OFFER_CODES_API_KEY isn't set

# How many codes are left; never the codes themselves
curl -H "X-API-Key: $KEY" 'https://cms.example.com/api/offer-codes/availability?app=lockinminder'
# {"app":"lockinminder","available":499,"total":500}
```

Each claim is a single MongoDB `findOneAndUpdate` on an available code, so two visitors at the same moment never get
the same one. Trying the claim with curl gives a real code away; set it back to **Available** afterwards.

## Pages and profiles

Both collections have drafts: **Save Draft** keeps a document private, **Publish** makes it readable
without logging in.

- **Pages** (`GET /api/pages`): standalone pages such as About or Services for all your websites and apps
  (see "Pages for several websites and apps"), with a title, description, hero image, rich text (including
  code and YouTube blocks), a slug and SEO overrides.
- **Profiles** (`GET /api/profiles`): name, headline, photo, bio, location, and tabs for links (GitHub,
  LinkedIn, …), skills (category and level 1–5), work experience and education. The email address is only
  returned to logged-in users.

The personal website shows its pages (see "Personal website"); no website reads profiles yet.

### Pages for several websites and apps

Every page has a **Sites** field (in the sidebar) that says which websites and apps show it. A page can
belong to several, e.g. one privacy policy for the Vigor website and the iOS app. The sites are listed
in `src/sites.ts`:

| Site             | Value it sends |
| ---------------- | -------------- |
| Personal website | `personal`     |
| Business website | `business`     |
| iOS app          | `ios-app`      |
| Vigor website    | `vigor`        |

Each website or app asks only for its own pages by adding its value to the request:

```bash
# All pages of the business website
GET /api/pages?where[sites][in]=business

# One page: the iOS app's "privacy-policy"
GET /api/pages?where[sites][in]=ios-app&where[slug][equals]=privacy-policy
```

The slug is unique per site, so the personal and business websites can each have their own `about` page.
It's filled in from the title when left empty. Using a slug that another page already has on the same site
shows an error on the slug field.

To add a site (e.g. a second app), add a line to `src/sites.ts` and deploy. Don't change the value of a site
that is live, since its website or app sends it; the label can change freely.

**Pages created before the Sites field existed** don't belong to any site yet, so no website or app gets them.
Either open each one and choose its sites, or assign them all to one site at once from the app server:

```bash
cd ~/payloadcms/apps/cms
docker run --rm mongo:8 mongosh "$(grep '^DATABASE_URL=' .env | cut -d= -f2-)" --quiet --eval '
  db.pages.updateMany({ sites: { $exists: false } }, { $set: { sites: ["personal"] } });
  db.getCollection("_pages_versions").updateMany(
    { "version.sites": { $exists: false } },
    { $set: { "version.sites": ["personal"] } },
  )'
```

**Databases from before the Sites field** also still have the old index that allowed each slug only once across
all sites, so a second site's page with the same slug fails to save ("The following field is invalid: slug"), and
`deploy/import-vigor.sh` warns about an index in `pages`. Remove it once, then restart the CMS, which creates the
right index:

```bash
cd ~/payloadcms/apps/cms
docker run --rm mongo:8 mongosh "$(grep '^DATABASE_URL=' .env | cut -d= -f2-)" --quiet --eval '
  db.pages.dropIndex("slug_1")'
docker compose restart cms
```

## Vigor website

Everything under **Vigor website** in the admin panel is the content of the Vigor Gems and Jewelry website
([atorpos/VigorNewWebsite](https://github.com/atorpos/VigorNewWebsite)), in English, Spanish, French and
Traditional Chinese. The code is in `src/vigor/`, the languages in `src/locales.ts`.

| In the admin panel | On the website                                                                          |
| ------------------ | --------------------------------------------------------------------------------------- |
| Products           | `/products` and a page per product. Products with a badge are featured on the home page |
| Service pages      | `/topics/<slug>`, shown as tiles on the home page                                       |
| News               | `/news` and a page per article                                                          |
| Events             | Upcoming events on the home page (separate from the private events under Business)      |
| Site settings      | Company name, contact details (see below), social links, main menu, key figures         |
| Home page          | The hero slides at the top of the home page                                             |
| About page         | `/about`                                                                                |
| VgemsAI app page   | `/vgemsai`: what the app does and how to join its beta (see "VgemsAI app page")         |
| Pages              | Pages whose **Sites** include Vigor website, at `/<slug>`, e.g. the privacy policy      |

**Languages.** Switch language with the menu at the top right; each text field shows its language, e.g.
"Name — English". Categories, gemstones, metals, badges, units, slugs, SKUs, links and images are the same in
every language. Fields marked \* must be filled in English only: in the other languages they can stay empty,
and the website then shows the English text, also after it's edited.

**Publishing.** Products, service pages, news and events have drafts, and each language is published on its own:

- **Publish in English** (or the language you're editing) publishes that language only. The website and the
  VgemsAI app show every item published in English in every language: in English until its translation is
  published in that language.
- To translate everything still in English at once, use Claude (see "Translating the Vigor website with
  Claude"). To translate by hand, switch language, change the texts and press **Publish in Español** (or the
  other language).
- **Save Draft** keeps changes private. The website keeps showing the published version.

Site settings, Home page and About page have no drafts: **Save** puts the change live in the language you're
editing. (With MongoDB, Payload gives every global with drafts an index with the same name, so all but one
of them fail to build.)

**Contact details** (Site settings → Company: email, phone, WhatsApp, WeChat ID, showroom address, opening hours)
appear in the website's top bar, footer and Contact page, where the showroom address also gets a map, and the
website's AI assistant knows them. Each field says where it's shown. WhatsApp becomes a link that opens a chat.
Optional fields left empty, such as WeChat or a social link, are left out on the website. Address, opening hours,
tagline and portal name are per language; the others are the same in every language.

**Images** go to Media like any upload (to S3 when it's on). A product without a photo gets a drawn
illustration on the website. **More photos** (up to 9, drag to reorder) are for the VgemsAI app, which shows them after
the product's **Image**; the website shows only the **Image**.

**Hiding a product.** Tick **Hide on the website** in a product's sidebar and publish the change: the
product leaves the website (its page, the catalog, search, Vigor AI, the sitemap) in every language, but
stays published, translated and editable here. Untick it and publish to show it again. For several
products, select them in the list, then **Edit** → choose **Hide on the website** → tick it → **Publish changes**. The **Hide on the website**
column and filter show which are hidden. Unlike **Unpublish**, nothing has to be published again in each
language afterwards.

**Gemstones and sizes.** A product lists every gemstone its style comes in (**Gemstones**) and every size
(**Sizes**, one at a time, e.g. `8 mm`, `12 × 28 mm`, `US 6`); the website shows them as two lists, read as
"any of these stones in any of these sizes". When a gemstone comes in fewer sizes, say so in the body.
**Weight and details** is optional, for carat weights and the like. Products saved before there were two
lists had one gemstone: the first `./deploy/deploy.sh` of this version moves it into the list by itself
(a migration in `src/migrations`; locally, run `pnpm payload migrate`).

**Grades, materials and prices by combination** are for the VgemsAI app, where a buyer picks a gemstone, size, grade and
material before adding a product to the cart. The website doesn't show them.

- **Grades**: AAA, AA, A and B, best first. Leave it empty when the product isn't graded: the app then doesn't ask.
- **Material** is the main one (the one the website shows); **Also comes in** has the others, if any.
- **Prices by combination** gives a combination its own price and SKU. Fill in only the choices that matter: a row with
  just `AAA` prices every AAA piece, one with `Amethyst`, `8 mm` and `AAA` only that one. When several rows fit what the
  buyer picked, the one with the most choices filled in counts; among equals, the first. When none fits, the product's
  own **Price (USD)** and **SKU** count. A row without a price is "on request". Saving is refused, naming the row, for
  one without any choice, one with a choice the product doesn't come in, and the same combination twice (drafts can be
  saved unfinished).
- **Company** (sidebar) is where the product comes from, one of **Business → Companies**: an exhibitor, a company that
  signed up (see "Companies from sign-ups"), or one you added. The picker is a list to search, and to filter by **On the
  list from**. The app shows its name to everyone; the public API doesn't have it.

**Catalog choices** (categories, gemstones, metals, grades, units, badges, news categories) are in
`src/vigor/options.ts`. The website translates them with the `glossary` in its `shared/i18n/*.json`: when
you add one, add its translations there too, or it shows in English on the other languages' pages.

### VgemsAI app page

**Vigor website → VgemsAI app page** is the website's page about the app, at `/vgemsai` (and `/es/vgemsai`, …), in the
four languages like the rest of the Vigor website. It's public, so it can be the Marketing or Support URL in App Store
Connect, and App Review can open it. Saving it puts it live; it stays hidden ("page not found") while it has no title.
It has four tabs:

- **Banner:** title, summary, a status badge (e.g. "In development · Public beta on TestFlight"), the banner artwork,
  the highlights under the banner, and two links that decide the main button:
  - **App Store link** set: "Download on the App Store";
  - otherwise **TestFlight link** set (App Store Connect → TestFlight → External Testing → Public Link): "Join the beta
    on TestFlight";
  - neither: "Ask for beta access", which opens the contact page.
- **Features**, **Beta** (the steps to join it) and **FAQ**.

The icons of the highlights and features are a dropdown (`appIcons` in `src/vigor/options.ts`); the website draws
each one, so a new icon needs a drawing there too (`client/src/pages/AppPage.tsx` in the website repo). Buttons and
small labels, like the main button's text, are the website's interface texts (`app` in its `shared/i18n/*.json`).

**Adding the first version (once).** It's in `scripts/app-page/`: `content.json` in English, Spanish, French and
Traditional Chinese, and `banner.jpg`. On the app server:

```bash
cd ~/payloadcms/apps/cms
./deploy/import-app-page.sh --dry-run   # only show what would happen
./deploy/import-app-page.sh
```

A page that already has a title is skipped, so running it again keeps your edits; `--update` replaces its text with
the one in `scripts/app-page/` (the banner stays). Then add the TestFlight link and check each language.

### Connecting the website (once)

1. **Deploy the website** with Payload support (VigorNewWebsite PR #5 or later) and without `PAYLOAD_URL`, so it
   still shows its own content.
2. **Deploy this CMS** (`./deploy/deploy.sh`).
3. **Copy the website's content into the CMS**, on the app server:

   ```bash
   cd ~/payloadcms/apps/cms
   ./deploy/import-vigor.sh https://www.example.com --dry-run   # preview, nothing is saved
   ./deploy/import-vigor.sh https://www.example.com
   ```

   It reads every language from the website (`GET /api/content/<language>`), downloads the images into Media
   and publishes everything in all languages. Items that already exist (same slug; events with the same title
   and day) and pages that already have content are skipped, so running it again is safe and keeps your
   edits. An image that can't be downloaded is reported and left empty; `--no-images` skips them all. If the
   website runs on this server, its local address works too, e.g. `http://127.0.0.1:3002`.

4. **Point the website at the CMS**, in the website's `server/.env`, then rebuild it
   (`docker compose up -d --build`):

   ```bash
   PAYLOAD_URL=https://cms.example.com        # this CMS's SERVER_URL
   REVALIDATE_SECRET=<openssl rand -hex 32>
   ```

   `GET https://www.example.com/api/health` then shows `"content":"payload"`.

5. **Refresh the website on every change.** In this CMS's `.env`, then `./deploy/deploy.sh`:

   ```bash
   VIGOR_WEBSITE_URL=https://www.example.com
   VIGOR_WEBSITE_REVALIDATE_SECRET=<the same secret as REVALIDATE_SECRET>
   ```

   After a change, `docker compose logs cms` shows `Revalidated Vigor website`, or `Could not revalidate` with
   the reason. Without these settings, the website picks up changes within a minute.

The website reads published content without logging in, e.g.
`GET /api/vigor-products?locale=es&fallback-locale=en` and `GET /api/globals/vigor-settings?locale=es`, from
its own server, so it doesn't need to be in `CORS_ORIGINS`. If the CMS can't be reached, the website keeps
showing the last content it loaded.

Locally, run `pnpm payload run scripts/import-vigor.ts <website-url> [--dry-run]` in this folder instead.

### Products from the old website

The old Vigor website's catalog ([atorpos/old_vgems](https://github.com/atorpos/old_vgems), its
`export/legacy-catalog.json`) can be copied in as **draft** products, to check them here and publish the
ones to keep. Drafts aren't on the website, so nothing changes there until you publish.

1. Deploy this version first (`./deploy/deploy.sh`): it has the old catalog's categories (beads,
   cabochons, pendants, carvings, globes, accessories), its semi-precious stones and "No metal".
2. With a checkout of old_vgems (the `export/` folder and the photos), preview, then import:

   ```bash
   ./deploy/import-legacy-catalog.sh ~/old_vgems --dry-run
   ./deploy/import-legacy-catalog.sh ~/old_vgems
   ```

   Each old style code (BL404, CB001…) becomes one product with its best photo, every gemstone and every
   size the old records give for it. When a gemstone comes in fewer sizes, its body says which ("Sizes by
   gemstone: …"). Products marked `"legit": false` in the catalog file are left out; `--only-legit` takes
   only those marked `true`, `--hint=likely,check` only those hints, `--no-images` skips the photos.
   Locally without Docker: `pnpm payload run scripts/import-legacy-catalog.ts ~/old_vgems --dry-run`.

   The photos are stored like uploads in the admin panel: in S3 when `S3_BUCKET` is set in `.env` (see
   "Uploads in S3"; the EC2's IAM role is enough, no keys needed), with their smaller copies, otherwise in
   the `media` volume. Turn on S3 before importing: photos imported before stay in the volume. On a
   server, only the catalog and the photos of old_vgems are needed (about 400 MB instead of 1.8 GB):

   ```bash
   git clone --filter=blob:none --sparse --branch <branch> https://github.com/atorpos/old_vgems.git ~/old_vgems
   cd ~/old_vgems && git sparse-checkout set export images/products shop/wp-content/uploads media
   ```

   Running it again is safe and keeps your edits. A product that is still a draft nobody has saved since
   the import is rebuilt from the catalog (e.g. after an update of this script). Any other product from the
   old website only gets its empty **Gemstones** and **Sizes** filled in, as a draft: publish it to show
   them on the website.

3. **Check them** under **Vigor website → Products**. **Filters → Old website: code → exists** lists
   only the imported ones, and the **Old website: hint** column says what the old records suggest
   (likely, check, old, doubtful). On each product, **Old website: notes** has everything the old
   records say: its stones with sizes and 2012–2013 prices, where it was seen, the text of the old
   printed catalogs, and what the import had to guess (the metal, the minimum order, the summary, and
   gemstones or sizes the old records don't give).
   These fields are only for logged-in users: the website and its visitors never get them.
4. **Publish the ones to keep**: correct what the notes say was guessed, then use the arrow next to
   **Publish in English** → **Publish all locales**. Delete the ones you don't want.

   **Many at once**, e.g. every imported product that has a photo, in every language:

   ```bash
   ./deploy/publish-legacy-products.sh --with-photo --dry-run   # preview, nothing is published
   ./deploy/publish-legacy-products.sh --with-photo
   ```

   `--hint=likely,check` narrows it to those hints. A product with a required field still empty
   (gemstones, metal, category…) stays a draft and is listed with the field to fill in; run it again
   after filling them in. It also completes products published in English only. Don't use **Publish**
   in the list for this: it publishes only the language you're viewing, and it skips incomplete products
   with only a brief error.
   Locally without Docker: `pnpm payload run scripts/publish-legacy-products.ts --with-photo --dry-run`.

The stones' names aren't translated yet: on the Spanish, French and Chinese pages they show in English
until they're added to the `glossary` in the website's `shared/i18n/*.json`.

### Market news

Every Monday awoz-api drafts an article on the raw material whose price moved most the week before (awoz-api README:
"Market news"; off until `MARKET_NEWS_ENABLED=true` there), saved here as a **draft** in **Vigor website → News** with
the category **Market** and **Written by: Claude (market news agent)**. Nothing shows on the website or in the app until
it's published.

To review one, filter News by Category: Market, open the draft and check:

- the title, summary and text, against the **Sources** (the news pages Claude read; only pages it really saw are kept);
- **Market**: the material, the week's prices and change, and the chart's weekly prices (from our market data, as
  when it was written: the chart doesn't change later);
- **Deals**: offers of jewellery and bullion, each with its price as the store's page showed it on **Seen on**
  (only those whose name and price were on the page Claude read are kept). Delete any you don't want to show;
- the photo, from Wikimedia Commons, and its **Picture credit** and **Credit link**, which its licence asks for.

Then **Publish**. The website shows it at `/news/<slug>` with the price chart, the deals and the sources; so does the
VgemsAI app's Research tab, within a few minutes (see "What the app shows"). Translate it like any news article (next section).

awoz-api calls, with `X-API-Key: <APP_API_KEY>` (`src/endpoints/appMarketNews.ts`): `GET /api/app/market-news/weeks/:week`
(has the week its article?), `POST /api/app/market-news` (saves a draft; downloads the photo, only from
`MARKET_NEWS_IMAGE_HOSTS`), and for the app `GET /api/app/market-news` and `GET /api/app/market-news/:slug` (published
only). The new fields of News are only for Market articles and stay empty on the others: nothing to migrate.

### Translating the Vigor website with Claude

`deploy/translate-vigor.sh` translates everything under **Vigor website** that is still in English into
Spanish, French and Traditional Chinese with Claude: products (name, weight and details, summary, body),
service pages, news, events, Site settings, Home page, About page and VgemsAI app page. Products imported
from the old website are English only, so this is how they get their translations.

1. Add an API key from the Claude Console (API keys) to `.env`: `ANTHROPIC_API_KEY=…`. Optional:
   `TRANSLATE_MODEL` (default `claude-opus-5-5`; `claude-sonnet-5-5` costs about half as much) and
   `TRANSLATE_EFFORT` (`low` by default).
2. See what it would do, try it on a few products, check them in the admin panel (switch language at the
   top right), then translate the rest:

   ```bash
   ./deploy/translate-vigor.sh --dry-run                    # what would be translated; nothing is sent or saved
   ./deploy/translate-vigor.sh --only=products --limit=5    # five products
   ./deploy/translate-vigor.sh                              # everything still in English
   ```

   `--only=products,news` takes only those (`products`, `topics`, `news`, `events`, `settings`, `home`,
   `about`, `app`), `--locale=fr` only those languages, `--limit=N` only the first N items. Locally without
   Docker: `pnpm payload run scripts/translate-vigor.ts --dry-run`.

- **Only what's missing.** A text is translated only where that language has no text of its own, so
  translations edited here are kept, and running it again picks up new and changed items' empty texts.
  `--retranslate` translates again the texts that already have a translation, replacing edits made by hand:
  narrow it with `--only` and `--locale`.
- **Publishing.** When an item's English is published with no unpublished changes, its translations are
  published in their language straight away, and so is any language of it that was still unpublished. When the
  English is a draft or has unpublished changes, the translations are saved as drafts: publish the English, then
  run it again to publish them. Site settings, Home page, About page and VgemsAI app page are saved directly.
- **What Claude is told.** Each item goes in one request with its English texts and, for products, its
  category, gemstones and metal, so the terms come out right. SKUs, codes, measurements, sizes and names are
  kept as they are, paragraphs stay paragraphs, and Traditional Chinese uses Hong Kong and Taiwan characters.
  The instructions are in `SYSTEM` in `scripts/translate-vigor.ts`.
- **Cost.** A product is a few US cents with the default model. Each run ends with the number of requests and
  tokens used.
- **If an item fails** (Claude declines, leaves a text out, or can't be reached), nothing of it is saved and it
  is listed at the end: run it again to retry. A wrong API key stops the run straight away.

The website refreshes once at the end when `VIGOR_WEBSITE_URL` and `VIGOR_WEBSITE_REVALIDATE_SECRET` are set,
otherwise within a minute. Catalog choices (categories, gemstones, metals…) aren't texts here: the website
translates them with its glossary, as above.

## Clients and events

Both appear under **Business** in the admin panel and are private: every request, including reading,
needs a logged-in user, so `GET /api/clients` and `GET /api/events` return `403` to everyone else.

- **Clients**: company, contact person, job title, email, phone, website, address (street, city, state or
  province, ZIP or postal code, country), business type,
  industry, notes, **importance** (1–5 stars), status (lead, active, inactive) and source. Each client also
  lists the events it is linked to. People who sign up in the VgemsAI app or on the Vigor website are added as leads (see
  "The VgemsAI app"), linked to their company under **Business → Companies** (**Company on the list**).
  **Client of** says whose clients they are: yours for those the team adds or imports, and later also of other
  companies on the list. **VgemsAI sign-up** links a client from your old files to the account the same person made in
  the app. They stay two records on purpose: a sign-up arrives before its email address is checked, and the person can
  change and delete it. **EDM** says whether they can get marketing emails (see "EDMs").
- **Events**: name, type (exhibition, trade show, sales event, conference, meeting, other), description, start and end
  date and time with the **time zone** of the event, venue, booth, address, city, country, **coordinates**
  (see "Event locations"), organizer, website, linked clients, notes, status (planned, confirmed, completed,
  cancelled) and attachments. The list is sorted with the latest event first, and an end date before the start
  date is rejected.

Attachments are stored in Media, whose files are publicly readable by URL. Don't attach confidential
documents to events.

### Importing the old client files

`scripts/import-clients.ts` puts the clients of an old database (two CSV files, e.g. from FileMaker) into **Clients**:
the client master, and the contacts reviewed for EDMs. It combines them by email address: every row of the master
becomes a client, those on the reviewed list are marked **Can receive EDMs**, and all are clients of your own company.

The files hold personal data. Never commit them (this repository is public), and delete them from the server
afterwards.

```bash
scp clients.csv edm.csv <server>:~/
# Checks every line and shows what would happen; saves nothing
apps/cms/deploy/import-clients.sh ~/clients.csv --edm ~/edm.csv --client-of "Example Gems" --dry-run
apps/cms/deploy/import-clients.sh ~/clients.csv --edm ~/edm.csv --client-of "Example Gems"
rm ~/clients.csv ~/edm.csv
```

- `--client-of` is your company's name. It's found under **Business → Companies**, or added there (**the app shows that
  list**), and becomes **Your company** under **Marketing → Settings**.
- A line that can't be read stops the import before anything is saved. Problems name the line, never what's in it.
- Running it again is safe: clients imported before are kept as the team changed them. A client the team had already,
  with the same email address, only gets what was still empty.
- `--update-checks` also takes the email check and **Can receive EDMs** from the files again for clients imported
  before, e.g. after a new review.
- A client whose company is on the list already, e.g. as an exhibitor, is linked to it. The import adds no companies
  to the list besides yours.
- Codes and record numbers of the old database are kept under **Old records**, so a client can still be found by them.
- Nobody gets **Permission: Agreed** from the files: only "Do not contact" is taken over, and it always counts.

### Importing events

`deploy/import-events.sh` adds events from a JSON file, such as a yearly list of exhibitions:

```json
{
  "exhibitions": [
    {
      "event_name": "JCK Las Vegas",
      "exact_date": "June 4 - 7, 2027",
      "duration_days": 4,
      "location": "The Venetian Expo, Las Vegas, NV, USA",
      "business_nature": "World's Largest Global Fine Jewelry Industry Trade Event"
    }
  ]
}
```

1. **Copy the file to the app server** (from your computer):

   ```bash
   scp exhibitions.json <user>@<app-server-ip>:~/
   ```

2. **Preview** on the app server. Nothing is saved; every event is listed with its dates, city and time zone:

   ```bash
   cd ~/payloadcms/apps/cms
   ./deploy/import-events.sh ~/exhibitions.json --dry-run
   ```

3. **Import:**

   ```bash
   ./deploy/import-events.sh ~/exhibitions.json
   ```

Run it right after `./deploy/deploy.sh`. It then takes seconds, because it reuses the deploy's build. If the
code changed since the last deploy, it builds first (5–10 minutes).

How the file becomes events:

| JSON              | Event                                                                                                      |
| ----------------- | ---------------------------------------------------------------------------------------------------------- |
| `event_name`      | Name                                                                                                       |
| `exact_date`      | Start and end date at midnight, in the time zone of the city, e.g. `October 30 - November 1, 2026`         |
| `location`        | Venue, address (parts starting with a number), city and country; for the USA, the state sets the time zone |
| `business_nature` | Description; also sets the type (conference, trade show or exhibition)                                     |
| `duration_days`   | Only checked against the dates; a mismatch is noted                                                        |

- Every event starts as **Planned**.
- **Dates "to be confirmed"**, such as `April 2027 (exact dates TBC)`, start on the 1st of the month and keep
  the original text in the notes. Remarks in brackets after a location, e.g.
  `(confirm with organiser)`, go to the notes too. The preview marks these with `[see notes]`.
- **Running a file again is safe:** an event with the same name starting within 60 days of an existing one is
  skipped, so your own changes (status, clients, notes) stay. When an organiser announces the exact dates of a
  "TBC" event, change them in the admin panel.
- **Nothing is saved when an entry can't be read.** The script lists each problem, e.g. a date it doesn't
  understand, or a country without a time zone (add it to `COUNTRY_TIMEZONES` in
  `scripts/import-events.ts`). Fix the file and run it again.
- `Hong Kong` and `Singapore` are both city and country. Without a city, e.g. `Australia (venue TBC)`, the
  city is `TBC`.

Locally, run `pnpm payload run scripts/import-events.ts <file.json> [--dry-run]` in this folder instead.

With Apple Maps set up (next section), every imported event gets its coordinates, which adds a second or two
per event.

### Events found by Claude

Every Monday, awoz-api asks Claude to search the web for gem, jewellery and raw material trade shows and fairs
around the world in the next 12 months, and adds the ones the CMS doesn't have yet (awoz-api README: "Weekly event
search"):

1. awoz-api reads the events the CMS knows from `GET /api/app/event-discovery`: those that started in the last
   13 months, so Claude looks for their next edition, and those coming up, cancelled ones included.
2. Claude searches the web, preferably the organizers' own sites, for the others.
3. awoz-api sends what Claude found to `POST /api/app/event-discovery`
   (`src/endpoints/appEventDiscovery.ts`), which adds each event it doesn't know yet as **planned**, with its
   coordinates from Apple Maps (next section).

Added events are marked **Found by: Claude (weekly web search)** in the sidebar, and their notes say when they
were found and list the pages Claude found the dates on. Filter the Events list by *Found by* to check them. They
show in the app right away, like any planned event. To hide one, set it to **Cancelled** rather than deleting it:
the search skips cancelled events, but a deleted one can be found and added again.

An event counts as known when one starts within 60 days of it under the same name (years, edition numbers and
"Jewellery" or "Jewelry" don't count), under a name with the same words and more in the same country (e.g.
"HKTDC Hong Kong International Jewellery Show" for "Hong Kong International Jewellery Show"), or under a similar
name in the same city within 3 days. A found event is rejected, and awoz-api logs why, when it's over, starts more
than 400 days ahead, lasts more than 31 days, has no city or country, or its time zone has no counterpart with the
same UTC offset in `src/timezones.ts`.

### Exhibitors

awoz-api reads the official exhibitor lists of upcoming events: those its weekly event search adds right after it,
and all upcoming ones again every 14 days, then companies' own websites (awoz-api README: "Exhibitor search"; off
until `EXHIBITOR_DISCOVERY_ENABLED=true` there). It saves who exhibits here. Under **Business**:

- **Companies**: one record per company, however many events it attends: name, other name (e.g. Chinese), legal
  name, other names it's listed under, country, city, categories, description, address, phone, email, website,
  contact page, social media (LinkedIn, Instagram, Facebook, other), the page it's from and when it was last seen on
  a list. An empty field wasn't on the list, its profile page or the company's own website; nothing is guessed.
  **Sources** says where each value is from (exhibitor list, profile on the list, company website, web search checked
  by you, or you) and when. A company found again fills in empty fields (and adds categories) and never changes
  filled-in ones; **a field you edit, also one you empty, is never touched again** (`curatedFields`), and **Keep as
  entered** stops the search changing it at all. **Suggestions** holds what a web search found for a company without
  a website (its website, email, phone, address, city, and the page): never shown in the app or on the website, nor
  used to match, until you tick **Use the suggestions**, which fills in the empty fields with them. **Company website
  reading** (sidebar) says when awoz-api last read its website and how it went. **Review: Possible duplicate** marks
  companies found under a name like another's, the same website under another name (companies of one group can
  share one), or the same name in another country, with the companies they may be (**May be the same as**): merge
  them by hand if they're the same (move the event links to one, delete the other), then mark it **Checked**. Its
  **Events** tab lists where it exhibits.
- **Event exhibitors**: which company exhibits at which event, once per event and company (a unique index): each
  event is one edition of its show, so these are the company's history. With the name, booth and hall as the event
  lists them, the page it's on, its own page on the list (**Profile page**), when it was found and last seen.
  **Attendance**: *Listed* (on the official list when last read), *Confirmed* (checked by you: the search then leaves
  the stand as you entered it), *Withdrawn* (no longer on the list, since **No longer listed since**; kept as history,
  and listed again if it comes back), *Planned* (only the company says so, in the app: see "Verified companies").
- On each event: **Edition** (the start year when left empty) and, hidden, a series key shared by the editions of one
  show (the name without its year). **Official website check** says whether awoz-api verified the **Website** as this
  edition's official one (Claude fetched it and its page names the event and the year), when, and the page that
  showed it. A website you enter is marked **Entered by the team** and never changed by the search; a verified one
  isn't either: another website found later is only shown as **Suggested website**. **Exhibitor search** says how the
  last run went: status, the list it read (**Exhibitor list**: enter an address to have that list read instead of
  searched for), how many it found and saved, pages read, whether it was read to its end, and any problems.
  **Don't search for exhibitors** skips the event.

awoz-api calls, with `X-API-Key: <APP_API_KEY>` (`src/endpoints/appExhibitorDiscovery.ts`):
`GET /api/app/exhibitor-discovery/events` (upcoming events and their search), `POST …/events/:id/claim` (takes an
event for one run; `409` while another has it), `POST …/events/:id/exhibitors` (saves one page's exhibitors, or one
exhibitor's profile page: matched to the companies here by `src/exhibitors/companyMatching.ts`), `POST
…/events/:id/status` (how it went, the pages still to read, the website it found: `src/exhibitors/eventWebsite.ts`),
`GET /api/app/exhibitor-discovery/companies` (companies missing details) and `POST …/companies/:id/enrichment` (what
the company's own website shows, kept only from a page of the website its list gave, or a web search's
suggestions). The app and the website read them through awoz-api from `GET /api/app/events/:id/exhibitors`,
`GET /api/app/companies`, `GET /api/app/companies/:id` and `GET /api/app/companies/:id/events` (the editions it
exhibited at, newest first), with `sort` (`src/endpoints/appCompanies.ts`), which only answer the public fields:
never the review fields, sources, suggestions or aliases, nor new sign-ups. awoz-api keeps copies of them (see "What the app shows").

#### Companies from sign-ups

Exhibitors and the companies of people who sign up in the VgemsAI app or on the Vigor website are on **one list**, Business →
Companies, so a product can have either as its company, also one that never exhibited. **On the list from** says where a
company is from: *Exhibitor list*, *Sign-up*, *The team*, or several. Every sign-up (a client), every change of company in the
app's Account screen, and every company made in the app (an organization) is matched to the list with the exhibitor
search's rules (`src/exhibitors/signupCompanies.ts`):

- **On the list already:** the client is linked to it (**Company on the list**). Nothing of the company changes.
- **Not yet:** it's added with its name and country, as **Review: New sign-up**, with the companies it may be the same as.
  The website and city they entered wait under **Suggestions**. Their name, email, phone and street stay in the client.
- **No company** ("N/A", "Freelancer", a legal form alone): nothing is added.

Anyone can sign up with any company's name, so the app and the website don't list a new sign-up until you mark it
**Checked**, or an event has it as an exhibitor. You can choose it for a product before that; the app then shows its name
there. Being linked to a company doesn't show that someone works there.

When the exhibitor search finds a new sign-up on an event's list, it's the same company: it gets the list's name (the one
typed becomes an alias), its details and the event, and is no longer new. To put a company on an upcoming event yourself,
use **Events → Add new** on its page, with **Attendance** *Confirmed*. **To merge a duplicate:** add its name under **Aliases**
of the one you keep, delete the other, and choose the one you keep under **Company on the list** of its clients (deleting
leaves that empty) and on its products.

When someone deletes their account or changes their company, a company that was on the list only for them is deleted, unless
it exhibits, a product has it, or you edited it.

#### Verified companies

A company made in the app may act for one on the list only once it's verified (`src/exhibitors/verifiedCompanies.ts`): its
admins then say in the app which shows it will exhibit at, and get the quote requests for its products by email. An admin
asks for it with **Verify Company** in the app:

- **At once**, when the company's email domain in the app, which comes from a verified email, is the website of a company on
  the list: the one it's linked to, or one with a name alike. A website from an unchecked sign-up doesn't count.
- **Otherwise you decide:** awoz-api emails Vigor's team, and **Business → Organizations** has it as **Verification:**
  *Requested*. Check that they work there, e.g. call the number on the company's own website. Pick the right **Company on
  the list**, set **Verified** or **Declined** (they can't ask again), and save. The app shows it the next time it's opened;
  nobody is told by email.

Verified, it stays so, for the same company, whatever it's renamed to in the app, until you change it. Only **Company on
the list** and **Verification** can be changed here; the app keeps the rest. When you take the verification back, pick
another company, or the company is deleted in the app, the shows it only planned are taken back too.

**Shows it plans:** a show the company says it will exhibit at is an event exhibitor with **Attendance** *Planned*, with **Said
by** and the hall and booth they entered. The app marks it "Planned, says the company" until the event is over. When the
exhibitor search finds the company on the event's official list, it's *Listed*, with the list's stand; the search never
withdraws a planned one. The Vigor website and app versions from before don't get planned ones.

awoz-api calls, with `X-API-Key: <APP_API_KEY>` (`src/endpoints/appOrganizationListing.ts`), after checking that the person
is an admin with a verified email:

| Call                                                | Does                                                                      |
| --------------------------------------------------- | ------------------------------------------------------------------------- |
| `GET /api/app/organizations/:id/listing`            | its `status`, and once verified its `company` and upcoming `events`       |
| `POST /api/app/organizations/:id/verification`      | asks for it; `asked: true` when the team has to look at it now            |
| `PUT /api/app/organizations/:id/events/:eventId`    | `{ booth, hall }`: it will exhibit; `409 event_over`                      |
| `DELETE /api/app/organizations/:id/events/:eventId` | it won't; `409 on_official_list` when the official list or the team has it |
| `GET /api/app/organizations/verified?companies=a,b` | the verified organizations of these companies, for quote requests         |

The `PUT` and `DELETE` answer `403 company_not_verified` for one that isn't. `GET /api/app/events/:id/exhibitors`,
`/api/app/companies/:id` and its `/events` have planned shows only with `planned=true`.

**Migration:** `20261222_120000_company_origins.ts` fills in **On the list from**, and `20261222_120100_signup_companies.ts`
puts the companies of everyone who signed up before on the list. Both run once by themselves when the CMS starts in
production. Before going back to an earlier version, run `pnpm payload migrate:down`: it takes the unchecked sign-ups off the
list and the planned shows off the events, which an earlier version would show in the app as listed. Verified companies
have no migration: organizations from before aren't verified. Specification: [Company directory](https://github.com/atorpos/VgemsAI/blob/main/docs/features/COMPANY_DIRECTORY.md).

#### Products companies add themselves

A verified company's admins add and change its products in the VgemsAI app (`src/vigor/companyProducts.ts`), up to 100
with 10 photos each. You find them with your own under **Vigor website → Products**, and on the organization:

- **Review: Waiting** (filter by it): the company added or changed the product. Look at it and **publish** it to approve it.
  Until then the app shows nothing, or what was published before. awoz-api emails the sales team when a company that had
  nothing waiting sends something.
- To decline it, set **Review** to **Declined**, write why (the company reads it in the app) and save a draft.
- **Business → Organizations → Publish products without review** lets a company you trust publish by itself.
- They're **Only in the VgemsAI app**, after your own products. Untick that to show one on the Vigor website too.
- **Managed by** says whose it is. Choose a verified company there to hand it one of your products, or empty it to take a
  product back. Its **Company** follows.
- When a company isn't verified any more, or is deleted in the app, its products are gone from the app and the website at
  once. They stay here for you to delete or take back.

A company's SKUs start with its number in the app, e.g. `12-R-100`, as every SKU here is unique; the company sees `R-100`.
Its photos are drawn anew when uploaded, at most 2400 pixels, without what the camera wrote in the file, e.g. the place.
They're in **Media** and, like all of it, public for whoever knows the address, also before you approve the product.

`GET`, `POST /api/app/organizations/:id/products`, `PUT`, `DELETE …/:productId` and `POST …/:productId/photos` (one image,
at most 5 MB) are for awoz-api, with `X-API-Key: <APP_API_KEY>`; `src/endpoints/appOrganizationProducts.ts` has the
fields. Rollback: an earlier version shows the published ones on the website too, and changes that wait stay drafts: first
unpublish the products with a **Managed by**. Specification:
[Company products](https://github.com/atorpos/VgemsAI/blob/main/docs/features/COMPANY_PRODUCTS.md).

**Migration:** categories were one text field; they're now a list. `src/migrations/20261117_120000_company_categories.ts`
splits each company's text at commas and semicolons; it runs once by itself when the CMS starts in production
(`prodMigrations`), and `pnpm payload migrate:down` joins the lists back into text. The other fields are new and
optional: nothing to migrate, and MongoDB creates the new indexes when the CMS starts. `pnpm test` runs the matching
and website tests (`tests/`).

### Event locations

Each event's **Coordinates** (longitude and latitude, under Location) are filled in from the
[Apple Maps Server API](https://developer.apple.com/documentation/applemapsserverapi) when the event is saved,
so the VgemsAI app can pin it on its map. Apple Maps is looked up, most precise first, for:

1. the **venue** in its city, e.g. `Palexpo, Geneva, Switzerland`
2. the **street address** in its city
3. only the **city**, or only the **country** while the city is `TBC`

A venue or address that Apple Maps finds more than 100 km from the city is taken for a namesake elsewhere and
skipped. **Coordinates of** next to them says which one was found, so you can tell a rough pin (only the city or
country) from a precise one.

- **Looked up again** when the venue, address, city or country changes, or when you clear the coordinates.
- **Wrong pin?** Type the right longitude and latitude (e.g. from Apple Maps or Google Maps) and save. They're
  marked **Set by hand** and kept, until the venue, address, city or country changes; to move the event and
  keep your own pin, change both in the same save.
- **Not found**, or Apple Maps can't be reached: the event is saved anyway, without coordinates, and the app
  then looks the place up on the phone. **Why there are no coordinates** under them says what went wrong, e.g.
  that Apple Maps isn't set up, or the error Apple Maps answered with. Saving it again tries again.

**Set up (once):**

1. In your [Apple Developer account](https://developer.apple.com/account), under _Certificates, Identifiers &
   Profiles_ → _Identifiers_, add a **Maps ID**, e.g. `maps.co.vgems.cms`.
2. Under _Keys_, add a key with **MapKit JS** checked, press _Configure_ and choose that Maps ID, then register
   it and **download the .p8 file** (Apple offers it only once). Note the **Key ID**.
3. Find your **Team ID** under _Membership_.
4. Add them to `.env`. The key must be **one line**: the lines between `BEGIN PRIVATE KEY` and `END PRIVATE KEY`
   joined together. On your Mac, this copies it that way:

   ```bash
   grep -v PRIVATE ~/Downloads/AuthKey_ABC123DEFG.p8 | tr -d '\r\n' | pbcopy
   ```

   ```bash
   APPLE_MAPS_TEAM_ID=DEF123GHIJ
   APPLE_MAPS_KEY_ID=ABC123DEFG
   APPLE_MAPS_PRIVATE_KEY=MIGTAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBHkwdwIBAQQg...
   ```

   Check it on the server: `grep '^APPLE_MAPS_PRIVATE_KEY=' .env | cut -d= -f2- | wc -c` prints about `200`.

5. `./deploy/deploy.sh`, then look up the events saved before, previewing first:

   ```bash
   ./deploy/locate-events.sh --dry-run   # lists what Apple Maps finds for each event; nothing is saved
   ./deploy/locate-events.sh             # saves it for every event without coordinates
   ```

   `--all` looks up every event again, except coordinates set by hand.

**Still no coordinates?** On the server, `docker compose exec cms printenv | grep -c '^APPLE_MAPS_'` must print
`3`; otherwise the CMS doesn't see the settings (`docker compose restart` doesn't reload `.env`; run
`./deploy/deploy.sh`). `./deploy/locate-events.sh --dry-run` prints the exact error, and
`docker compose logs cms | grep -i 'apple maps'` shows past ones.

Apple allows 25,000 lookups a day per developer team (shared with MapKit JS); each saved event takes two or
three. Use a separate key for each server (e.g. UAT and production), so one can be revoked without the other.
Locally, run `pnpm payload run scripts/locate-events.ts [--dry-run] [--all]` in this folder.

### The VgemsAI app

The VgemsAI app talks to the CMS through its own backend, awoz-api, which reads upcoming events from
`GET /api/app/events`, adds the trade shows Claude finds every week (see "Events found by Claude"), sends the push
notifications written here (see "Push notifications"), saves every signup as a client with `POST /api/app/clients`, keeps the app's chats
(see "Chats" below) and the Research tab's market prices (see "Market prices"). A server can't pass two-factor,
so instead of logging in it sends a shared key:

```bash
curl -H "X-API-Key: $APP_API_KEY" https://cms.example.com/api/app/events
```

1. Generate a key with `openssl rand -hex 32`.
2. Set it as `APP_API_KEY` in this server's `.env` and as `PAYLOAD_API_KEY` on awoz-api, then redeploy both.

A wrong or missing key gets `401`; while `APP_API_KEY` is empty every `/api/app/...` endpoint returns `404`.

#### What the app shows

awoz-api keeps copies of what it reads here, so people don't wait for the CMS. **Set `AWOZ_API_URL`** in this server's
`.env` (awoz-api's address, e.g. `https://api.example.com`) and redeploy: whenever you save or delete something the app
shows, `src/hooks/notifyAwozApi.ts` then tells awoz-api, and the app has it within seconds.

| You change                             | What awoz-api reads again                                         |
| -------------------------------------- | ----------------------------------------------------------------- |
| Products                               | products, and the company's own list when it manages them           |
| News                                   | news                                                              |
| Events                                 | events, companies and exhibitors                                  |
| Companies                              | companies and exhibitors, and the products that name them         |
| Event exhibitors                       | companies and exhibitors                                          |
| Organizations (verification, company…) | what that company sees about itself, its products, and companies  |
| Market materials, Market prices        | market prices                                                     |

Without it, or when awoz-api can't be reached (`Could not tell awoz-api what changed` in the logs), changes show 5 to 10
minutes later while people use the app; after a quiet time, the first person can still see what was there before.
Imports (`context: { disableRevalidate: true }`) don't tell it either. People see news and events up to 3 minutes later
when their phone has just loaded them.

#### Events

`GET /api/app/events` returns events that aren't over yet and start within the next 12 months, soonest first, without
cancelled ones. An end date without a time (00:00, as the import saves them) counts as the whole of that day, so an
event stays listed, and shows as happening now in the app, until its last day is over. Each event has its name, type, description, start and end date with time zone, location
(venue, booth, address, city, country and coordinates), organizer, website and status. **Clients, notes and
attachments are never included.** The coordinates are `{ "latitude": 22.2829, "longitude": 114.1736,
"precision": "venue" }`, where `precision` is `exact` (set by hand), `venue`, `address`, `city` or `country`,
or `null` while the event has none (see "Event locations").

#### Signups

When someone signs up in the app, awoz-api keeps the account (email, password, login) in its own MySQL
database and sends their name, email and company details here within 30 seconds. Each signup becomes a
client under **Business → Clients** with status **Lead**, source "VgemsAI app", and their app account's ID in
**VgemsAI App Account** (sidebar, read-only). From there it is an ordinary client: set the importance, add
notes, link events. The password never reaches the CMS.

While the CMS is down or `APP_API_KEY` is missing, signups in the app keep working; awoz-api sends them once
the CMS answers again. Sending the same signup twice doesn't make a second client: for an account that
already has one, the endpoint returns the existing client.

```bash
curl -X POST -H "X-API-Key: $APP_API_KEY" -H 'Content-Type: application/json' \
  -d '{"appUserId": 1, "company": "Oskar Gems", "contactName": "Oskar", "email": "oskar@example.com",
       "address": {"city": "Hong Kong", "country": "Hong Kong"}, "businessType": "retailer"}' \
  https://cms.example.com/api/app/clients
# 201 {"id": "…"}, or 200 with the same id when that account already has a client
```

The client's company is put on the company list, or linked to it there: see "Companies from sign-ups". The answer is
the same.

Only `company`, `contactName`, `jobTitle`, `email`, `phone`, `website`, `address` (`street`, `city`, `state`,
`postalCode`, `country`), `businessType` and `industry` are copied.

People can see and change these details later in the app's Account screen, except the email. awoz-api reads them
with `GET /api/app/clients/by-account/:appUserId` and saves changes with `PATCH` to the same path, which sets all
of those fields at once (an empty one is cleared). Importance, notes, status, source and linked events are never
sent to the app and never changed by it. The app picks the country from a list, so
`country` is always its English name ("United States"); in the US and Canada `state` (the full name, e.g. "New
York") and `postalCode` are always set, and the phone number starts with the country's calling code. Invalid values, such as an unknown business type, get
`400` with `{"errors": [{"message": "…", "path": "businessType"}]}`.

#### Chats

Every question asked in the app's chat, and every answer, is kept under **VgemsAI App**:

- **Chat Sessions**: one per conversation, titled with its first question, with the client who asked, the number of
  messages, the time of the last one and the AI model. Once a conversation has been quiet for 30 minutes,
  awoz-api has the AI write a **summary and topics** for the sales team. Each client's page lists their sessions
  under **VgemsAI App Chats**, newest first: together they show what the person asks about over time.
- **Chat Messages**: every question and answer, with the model, tokens and answer time, and whether the AI declined.

Both are read-only in the admin panel (the app writes them), and can be deleted. **MongoDB deletes each message 90
days after it was sent, and each session 90 days after its last message** (a TTL index on `expiresAt`, created when
the CMS starts; MongoDB checks about once a minute). To keep chats longer or shorter, change
`CHAT_RETENTION_DAYS` in `src/collections/chatRetention.ts`; it applies to messages saved from then on. The app's
Privacy Policy says 90 days too, so change it there as well (see "Privacy policy and terms of use").

awoz-api uses these endpoints (`src/endpoints/appChat.ts`); it decides who is asking from the app login, and a
session only ever answers to the account that started it:

| Endpoint | What it does |
| --- | --- |
| `POST /api/app/chat-messages` | Saves a question (starting a session when there's none) or an answer; a question returns the session's last 50 messages |
| `GET /api/app/chat-sessions/to-summarize` | Sessions quiet for 30 minutes whose summary is missing or older than their last message |
| `POST /api/app/chat-sessions/:id/summary` | Saves the AI's summary and topics |
| `POST /api/app/accounts/delete` | When someone deletes their app account: deletes their chats, and their client while it's still an untouched app lead (status Lead, source "VgemsAI app"); otherwise the client stays, unlinked, with a note |

#### Market prices (Research tab)

The app's **Research** tab shows raw material prices, and lets people predict whether each one goes up or down next
month. The prices are kept under **VgemsAI App**:

- **Market Materials**: what the tab shows, in order: name, key (the app's name for it, e.g. `gold`), unit, an SF
  Symbols icon, whether it's a **highlight** (a chart under Highlight Trends and in the widget), and its **API Ninjas
  commodity** (`gold`, `silver`, `brent_crude_oil`, `platinum`, `palladium`, `copper`, … as in API Ninjas' Commodity
  Price API). Those six are added the first time the CMS starts; materials still named by their Yahoo Finance
  symbol (`GC=F` …, from the first version) get their API Ninjas name when the CMS starts. Untick **Active** to hide
  one and keep its prices; deleting one deletes its prices too. Don't change a key once people have voted: their
  predictions are kept under it.
- **Market Prices**: one price per material and day, the day's last. awoz-api saves them every 4 hours from API
  Ninjas, and the first time also fills in the last year (see its README, "Market prices and predictions"). The ten
  years before come from World Bank and U.S. EIA data (below). A price you add or correct here is marked **Entered
  by hand** and never overwritten. A material without an API Ninjas commodity only has the prices you enter.

**Adding the ten years before (once).** API Ninjas' history needs a premium plan, and awoz-api only asks it for a
year, so `scripts/market-history/` holds ten years of prices from open sources: World Bank monthly averages for gold,
silver, platinum and copper (Oct 2016 – Sep 2026), and the U.S. EIA's daily Brent price (Oct 2016 – Oct 2026).
`SOURCES.md` there says exactly what each is and its licence. Palladium has none: no openly licensed source was
found, so its chart starts with API Ninjas. Import them after deploying this version:

```bash
cd ~/payloadcms/apps/cms
./deploy/import-market-history.sh --dry-run   # only show what would happen
./deploy/import-market-history.sh             # about a minute for ~3,000 prices
```

Days that already have a price keep it, so running it again is safe. The World Bank's prices are licensed CC BY
4.0: the app credits them at the bottom of the Research tab. To add history for another material, put a
`<key>.csv` with the columns `date,price,source` in that folder and import again.

awoz-api uses these endpoints (`src/endpoints/appMarket.ts`); people's predictions are kept by awoz-api itself,
with their accounts:

| Endpoint | What it does |
| --- | --- |
| `GET /api/app/market` | The active materials with their latest two prices, their price at the end of each month for 10 years, and at the end of each week for the last year |
| `POST /api/app/market-prices` | Saves up to 1000 prices, one per material and day, e.g. `{"source": "api-ninjas", "prices": [{"material": "gold", "date": "2026-10-28", "price": 2680.5}]}`; answers how many were created, updated, unchanged and kept |

#### Products

The app's **Products** tab shows the Vigor website's catalog (**Vigor website → Products**), through awoz-api,
which searches, filters and sorts it for the app. `GET /api/app/products?locale=en`
(`src/endpoints/appProducts.ts`) gives awoz-api every product the website shows (published and not hidden), in
their sort order, with their photos' URLs, what they come in, their prices by combination and their company's
name and country. In another language (`es`, `fr`, `zh-Hant`) it gives the same products, as the website does:
each in that language where its translation is published, otherwise in English. What the app does with them:
[product options](https://github.com/atorpos/VgemsAI/blob/main/docs/features/PRODUCT_OPTIONS.md) in VgemsAI.

**Prices:** each product has an optional **Price (USD)**, per unit (piece, pair, parcel or strand), and optional
**Prices by combination** (see "Vigor website"). Only people signed in to the app see them; awoz-api leaves them
out for everyone else, and the website and the public API (`/api/vigor-products`) never get them, since only
logged-in editors can read those fields. Without a price the app says "price on request". As with any change to a
product, publish it to apply it.

#### Push notifications

**VgemsAI App → Push Notifications** sends notifications to the phones of app users. Write a title and a message,
choose the tab the app opens when it's tapped (**Opens**) and who gets it (**To**: everyone with the app, or chosen
clients; only clients with a **VgemsAI App Account** can be chosen). Under **Send**, choose **Now** or **At a set
time** (with its time zone) and save; **Not yet (draft)** keeps it for later.

awoz-api checks every minute for the ones whose time has come and sends them through Firebase to the phones that
are signed in with notifications on (awoz-api README: "Push notifications", which also has the Firebase setup). The
sidebar then shows its **Status** and how many phones it was sent to, how many Firebase accepted, and how many no
longer have the app (those are never sent to again).

- A notification goes out once: when it's sending or sent it can't be changed. **Duplicate** it to send it again;
  the copy starts as a draft.
- Deleting one that hasn't gone out yet cancels it.
- **Failed** comes with the reason, e.g. Firebase isn't set up on awoz-api. Fix it, then save the notification again
  with **Send: Now**.

awoz-api uses three endpoints (`src/endpoints/appPushNotifications.ts`): `GET /api/app/push-notifications/due` lists
the notifications due, with the app accounts of the chosen clients; `POST /api/app/push-notifications/:id/start`
marks one as sending (`409` if it no longer waits); `POST /api/app/push-notifications/:id/result` saves how it went.

#### Companies and chat

In the app, every account starts on its own. With a verified email (a code the app emails) people can create a
company, join one, add contacts and chat one to one: with anyone in their company, and with contacts from other
companies, who add each other by scanning a personal QR code (awoz-api README: "Companies and chat").

**Business → Organizations** shows the companies made in the app, with their email domain and their people, each
linked to their client record, and each company to the one under **Business → Companies** (see "Companies from
sign-ups"). You only decide its **Verification** and **Company on the list** (see "Verified companies"): awoz-api keeps the
rest up to date within a minute of every change, and a company deleted in the app is deleted here too. It uses `PUT` and `DELETE /api/app/organizations/:appOrganizationId`
(`src/endpoints/appOrganizations.ts`).

#### Chat reports

People can report a person or a message in the app's chats, and block anyone. **VgemsAI App → Chat reports** lists
the reports, with the message as it was when reported, what the reporter wrote, and both people (linked to their client
records). The App Store expects reports to be acted on within 24 hours. Open one, choose a **Decision** and save:

- **Dismiss**: nothing wrong.
- **Remove the message**: it shows as removed for both people.
- **Remove the message and suspend the sender**: also signs them out everywhere; they can no longer log in or chat.

Within a minute awoz-api carries the decision out, and the **Status** becomes **Done**; a decision can't be changed
after that. To lift a suspension, run on the API's PostgreSQL:
`UPDATE users SET suspended_at = NULL WHERE id = <VgemsAI App Account>;`.

awoz-api uses three endpoints (`src/endpoints/appChatReports.ts`): `POST /api/app/chat-reports` adds a report,
`GET /api/app/chat-reports/decided` lists the decisions waiting, and `POST /api/app/chat-reports/:id/applied` marks
one as done.

#### Privacy policy and terms of use

One **Privacy Policy** and one **Terms of Use** cover both the app and the Vigor website. They are ordinary pages
under **Pages**, for the iOS app and the Vigor website, with the slugs `privacy-policy` and `terms-of-use`, so
publishing an edit updates both at once:

- **The app:** the CMS shows every published page of the iOS app as a web page
  (`src/app/(frontend)/ios-app/[slug]/page.tsx`). That is the address to give App Store Connect (App Privacy →
  Privacy Policy URL; App Information → License Agreement or the description for the terms) and the address the
  app opens from Settings and the signup screen:

  ```
  SERVER_URL/ios-app/privacy-policy
  SERVER_URL/ios-app/terms-of-use
  ```

- **The Vigor website** shows every published page of the Vigor website at `/<slug>` in each of its languages, e.g.
  `/privacy-policy` and `/fr/privacy-policy`, and links to both from its footer (see "Vigor website"). The text is
  the same in every language, since pages aren't translated.

Drafts aren't shown anywhere, and a published edit shows up right away (on the website, once `VIGOR_WEBSITE_URL` is
set; otherwise within a minute). Links to another page (**Link → Internal link**) point to that page on each site.
The page's version history (**Versions** tab) keeps every earlier text.

**Adding them (once).** The first version of both texts is in `scripts/legal/`. Add them as drafts, then open each
one under **Pages**, replace every `[ADD CONTACT EMAIL]` and `[ADD STATE]` (the US state whose laws govern the
terms), and press **Publish**:

```bash
cd ~/payloadcms/apps/cms
./deploy/import-legal-pages.sh --dry-run   # only show what would happen
./deploy/import-legal-pages.sh
```

A page that already exists with the same slug is skipped, so running it again keeps your edits. If you added the
app-only first version earlier, `--update` saves the current text, which also covers the website, as a new draft of
each page (the published version stays live until you publish it, and the earlier text stays under **Versions**).
Fill in the `[ADD …]` spots again, then publish:

```bash
./deploy/import-legal-pages.sh --update
```

**Updating them.** Edit the page under **Pages** and change the "Last updated" date at the top, then publish. When the
app or the website starts collecting something new or uses a new service (another AI provider, analytics tool,
payments), update the Privacy Policy, and for the app the answers in App Store Connect → App Privacy, before releasing
that version. Tell users in the app, on the website or by email before significant changes take effect, as both
texts promise.

## The HockeyPoolCap app

The HockeyPoolCap app (iOS and Android, no website) has its own backend, the HockeyPoolCap API (atorpos/HockeyPoolCap-API,
Spring Boot), and uses this CMS for its content the way the VgemsAI app does: each person's profile, and the fantasy
league they save to their account:

```
 iPhone / Android ── email + password, Bearer token ──► HockeyPoolCap API ── X-API-Key: HOCKEY_API_KEY ──► this CMS
  profile, fantasy league                                 (login, NHL data,    /api/hockey/members/:appUserId
                                                           points)              /api/hockey/members/:appUserId/fantasy-league
                                                                                /api/hockey/members/:appUserId/fantasy-teams
```

People log in with the API, which keeps their email and password. Their profile lives here under
**HockeyPoolCap App → Members**, one per account: name and email (copies from the app, read-only here), **display
name** (shown to other pool members), **favorite team** (an NHL abbreviation such as `TOR`), phone, and city,
state/province and country, plus **notes** that only the team sees. The **HockeyPoolCap Account** in the sidebar is the
account's ID in the API.

- The API adds a member after each signup, within 30 seconds, and saves every change people make on the app's profile
  screen. Members can't be created here.
- **The app reads the profile from here each time the profile screen opens**, so what you change here (e.g. an
  inappropriate display name) shows in the app right away. Notes are never sent to the app.
- Deleting an account in the app deletes its member here. Deleting a member here doesn't delete the account: the app
  then shows an empty profile, and the member comes back the next time the person saves their profile or name.
- **Fantasy leagues** (HockeyPoolCap App → Fantasy Leagues, and on each member): the fantasy league someone set up in
  the app, with every team in it. For now each person has one league, with **one team of their own** (checked **Their
  team**; the app shows it as "My Team") and the teams they play against, which they add themselves, each with who runs
  it (**Manager**). Each team keeps the NHL players on it, each by his ID in the API, with his name, position and team
  as they were when picked. Only one team can be theirs: saving a second is refused. The API adds the member the first
  time someone saves their league.
- **Team points** (each team's **Total Points**, **Counted Through** and **Points by Day**): every night at 3:30
  Eastern the API adds the day's fantasy points of the players on each team then, so a player traded away keeps the
  points he earned with the team he earned them for. The first night a team is counted it starts from its players'
  points so far this season. **Change Total Points to correct an error**: the next night adds to what you set (your
  change isn't listed under Points by Day). The app shows these totals in the standings, and each player's points
  counted on the phone. Leagues kept on a phone (people not signed in) aren't here and add up their players' points.
- **Fantasy teams** (HockeyPoolCap App → Fantasy Teams): the separate teams the app saved until it had leagues. Older
  versions of the app still use them; the new one offers to move each into the league.
- Deleting a member, here or by deleting the account, deletes their fantasy league and teams. People who use the app
  without an account keep their league on the phone, never here.

**Connecting the API (once):** generate a key with `openssl rand -hex 32`, set it as `HOCKEY_API_KEY` in this
server's `.env` and as `PAYLOAD_API_KEY` on the HockeyPoolCap API (with this CMS's address as `PAYLOAD_URL`), and
redeploy both. It's a different key from `APP_API_KEY`, so each backend only opens its own endpoints. While
`HOCKEY_API_KEY` is empty every `/api/hockey/...` endpoint answers `404`, and the API keeps profiles until it's set.

The API uses these endpoints (`src/endpoints/hockeyMembers.ts`, `src/endpoints/hockeyFantasyLeague.ts`,
`src/endpoints/hockeyFantasyTeams.ts`):

| Endpoint | What it does |
| --- | --- |
| `PUT /api/hockey/members/:appUserId` | Adds or updates a member: `{name, email, profile}`. Without `profile` (or `null`), the profile stays as it is; with it, every profile field is set, so one left out is cleared. `201` when added, `200` when it existed |
| `GET /api/hockey/members/:appUserId` | The member, without the notes; `404` when there's none |
| `DELETE /api/hockey/members/:appUserId` | Deletes the member with its fantasy league and teams; `204` whether or not there was one |
| `GET /api/hockey/members/:appUserId/fantasy-league` | The member's league; `404` when there's none (or no member) |
| `PUT /api/hockey/members/:appUserId/fantasy-league` | Sets up or replaces the league, all at once: `{name, teams: [{id, name, manager, mine, players: [{playerId, fullName, position, team}]}]}`, at most 20 teams of 40 players, one `mine`. A team sent with its `id` keeps it; one without is added. `201` when set up, `200` when changed; `404` when there's no member |
| `GET /api/hockey/fantasy-leagues?page=&limit=` | Every league, a page at a time (100 at most): `{docs: [{id, name, teams: [{id, name, playerIds, points, pointsThrough}]}], page, hasNextPage}`, for the nightly count |
| `POST /api/hockey/fantasy-leagues/:id/points` | Adds a night's count: `{teams: [{teamId, from, through, days: [{date, points}]}]}`, or for a team not counted yet `{teamId, from: null, through, start}`. A team no longer counted through `from` is skipped, so a count is never added twice: `{teams: [{teamId, status: added / skipped / missing, points}]}` |
| `DELETE /api/hockey/members/:appUserId/fantasy-league` | Deletes the league; `204` whether or not there was one |
| `GET /api/hockey/members/:appUserId/fantasy-teams` | The member's teams, newest first: `{docs: [team]}`; none when there's no member |
| `POST /api/hockey/members/:appUserId/fantasy-teams` | Adds a team: `{name, league, players: [{playerId, fullName, position, team}]}`, at most 40 players. `201`; `404` when there's no member |
| `GET`, `PUT`, `DELETE /api/hockey/members/:appUserId/fantasy-teams/:teamId` | One of the member's teams; `PUT` replaces it with the same body as the `POST`. `404` for another member's team |

A league is answered as `{id, name, teams: [{id, name, manager, mine, points, pointsThrough, players: [{playerId,
fullName, position, team}]}], createdAt, updatedAt}` (a saved team keeps its points; `null` until counted), a team from before leagues as `{id, name, league, players: [...], createdAt, updatedAt}`.

```bash
curl -X PUT -H "X-API-Key: $HOCKEY_API_KEY" -H 'Content-Type: application/json' \
  -d '{"name": "Oskar Wong", "email": "oskar@example.com", "profile": {"displayName": "Oz",
       "favoriteTeam": "TOR", "phone": "+1 416 555 0123",
       "location": {"city": "Toronto", "state": "Ontario", "country": "Canada"}}}' \
  https://cms.example.com/api/hockey/members/1
# {"appUserId": 1, "displayName": "Oz", "email": "oskar@example.com", "favoriteTeam": "TOR", "id": "…",
#  "location": {"city": "Toronto", "country": "Canada", "state": "Ontario"}, "name": "Oskar Wong",
#  "phone": "+1 416 555 0123", "updatedAt": "…"}
```

Invalid values, such as a display name over 40 characters or a team that isn't an abbreviation, get `400` with
`{"errors": [{"message": "…", "path": "favoriteTeam"}]}`.

### Push notifications to the HockeyPoolCap app

**HockeyPoolCap App → Push Notifications** works like the VgemsAI app's (see "Push notifications" under "The VgemsAI
app"): write a title and a message, choose the tab the app opens when it's tapped (**Opens**: Home, Teams, Players,
Fantasy or Settings) and who gets it (**To**):

- **Everyone with notifications on**
- **Fans of chosen teams**: the phones with one of those teams among their favorite teams in the app (up to three
  each)
- **Chosen members**: on the phones they're signed in on

Under **Send**, choose **Now** or **At a set time** and save. The HockeyPoolCap API checks every minute for the ones
due and sends them through Firebase to the phones it keeps (the API's README: "Push notifications", which has the
Firebase setup); the sidebar then shows how it went. Sent ones are locked (**Duplicate** to send again), deleting one
that hasn't gone out cancels it, and **Failed** comes with the reason, e.g. no Firebase service account on the API.

The **daily game recaps** aren't written here: the API sends each phone one by itself every morning (its favorite
teams' results, its favorite players' points, wins and shutouts, and its fantasy team's points).

The API uses these endpoints (`src/endpoints/hockeyPushNotifications.ts`), with `X-API-Key: <HOCKEY_API_KEY>`:
`GET /api/hockey/push-notifications/due` lists the notifications due, with the chosen teams or the members' accounts
in the API (`appUserIds`); `POST /api/hockey/push-notifications/:id/start` marks one as sending (`409` if it no longer
waits); `POST /api/hockey/push-notifications/:id/result` saves how it went (phones attempted, accepted by Firebase,
failed, rejected, removed); `POST /api/hockey/push-notifications` queues a breaking trade's notification (below).

**Breaking trades** (category *Breaking trade*) aren't written here: the API makes one once an operator approves it
on the trade's screen (NHL Data → Trades), for **everyone with breaking news on** or the **fans and followers of the
trade's teams and players**. It's sent within a minute, only to phones with breaking news on, each phone once per
trade, and tapping it opens the trade in the app. The same approval sent twice makes one notification
(`deliveryEventId`), and it can't be changed or sent again here.

### NHL trades and their articles

**NHL Data → Trades** follows each NHL trade the HockeyPoolCap API found in the league's official trade tracker (every
five minutes) or an admin entered: its status (detected, verified, applied, cap checked, article waiting, published,
notifications waiting, completed; or needs review, failed, reverted), why it waits, each stage's time from the
announcement, what moved and how sure each detail is (confirmed by an official source, inferred from HockeyPoolCap's
data, or unresolved), each team's cap before and after, the official sources, and its full history (the API's README:
"NHL trades"; its `docs/wiki/Trades.md` has the whole process and the runbook). From there:

- **Settle** an unresolved asset from the official sources (a player's NHL ID, a pick's original team, the conditions
  as written), then **Reprocess**. **Read the tracker now** checks for new trades.
- **Revert** puts the players, picks and retained salary back as they were; **Delete** removes a trade that changed
  nothing (e.g. a tracker line entered by hand instead).
- **Notifications**: send a **test** to one phone (its device ID or installation ID), then **Approve** an audience: the
  screen shows the phones it reaches now and the text. Approving is recorded with your email. Only once the article is
  published; never during development or testing.

**HockeyPoolCap App → Trade Articles** has each trade's article, written by the API as a draft from the verified
data: facts, and a "What comes next" analysis worked out by rules (marked as such, with a note the app shows). Check it
against the sources, edit it if needed, and set **Status** to *Published*: the app shows it, and the trade's
notifications can be approved. Once you change it, the API keeps your text and only updates its checks
(*Verification*, *Findings*), cap figures and sources. An article whose trade needs review can't be published.

The API uses `PUT /api/hockey/trade-articles/by-trade/:tradeId` (writes or updates the draft),
`POST .../publish` (only with the API's `TRADES_AUTO_PUBLISH=true` and nothing inferred or noted) and `GET` of the same
(for the app), with `X-API-Key: <HOCKEY_API_KEY>` (`src/endpoints/hockeyTradeArticles.ts`). The Trades screen's actions
go to the API's `/api/v1/admin/trades` endpoints with `HOCKEY_API_ADMIN_KEY` (`src/endpoints/nhlTrades.ts`).

## NHL data

The HockeyPoolCap app's NHL teams, players, stats and contracts live in the HockeyPoolCap API's PostgreSQL database,
not here. The **NHL Data** group in the sidebar has screens to look through them and correct them; they read from the
API and save to it, so nothing is copied into this CMS:

```
 NHL Data screens ── logged-in user (2FA) ──► this CMS ── X-API-Key: HOCKEY_API_ADMIN_KEY ──► HockeyPoolCap API
  /admin/nhl/...                              /api/nhl-data/...                                /api/v1/admin/... → PostgreSQL
```

- **Teams** (`/admin/nhl/teams`): every team with its logo; a team's standing this season (record, points, ranks,
  streak, last ten, home and road), its name, city, conference and division, its salary cap this season and next as
  last worked out (with a button to work it out again), and its players with their photos, cap hits and what each
  contract **counts on the cap** now: all of it for a player who's up, nothing for a prospect, and for a player in
  the minors only the part above the buried amount (the league's minimum salary plus $375,000: $1,225,000 in 2026-27),
  as the API works it out (`buriedCapHit` of `GET /api/v1/teams/{team}/cap`). An API from before buried contracts
  shows "—" there for players in the minors.
- **Players** (`/admin/nhl/players`): search by name, team, position and roster status; a player's photo, birthplace,
  height, weight and NHL ID (linked to NHL.com); his name, position, shoots/catches, number, birth date and country,
  team, roster status and draft; his **season stats**, which the app's top players and fantasy points come from; and
  his **career** (below).
- **Import** (`/admin/nhl/import`): the import from the NHL's own stats service, which the HockeyPoolCap API runs
  every day: the standings, each team's roster and prospects, and every player's page (bio, draft, stats for each team
  and season, awards). Start one now, for every team or one, follow its progress, and see what the last one did and
  what failed. A full import reads about 1,400 players' pages, so it takes several minutes.
- **Review** (`/admin/nhl/review`): the players whose career the HockeyPoolCap API's research script found with
  Claude (its `scripts/research`), waiting to be checked; also those verified and those never researched, by team.
- **Career**, on each player's screen: his stat line for each team in each season (regular season and playoffs) and
  his awards come from the NHL, marked NHL, and the daily import replaces them. His contracts (with each season's
  salary, bonuses and clause and the teams that kept part of the cap hit) and transactions (the draft, trades with what
  each side got, signings...) come from the research script, with its sources and what it wasn't sure of: check them
  and correct them. Achievements added here (All-Star Games, medals...) stay. **Save** replaces the whole career in
  the API and adds each season's regular-season lines up into his season stats; **Save and mark verified** also takes
  him off the Review list. What the API couldn't use (e.g. a team it doesn't know) is listed after saving.
- **The daily import from the NHL** updates names, numbers, teams, bio, draft, stats and awards every morning. What you
  change in Details is kept from it ("Kept" next to the field), unless you untick "Keep my changes from the daily
  import". "Let the import update them again" hands those fields back to the NHL. Contracts and transactions are never
  imported: they come from the research script.
- Saving sends only the fields you changed. A field can't be emptied here; to take a player off his team, set his
  roster status to Free agent or Retired.

The screens are custom admin views (`src/components/NhlData`, registered in `payload.config.ts`), so they're not
collections. They save through `src/endpoints/nhlData.ts`, which only logged-in users may call, and
`src/nhl/hockeyApi.ts` calls the API from the server, so the key never reaches the browser. The career editor is
`CareerEditor.tsx`; it saves through `PUT /api/nhl-data/players/:id/career`.

**Connecting the API (once):** generate a key with `openssl rand -hex 32`, set it as `HOCKEY_API_ADMIN_KEY` in this
server's `.env` and as `ADMIN_API_KEY` on the HockeyPoolCap API, with the API's address as `HOCKEY_API_URL` here (e.g.
`https://hockey.awoz.co`), and redeploy both. It's a different key from `HOCKEY_API_KEY`, which goes the other way (the
API calling this CMS). Until it's set, the screens say what's missing.

## HockeyPoolCap accounts

The Hockolic app's accounts (sign-in, password, two-step sign-in, passkeys) live in the HockeyPoolCap API's
PostgreSQL database, with names and emails encrypted there. The **HockeyPoolCap Accounts** group in the sidebar shows
and changes them through the API's `/api/v1/admin/users` endpoints, with the same key as the NHL Data screens
(`HOCKEY_API_URL`, `HOCKEY_API_ADMIN_KEY`); none of it is stored in MongoDB:

```
 HockeyPoolCap Accounts ── logged-in user (2FA) ──► this CMS ── X-API-Key ──► HockeyPoolCap API
  /admin/hockey-accounts/...                        /api/hockey-accounts/...  /api/v1/admin/users/... → PostgreSQL
```

- **Accounts** (`/admin/hockey-accounts`): every account, newest first, with its status, two-step sign-in, number of
  passkeys and last sign-in; search by part of the name or email.
- **An account** (`/admin/hockey-accounts/:id`):
  - change the **name** or **email** (the email is what they sign in with; one another account has is refused);
  - **turn the account off**: they're signed out on every device at once and can't sign in until it's turned on again;
  - turn **two-step sign-in** off, e.g. when they lost access to their email (only they can turn it on, in the app,
    since it checks a code sent to their email);
  - see their **passkeys** and remove one, e.g. from a lost phone;
  - **sign out everywhere**, and **email a password reset code** (the same as "Forgot password?" in the app);
  - when they signed up, last signed in and changed their password, and a link to their member (profile and fantasy
    league) in HockeyPoolCap App → Members.
- The password is never shown: the API only keeps a hash of it. Whether an account is an admin of the API comes from
  `ADMIN_EMAILS` on the API's server and is shown, not changed, here.
- Every logged-in CMS user can use these screens, as with NHL Data.

## Two-factor authentication

Every account must use an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password,
Authy, …) in addition to its password. No email or SMS service is involved.

- **First login after deploying:** after the password, `/admin/2fa` shows a QR code. Scan it, enter the
  6-digit code, and store the 10 backup codes shown once (e.g. in a password manager). Set this up right
  after deploying: until an account has done so, anyone with its password could set it up instead.
- **Every login:** after the password, enter the current code from the app, or a backup code (each works
  once).
- **New phone:** open `/admin/2fa` while logged in, enter a current code or a backup code, press **Reset
  two-factor**, then scan the new QR code.
- **5 wrong codes** lock the code check for 15 minutes. A code is accepted only once, and a verified login
  asks again after 12 hours.

How it works: `src/proxy.ts` checks every `/admin` and `/api` request that carries a login token. Unless
the request also has the `payload-2fa` cookie for that login session (signed with `PAYLOAD_SECRET`), admin
pages redirect to `/admin/2fa` and API requests get `403`. Requests without a login token, like the
website reading published posts, are not affected. The authenticator secret is stored encrypted with
`PAYLOAD_SECRET`, backup codes only as hashes, and neither can be read through the API. Changing
`PAYLOAD_SECRET` therefore makes every account set up two-factor again (after the reset below).

**Lost the phone and the backup codes?** Reset the account from the app server; it must set up two-factor
again at the next login:

```bash
cd ~/payloadcms/apps/cms
docker run --rm mongo:8 mongosh "$(grep '^DATABASE_URL=' .env | cut -d= -f2-)" --quiet --eval '
  db.users.updateOne({ email: "you@example.com" }, {
    $set: { twoFactorEnabled: false },
    $unset: { twoFactorSecret: "", twoFactorPendingSecret: "", twoFactorBackupCodes: "",
              twoFactorLastStep: "", twoFactorFailedAttempts: "", twoFactorLockUntil: "" },
  })'
```

The codes depend on the server clock. EC2 keeps it in sync by default; if codes are always rejected,
check `timedatectl` on the app server.

### Passkeys

A passkey (Face ID, Touch ID, Windows Hello, a phone or a security key) signs you in with one prompt,
without the password or the 6-digit code. It counts as two-factor because the device also checks it's
you (PIN, fingerprint or face), and it only works on this CMS's own address, so it can't be phished.

- **Add one:** sign in with the password and code, open `/admin/2fa`, optionally name the passkey (e.g.
  "Work laptop") and press **Add a passkey**. Up to 10 per account. Each one is listed with when it
  was added and last used.
- **Sign in:** press **Sign in with a passkey** under the login form.
- **Lost the device:** sign in with the password and code (or a backup code) and press **Remove** next
  to that passkey on `/admin/2fa`.

Passkeys need `SERVER_URL` to be the `https://` address you open the admin at (or
`http://localhost` for local development). With any other `SERVER_URL` the button is hidden and the
passkey endpoints answer `503`. A passkey belongs to the host in `SERVER_URL`: moving the CMS to
another domain means adding passkeys again.

How it works: the browser signs a one-time challenge with the passkey, and `src/passkeys` checks that
signature with the public key saved when the passkey was added. It starts a login session as a password
login does and sets the two-factor cookie for it (12 hours). Payload's lock after too many wrong
passwords applies to passkey sign-ins too. Adding or removing a passkey needs a session that passed
two-factor. Passkeys are stored on the user (`passkeys`) and can't be read through the API. The reset
command above leaves them in place; to remove an account's passkeys as well, add `passkeys: ""` to its
`$unset`. See [the feature spec](docs/features/passkey-login.md) for the endpoints and checks.

## Email

Payload sends "forgot password" emails. Without an email service it only writes them to the log
(`docker compose logs cms`). It sends them over SMTP, with the same settings as awoz-api and the Vigor website, e.g.
through Amazon SES (setting up SES step by step: awoz-api's README, "Email with Amazon SES"):

1. **Verify the sender's domain** with the mail service. In SES: _Configuration → Identities → Create identity →
   Domain_, with Easy DKIM, and add the DNS records it shows. While SES is in the sandbox, it only sends to verified
   addresses and domains.
2. **Create SMTP credentials.** In SES: _SMTP settings → Create SMTP credentials_, and copy the SMTP user name and
   password (shown once). They aren't AWS access keys, and work only in that SES region.
3. **Add to `.env`** and run `./deploy/deploy.sh`:

   ```bash
   SMTP_HOST=email-smtp.<region>.amazonaws.com   # the SMTP endpoint SES shows
   SMTP_USERNAME=…
   SMTP_PASSWORD=…
   EMAIL_FROM_ADDRESS=cms@example.com            # on the domain verified in step 1
   EMAIL_FROM_NAME=Payload CMS
   ```

   The CMS uses STARTTLS on port 587, checks the server's certificate and never falls back to an unencrypted
   connection. For port 465, add `SMTP_PORT=465` and `SMTP_SECURITY=tls`; `SMTP_SECURITY=none` is only for a mail
   server on the same machine.

4. **Test:** log out, choose **Forgot password?**, and enter your email. The link in the email opens
   `SERVER_URL/admin/reset/…`, is valid for one hour and works once. After choosing a new password you still
   need your two-factor code.

Payload sends at most one reset email per account every 15 seconds, and answers the same way for unknown
addresses, so the form doesn't reveal which accounts exist. If no email arrives, look in `docker compose logs cms`:

- `Emails can't be sent: …` (at startup and on each try) names a missing or wrong setting.
- `The mail server didn't take the email: …` gives the server's answer, with addresses shown as `<address>`:
  `535 Authentication Credentials Invalid` means wrong SMTP credentials, or ones from another SES region;
  `554 Message rejected: Email address is not verified` means the sender's domain isn't verified, or SES is still in
  the sandbox and the recipient isn't verified.

The SES console's _Account dashboard_ shows how many emails were sent.

## EDMs

Marketing emails to clients, under **Marketing** in the admin panel. They go out over the SMTP settings of "Email", e.g.
Amazon SES. Everything here is private: only logged-in users can read it.

- **EDM Contacts**: the clients an EDM can go to, by country, permission and email check, with the last EDM each got;
  and in two more lists those who have an email address but aren't chosen, and those never to be emailed.
- **EDMs**: write one or paste its HTML, record its web page (**EDM page URL**), look at it under **Preview**, send
  yourself a test, choose who gets it, and send it now or at a set time.
- **Sent EDMs**: one line per EDM and contact: sent, refused, left out, bounced, marked as spam or unsubscribed.
- **Do-Not-Email List**: addresses no EDM goes to. Unsubscribing, a bounce or a complaint adds one by itself. It's kept
  by address, so it still counts after a client is deleted or imported again. Other emails, e.g. sign-in codes, aren't
  affected.
- **Settings**: your company, the sender, your postal address, and how many emails go out per minute.

### Who gets one

A client needs **Can receive EDMs**, an email address that isn't on the do-not-email list, and no **Permission: Do not
contact** (also not on another client with the same address). An EDM goes to all of them, to those in some countries, or to
chosen ones; to each address once.

On each EDM you also choose, with no default, between **Only contacts who agreed** (**Permission: Agreed** on the client,
with how and when) and **Also contacts without permission on record**. Many countries only allow marketing emails with
consent, or to existing customers under conditions, e.g. Canada, the UK, the EU, Australia and Singapore. The CMS can't
decide that for you: it keeps who chose what.

### Before the first one

1. Set up "Email", and get the mail service's permission for marketing emails. With SES, production access is granted for
   the use you described: if you only described sign-in codes and other transactional emails, tell AWS support that you now
   also send marketing emails, to whom, and how people unsubscribe.
2. Under **Marketing → Settings**, fill in the sender's name and your postal address. Consider a sender address on a
   subdomain of its own, e.g. `news@news.example.com`, verified in SES too.
3. Set up the bounce reports below.
4. Start small, e.g. with one country, and look at the results before the next one.

### Bounces and complaints

SES watches how many addresses bounce (it wants less than 5 %) and how many people press "Spam" (less than 0.1 %), for the
whole account: above that it can stop **all** its emails, the app's sign-in codes too. Let SES report them to the CMS:

1. In the AWS console, **SNS → Topics → Create topic**: Standard, in the same region as SES. Under **Access policy**, let
   SES publish to it, with your region, account ID, topic and the name of the configuration set of step 4:

   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       {
         "Sid": "AllowSES",
         "Effect": "Allow",
         "Principal": { "Service": "ses.amazonaws.com" },
         "Action": "sns:Publish",
         "Resource": "arn:aws:sns:us-east-1:111122223333:edm-reports",
         "Condition": {
           "StringEquals": {
             "AWS:SourceAccount": "111122223333",
             "AWS:SourceArn": "arn:aws:ses:us-east-1:111122223333:configuration-set/edm"
           }
         }
       }
     ]
   }
   ```

   “Policy Error: null” means that a value is wrong, mostly that `Resource` isn't this topic's own ARN.
2. Add its ARN to `.env` as `SES_EVENTS_TOPIC_ARN` and run `./deploy/deploy.sh`.
3. On the topic: **Create subscription**, protocol HTTPS, endpoint `https://<your CMS>/api/edm/ses-events`, raw message
   delivery **off**. The CMS confirms it by itself within a minute (**Status: Confirmed**).
4. **SES → Configuration sets → Create set**, then **Event destinations → Add destination**: Hard bounces and
   Complaints, to this SNS topic.
5. Add the set's name to `.env` as `SES_CONFIGURATION_SET` and deploy again, or make it the default configuration set of
   your domain's identity: then the app's emails are reported too.
6. Test it: send a test EDM to `bounce@simulator.amazonses.com`. The address appears on the do-not-email list.

The CMS checks the signature of each report and only takes those of your topic.

An EDM stops by itself (**Stopped**, with the reason) when more than 5 % of at least 20 emails bounced, two people marked it
as spam, or the mail server refused five in a row. **Continue sending** goes on with those who haven't got it yet.

### How they're sent

The server looks for EDMs to send every minute, and sends as many as **Settings** allows. An EDM has one line per address,
taken by one server at a time, so nobody gets it twice, also with several servers or after a restart. An email that was
being handed over when the connection broke is marked **May have been sent** and not sent again. When the mail server
can't be reached, it tries again every minute, 15 times. An EDM more than 12 hours late, e.g. because the server was off,
waits for you to press **Continue sending**. On a copy of the database, leave `SMTP_HOST` empty: then nothing is sent.

Once it goes out, an EDM can no longer be changed or deleted: it's the record of who got it. **Duplicate** it for the
next one.

Every EDM ends with why they get it, your postal address and an unsubscribe link, also when you pasted the HTML, and carries
the headers for the mail app's own Unsubscribe button. The link opens a page with a button, as mail filters open every
link; it works without logging in and doesn't expire. It's made with `PAYLOAD_SECRET`: with a new secret, the links in
earlier EDMs stop working.

In the subject and the text, `{{name}}` and `{{company}}` are the contact's; `{{name|there}}` says what to write without a
name. In pasted HTML, `{{page}}` is the EDM page and `{{unsubscribe}}` the unsubscribe link.

Images need an address of their own, `https://…`: from **Media** here, or your website. Images inside the HTML itself
(`src="data:image/…"`, as some design tools export them) aren't shown by Gmail and Outlook. The CMS says so in the EDM's
sidebar once it's saved, and doesn't send such an email, not even as a test; nor one over 100 KB, whose end, with the
unsubscribe link, Gmail cuts off.

## Troubleshooting

| Symptom                                                                  | Cause / fix                                                                                                                                                                 |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Login succeeds but you're bounced back to login, or API calls return 403 | `SERVER_URL` doesn't exactly match the browser URL (http vs https, IP vs domain, port). Fix `.env` and redeploy.                                                            |
| `/api/health` → `503` / logs say `cannot connect to MongoDB`             | Run `./deploy/check-db.sh`. Timeout → security group or `bindIp`. `Authentication failed` → user/password/`authSource`, or an un-encoded special character in the password. |
| Build killed / `exit code: 137`                                          | Out of memory. Use an 8 GB instance or check that swap is on (`swapon --show`).                                                                                             |
| Caddy can't get a certificate                                            | DNS doesn't point at the instance yet, or port 80/443 is closed. Check `docker compose logs caddy`.                                                                         |
| Upload fails: `Could not load credentials` / `AccessDenied`              | S3 access. Check that the IAM role is attached with the policy above and that the metadata hop limit is 2, or set the key pair in `.env`.                                   |
| Upload of a file over 10 MB fails: `Something went wrong` (500)          | `docker compose logs cms` says `Request body exceeded 10MB`. Fixed in `next.config.ts`: redeploy. Files may be up to 50 MB (`src/requestSizeLimit.ts`, `fileSize`).         |
| Upload works but images are broken (403)                                 | The files aren't public. Add the bucket policy (and untick the bucket-policy public-access blocks), or check the CloudFront origin access settings.                         |
| Personal website only shows a change after a minute                      | `docker compose logs cms` shows `Could not revalidate`: `401` means the two secrets differ; `ECONNREFUSED` or a timeout means `WEBSITE_URL` is wrong.                       |
| Personal website still shows its Markdown version of a page              | The page (or Site settings) was never saved in the CMS. Open it in the admin panel and save it, or run the import.                                                          |
| Uploaded photos get no AI title, description or tags                     | `docker compose logs cms` says `Could not write the texts of … with AI` and why, e.g. a wrong `OPENAI_API_KEY` (401), no credit (429) or a model without image input (400). |
| **Generate with AI** says to set `OPENAI_API_KEY`                        | The key isn't in the running container. Add it to `.env` and run `./deploy/deploy.sh` (`docker compose restart` doesn't read `.env` again).                                 |
| A photo or album isn't on the website                                    | It (or the photo's album) is a draft: publish both.                                                                                                                         |
| Vigor website only shows a change after a minute                         | The same, for `VIGOR_WEBSITE_URL` and `VIGOR_WEBSITE_REVALIDATE_SECRET` (the website's `REVALIDATE_SECRET`).                                                                |
| A page can't use a slug that another site's page uses ("invalid: slug")  | The database still has the index from before the Sites field. Remove it as described in "Pages for several websites and apps".                                              |
| A new Vigor product shows in English but not in the other languages      | It is published in English only. Open it and use the arrow next to **Publish in English** → **Publish all locales**.                                                        |

## Running the Docker stack on a laptop

To try the CMS the same way it runs on EC2 (the same scripts, the same containers), with MongoDB
installed on the laptop:

1. Install Docker Desktop (Mac, Windows) or Docker Engine (Linux). In Docker Desktop, give it at least
   **8 GB of memory** (Settings → Resources): building the admin panel needs about 6 GB. On Windows, run
   the scripts in WSL.
2. In `apps/cms/.env` (no need to copy `.env.example`):

   ```bash
   DATABASE_URL=mongodb://host.docker.internal:27017/payload
   PAYLOAD_SECRET=<openssl rand -hex 32>
   SERVER_URL=http://localhost
   SITE_ADDRESS=:80
   ```

   `host.docker.internal` is how containers reach the laptop: inside a container, `127.0.0.1` is the
   container itself. If your MongoDB has a user, use
   `mongodb://<user>:<password>@host.docker.internal:27017/payload?authSource=admin`.

   **Linux only:** MongoDB must also listen on Docker's bridge address. In `/etc/mongod.conf`, set
   `bindIp: 127.0.0.1,172.17.0.1` and restart it (`sudo systemctl restart mongod`). Docker Desktop needs
   nothing.
3. Check the connection, then build and start (the first build takes 10–20 minutes on a laptop):

   ```bash
   ./deploy/check-db.sh
   ./deploy/deploy.sh
   ```

4. Open http://localhost/admin, create the first user and set up two-factor (see "Two-factor
   authentication").

Caddy takes ports 80 and 443; if another program uses them, `deploy.sh` stops with "port is already
allocated". `docker compose down` stops the CMS; the content stays in MongoDB and uploads in the
`payload-cms_media` volume. `deploy/setup-app-server.sh` is only for a fresh EC2: don't run it on a laptop.

**The Vigor website on the same laptop.** Run it in Docker too, on another port, and point the two at
each other through `host.docker.internal`:

- In the website's folder: a `.env` with `HOST_PORT=8080`, and in its `server/.env`
  `PAYLOAD_URL=http://host.docker.internal` (for its server) and `PAYLOAD_PUBLIC_URL=http://localhost`
  (for images in the browser). Then `docker compose up -d --build` and open http://localhost:8080.
- Copy its content into the CMS from here: `./deploy/import-vigor.sh http://host.docker.internal:8080`.
  Do it while the website still shows its own content, i.e. before setting `PAYLOAD_URL`, or with
  `PAYLOAD_URL` left empty for a moment.
- Optional, to refresh the website on every change: `VIGOR_WEBSITE_URL=http://host.docker.internal:8080`
  and the shared `VIGOR_WEBSITE_REVALIDATE_SECRET` in this `.env`, then `./deploy/deploy.sh`.

## Local development

```bash
cd apps/cms
cp .env.example .env               # DATABASE_URL=mongodb://127.0.0.1/payload, SERVER_URL=http://localhost:3000
pnpm install                       # installs the published payload@canary matching this branch's version
pnpm dev                           # http://localhost:3000/admin
```

To run against this branch's packages locally instead, build them from the repo root
(`pnpm build:core`), run `node apps/cms/scripts/pack-local-packages.mjs`, then `pnpm install`
in `apps/cms`. That rewrites `apps/cms/pnpm-workspace.yaml`, so don't commit that change.
After changing collections or fields, run `pnpm generate:types` and `pnpm generate:importmap`.

Test the production image locally:

```bash
docker compose build && docker compose up
```

## Keeping the branch up to date with upstream Payload

Everything here lives in `apps/cms` and nothing outside it was modified, so merging upstream
`main` into this branch won't conflict with it. After a merge that bumps the version, update
the `4.0.0-canary.*` versions in `apps/cms/package.json` (only used for local `pnpm install`;
the Docker build always uses the packages from the branch). Then redeploy.
