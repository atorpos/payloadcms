# CMS API contract guide

The [app README](../README.md) contains detailed examples and [payload.config.ts](../src/payload.config.ts) registers custom endpoints. Endpoint implementations and collection access rules are authoritative. This is an integration index, not a live service probe.

## Boundaries and authentication
- Payload's collection REST/GraphQL and custom routes enforce collection/field access and publication rules. Admin session and 2FA enforcement are separate from server integration keys.
- /api/app/* endpoints use the APP_API_KEY check; /api/hockey/* server integration endpoints use their hockey-specific key checks. Inspect each handler (including admin-only proxy routes) for its actual authorization. Do not assume a shared prefix means identical permissions.
- appApiKey.ts checks X-API-Key in constant time, returns 404 when disabled, 401 when invalid. Preserve those semantics. Do not expose keys or direct MongoDB access to clients.
- Preserve response shapes, method, status, field types, relation IDs, date/locale semantics, pagination, visibility, idempotency and error contracts. Prefer additive changes with consumer agreement.

## Representative routes
Paths include Payload's /api prefix. File names are relative to src/endpoints.

| Area | Method and path | Source |
| --- | --- | --- |
| Events | GET /api/app/events | appEvents.ts |
| Companies | GET /api/app/companies, /api/app/events/:id/exhibitors (without unchecked sign-ups; with shows only planned by the company when `planned=true`; [spec](https://github.com/atorpos/VgemsAI/blob/main/docs/features/COMPANY_DIRECTORY.md)) | appCompanies.ts |
| Verified companies | GET /api/app/organizations/:id/listing; POST .../verification; PUT/DELETE .../events/:eventId (verified only); GET /api/app/organizations/verified?companies= | appOrganizationListing.ts |
| Company products | GET/POST /api/app/organizations/:id/products; PUT/DELETE .../:productId; POST .../:productId/photos (verified only; [spec](https://github.com/atorpos/VgemsAI/blob/main/docs/features/COMPANY_PRODUCTS.md)) | appOrganizationProducts.ts |
| Exhibitor claims | POST /api/app/exhibitor-discovery/events/:id/claim and /status | appExhibitorDiscovery.ts |
| Clients | POST /api/app/clients; GET/PATCH /api/app/clients/by-account/:appUserId (both writes link the client to its company on the list) | appClients.ts |
| AI chats | POST /api/app/chat-messages; GET /api/app/chat-sessions/to-summarize; POST /api/app/accounts/delete | appChat.ts |
| Products | GET /api/app/products (with photos, options, prices by combination, the company and whether it `takesQuotes`; [spec](https://github.com/atorpos/VgemsAI/blob/main/docs/features/PRODUCT_OPTIONS.md)) | appProducts.ts |
| Market | GET /api/app/market; POST /api/app/market-prices | appMarket.ts |
| Market news | GET/POST /api/app/market-news | appMarketNews.ts |
| Vigor push | GET /api/app/push-notifications/due; POST /api/app/push-notifications/:id/start and /result | appPushNotifications.ts |
| Hockey members | GET/PUT/DELETE /api/hockey/members/:appUserId | hockeyMembers.ts |
| Hockey fantasy | GET/PUT/DELETE /api/hockey/members/:appUserId/fantasy-league | hockeyFantasyLeague.ts |
| Hockey trade articles | GET/PUT /api/hockey/trade-articles/by-trade/:tradeId; POST same path plus /publish | hockeyTradeArticles.ts |
| Hockey push | GET /api/hockey/push-notifications/due; POST /api/hockey/push-notifications/:id/start and /result | hockeyPushNotifications.ts |
| EDMs | GET/POST /api/edm/unsubscribe (public, by code); POST /api/edm/ses-events (Amazon SNS, signed); GET /api/edms/:id/preview, /audience; POST /api/edms/:id/test, /stop, /continue (logged-in users); [spec](features/client-edm.md) | ../edm |
| Health | GET /api/health | health.ts |
| Admin passkeys | GET /api/users/passkeys; POST .../register/options and /register/verify; DELETE .../:id (two-factor verified session); POST .../login/options and /login/verify (public) | ../passkeys/endpoints.ts |

Admin passkey routes serve the admin panel only, not app or server integrations. Their contract is in the [passkey sign-in spec](features/passkey-login.md).

See README for additional offer-code, website, NHL admin, reporting, organization and Flickr contracts. The Spring Boot public /api/v1 routes are separate from CMS integration routes.

## Changing a contract
Document auth, method, JSON examples (synthetic), status/errors, access, validation, pagination, side effects, retry/idempotency, privacy and rollout in the canonical feature spec. Verify consumer code and test missing/invalid keys, forbidden scopes, stale versions and malformed input. Coordinate compatible CMS deployment before dependent consumers; confirm actual release separately.
