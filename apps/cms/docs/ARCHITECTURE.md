# Deployable CMS architecture

Scope: this repository, a standalone Payload app that installs Payload from npm. See [README](../README.md) for detailed domain and deployment guides and [config](../src/payload.config.ts) for the actual registered collections/endpoints.

```mermaid
flowchart LR
  VG["VgemsAI"] --> A["Spring Boot API"]
  HC["Hockolic"] --> H["HockeyPoolCap API"]
  A <-->|"App integration"| CMS["Payload CMS / Next.js"]
  H <-->|"Hockey integration and admin proxy"| CMS
  W["Websites"] <-->|"Content and revalidation"| CMS
  Admin["CMS admin / 2FA"] --> CMS
  CMS --> DB["Private MongoDB"]
  CMS --> Media["Media volume or optional S3"]
  CMS --> External["SendGrid / maps / Flickr / other providers"]
```

## Ownership
| Domain | CMS responsibility | External boundary |
| --- | --- | --- |
| Vigor catalog, sites and legal pages | Localized collections/globals, publication and media | Website and app consume content |
| Events and exhibitors | Events, companies, event links, evidence, matching and discovery status | Spring Boot discovery/import caller |
| Clients, organizations, AI chats | Selected mirrored records, AI chat history and reports | Spring Boot owns account auth and durable business chat |
| Market | Materials, price history and editorial articles | Spring Boot supplies prices and draft research |
| Hockey | Member/fantasy content, push queue, trade articles | HockeyPoolCap API owns master NHL data, trade state and account operations |
| App sites and personal website | Pages, projects, posts, photos, offer codes | Website clients and revalidation |
| Media | Uploads, Sharp variants, local volume or configured S3 | Storage access is controlled by app config |

## Code and operational boundaries
- src/payload.config.ts registers collections/globals, Mongo adapter, custom endpoints, migrations, startup hooks, localization and storage.
- src/access, proxy.ts and twoFactor enforce access and admin login checks; integration endpoints use separately scoped keys. src/passkeys adds passkey (WebAuthn) sign-in, which counts as two-factor and sets the same session and two-factor cookies; adding or removing a passkey needs a two-factor verified session.
- src/endpoints, exhibitors, nhl, hockeyAccounts and offerCodes hold domain logic and external contracts; src/hooks handles revalidation/cache notifications.
- src/migrations contains registered data migrations; startup also initializes chat TTL indexes and market seeds. Review these on schema changes.
- Docker installs the dependencies from the committed pnpm-lock.yaml (the same Payload version as local installs) and builds a standalone Next.js image. See README "Updating Payload" before changing the Payload version.
- Production topology documented in README: Caddy and app on app EC2, MongoDB on separate private EC2, persistent media or optional S3. Keep database private and preserve /api/health.

Update this document when ownership or architecture changes; do not duplicate the full deployment README.
