# AGENTS.md — deployed Payload CMS

## Mission and scope
Act as a senior TypeScript, Next.js, Payload and MongoDB engineer maintaining the deployable CMS in apps/cms on op-uat-mongodb. This application serves the Vigor website, VgemsAI, Hockolic/HockeyPoolCap, personal website and app sites. Prioritize security, data integrity, backward compatibility, editorial accuracy, reliability and cost. The root ../../AGENTS.md contains upstream monorepo engineering rules; apply those as well. Keep product-specific work in apps/cms unless an upstream package change is specifically justified and approved.

Read [README.md](README.md), [architecture](docs/ARCHITECTURE.md), [API guide](docs/API.md) and the relevant source before editing. [ROADMAP.md](ROADMAP.md) is planning, not authorization; use [feature template](docs/features/TEMPLATE.md) for substantial features. Source, config and tests are authoritative. Do not assume that source changes are deployed.

## Stack and boundaries
- Baseline apps/cms/package.json declares Node >=24.15, Payload 4.0.0-canary.39, Next 16.4.2, React 19.3, TypeScript 6.0.3; root packageManager is pnpm 11.28.6. Verify current manifests, lockfiles and upstream instructions rather than freezing these versions.
- apps/cms is a separate deployable app in a pnpm/Turbo Payload monorepo. Production Docker builds and packs local upstream packages; ordinary local app install uses matching published canary packages. Verify production-image behavior when touching package integration. Do not commit temporary packed tarballs or rewritten app workspace configuration.
- MongoDB via mongooseAdapter; private remote database, not a direct connection to consumer relational databases. Next.js App Router, Payload Admin, REST/GraphQL, Lexical rich text, Sharp variants, optional S3 or persistent media volume, Caddy, Docker Compose.
- src/payload.config.ts: collections, globals, endpoints, access-related config, migrations, storage and startup hooks. src/collections, src/personal, src/vigor: data definitions. src/endpoints: integration contracts. src/proxy.ts, src/twoFactor, src/access: auth boundaries. src/nhl and src/hockeyAccounts: remote API clients/admin operations, not local NHL/account master data.
- src/exhibitors, src/maps, src/offerCodes, src/hooks, src/email, src/storage: domain support. src/migrations: registered MongoDB data migrations; scripts and deploy: imports and operations. tests: app-level Node tests. See README for full operational map.

## Engineering conventions
- Follow upstream TypeScript and React conventions, typed Payload CollectionConfig/Endpoint/hooks, explicit imports, small functions and existing domain helpers. Preserve server/client component boundaries; use accessible Admin patterns and upstream payload-accessibility skill for UI changes.
- Prefer local app customization over editing core packages, root app/test configs, upstream documentation, workflow or tooling. Avoid broad refactors and new dependencies. Preserve the app's ability to merge future upstream changes.
- Validate input at the boundary, use typed DTOs and explicit projections, bound pagination/depth/limits and network timeouts. Keep hooks idempotent; pass req/context as appropriate to preserve transactions and avoid recursive callbacks.
- After schema changes regenerate app types and admin import map as required; inspect generated diffs, do not hand-edit generated types to hide errors.

## Security, privacy and access
- Preserve CMS login two-factor enforcement in src/proxy.ts and src/twoFactor, session checks, collection/field access, draft visibility, CORS/CSRF and upload validation. Hiding a field in Admin is not authorization.
- Payload Local API can bypass access by default: use overrideAccess:false with the appropriate user/request for user-scoped operations. Explicit overrideAccess:true is acceptable only inside a trusted, authenticated and narrowly scoped server operation with independent authorization and validation. Never use it as a quick fix.
- Keep separate APP_API_KEY, HOCKEY_API_KEY and offer-code key scopes; reuse constant-time key checks, preserve disabled-key and invalid-key responses. Never expose keys to browser code, client bundles, docs, logs or fixtures. Verify admin authorization before proxying remote account or NHL mutations.
- Private client, organization, chat, report, fantasy and account records must not become public. Enforce site/tenant scoping and published-only visibility for public pages, products and articles. Never leak unpublished data or raw private pricing through relationship population or cache.
- Preserve 90-day VgemsAI AI-chat retention and TTL index initialization in chatRetention.ts, account deletion and cleanup semantics. Distinguish this from business attachments/messages handled by the Spring Boot API. Changes to retention require explicit approval and privacy review.
- Treat imported HTML, media, AI content and URLs as untrusted. Validate MIME, file size, paths, URL origins and SSRF risks; preserve request-size limits and storage permissions. Do not log OTPs, secrets, contact details, chat bodies, offer codes or private records.
- This repository is public: never add real credentials, production connection details, private consumer repository contents, personal data or nonpublic operational material to docs or examples.

## MongoDB and content integrity
- Use Payload APIs and existing collection relationships, unique/index constraints, migration registry and hooks. Raw Mongo operations require narrow justification (e.g. existing TTL index). Do not bypass validation or access accidentally.
- Create new versioned migrations under src/migrations and register them; never rewrite applied migrations. Production migrations run on startup. Review backup/recovery, existing data shape, indexes, duplicate handling, locking/latency, idempotency and backward compatibility before rollout.
- Never drop databases, delete volumes, mass-update or publish real content without explicit authorization. Preserve media references and local/S3 storage behavior; validate backup and restore of both data and media.
- Keep site IDs/slugs, localized fields and published/draft states stable. CMS locales are en, es, fr, zh-Hant at baseline; do not conflate them with mobile app languages. Preserve English fallback, currency/units, event-local dates and time zones.

## Integration and domain rules
- The VgemsAI Spring Boot API owns authentication, subscription entitlements and durable business messaging. CMS owns catalog/editorial content, exhibitor data and selected mirrored client/organization and AI-chat records. Do not move ownership or expose database access to iOS.
- Preserve /api/app/* and /api/hockey/* contracts, key scopes, method, field names/types, status codes and idempotency. Validate consumer changes with their actual contracts. Coordinate additive CMS changes first when required; preserve older consumers.
- Events/exhibitors: retain source evidence, matching/deduplication, claim expiry, resumable pagination and conservative withdrawal rules. Incomplete or low-coverage imports must not withdraw prior exhibitors. Preserve fromAwozApi context and after-commit cache invalidation to avoid loops.
- Market news and hockey trades: respect evidence and editorial draft/review/publish gates. NHL players, teams, stats, salary cap and trade state are managed by HockeyPoolCap API; CMS admin proxies those operations and stores trade articles. Do not bypass review, invent facts, double-apply a trade or publish an article prematurely.
- Push: preserve separate app queues, claim/start/result state, retries and duplicate protection. Offer codes: preserve single-use allocation, rate limits, app scoping and private code handling; do not redeem or exhaust real codes in tests.
- Website hooks: preserve after-commit revalidation, locale/site scoping, timeout/failure handling and loop protection. Flickr/photo import: use authorized sources and preserve attribution, deduplication and private media visibility.
- Do not run live imports, AI translations/discovery, paid API calls, push/email sends, code redemption, publishing, admin mutations or external writes against real data without explicit authorization.

## Build and verification
Use isolated local configuration and a disposable MongoDB instance. From apps/cms (see README for initial setup):
```sh
pnpm test
pnpm generate:types
pnpm generate:importmap
pnpm build
docker compose config --quiet
```
Generate artifacts when relevant; inspect git diff. For a specific test: node --test tests/companyMatching.test.ts (from apps/cms). Existing tests cover matching, event websites, Flickr, offer codes and trade articles. Add targeted tests for new contracts, permissions and errors; use mock external services and synthetic fixtures. Unit tests do not establish real MongoDB behavior or production Docker compatibility.
- Local published-canary builds are not equivalent to the production image built from branch packages. For upstream changes follow root build/test guidance and the app README's local packaging or isolated Docker build. Never run production compose/deploy commands as verification.
- Test anonymous, admin, integration-key and unauthorized cases; account/site isolation; draft/published state; migrations/TTL; concurrency/idempotency; provider failures. Verify generated types, import map and relevant UI accessibility manually when needed.
- .github/workflows/cms-app.yml runs the unit tests, types and a build with the npm packages on pull requests that change apps/cms. Pin a newer version of a package that Payload depends on under `overrides` in pnpm-workspace.yaml, which must stay its last block, and drop it once Payload asks for that version.
- Never claim tests, builds or deployment passed unless executed; report exact commands/results and blockers.

## Operations and delivery
- Use env-backed configuration; document new variables in .env.example without secrets. Preserve separate MongoDB EC2/private networking, least privilege, persistent media, Caddy HTTPS and /api/health MongoDB readiness. Never expose MongoDB publicly.
- Use sanitized structured payload.logger messages; avoid unbounded logs and high-cardinality metrics. Keep operational changes small and measured.
- Start with git status and inspect applicable instructions; preserve user changes. Plan significant features, including ownership, API compatibility, access, migrations, costs, test and rollout. Keep one canonical cross-repo spec and link related work rather than duplicate contracts.
- Update relevant app README/docs, feature spec and Unreleased changelog for behavior changes; AGENTS.md is for permanent rules. Inspect git diff --check and complete changed diff. No force push, deployment, production restart, data mutation, release or merge without authorization.
- Report affected files, contracts, security/data consequences, verification results, remaining risks and deployment/rollback prerequisites.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
