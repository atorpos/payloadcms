# Feature: Passkey sign-in for the admin panel

Status: In progress (implemented on a feature branch, not deployed)
Owner: TBD
Related issue/PR: TBD
Consumer/canonical specification reference: this document (CMS admin only, no external consumers)
Target release: TBD

## Business objective and success metric
Signing in to the admin panel takes a password and then a 6-digit authenticator code. A passkey (Face ID, Touch ID, Windows Hello, a phone or a security key) replaces both steps with one prompt, and it can't be phished: the browser only uses it on this CMS's own address. Success: admins who add a passkey sign in with it instead of the password and code, and two-factor enforcement stays in place.

## Scope and non-goals
- "Sign in with a passkey" on `/admin/login`. A passkey sign-in counts as two-factor: it needs the device's own check (PIN, fingerprint or face), so it is both something you have and something you are or know.
- Admins add, list and remove passkeys on `/admin/2fa`, which already manages two-factor, once that login session has passed two-factor.
- At most 10 passkeys per account. Each can have a name (up to 60 characters).
- Non-goals:
  - passwordless accounts: a password and an authenticator app are still required to set up an account and to add a passkey;
  - passkeys for the VgemsAI or Hockolic apps, which have their own accounts;
  - attestation (checking which make of device holds the passkey);
  - signing in with a passkey that is not stored on the device ("username first" flows);
  - conditional UI (autofill).

## Existing behavior and ownership
- `src/proxy.ts` sends any `/admin` or `/api` request that carries a login token, and no `payload-2fa` cookie for that session, to `/admin/2fa` (pages) or answers `403` (API). Only the routes in `ALLOWED_UNVERIFIED` skip this.
- `src/twoFactor` sets `payload-2fa` after a correct code: an HMAC of user ID, session ID and expiry, signed with `PAYLOAD_SECRET`, valid 12 hours.
- Payload's login operation creates a session on the user (`sessions`), signs a JWT carrying `id`, `collection` and `sid`, and sets `payload-token`.
- The users collection has no `beforeLogin` or `afterLogin` hooks.

## Schema and content lifecycle
Two JSON fields on `users`, both `internalField`: hidden in the admin, and unreadable and unwritable through the REST, GraphQL and Local APIs whatever the caller's access.
- `passkeys`: list of `{ id, publicKey, algorithm, signCount, backedUp, transports, name, createdAt, lastUsedAt }`. `id` is the credential ID (base64url), and `publicKey` is SPKI DER (base64url). Neither is secret, but they stay internal anyway.
- `passkeyUsedChallenges`: hashes of the sign-in challenges already used (`<22-char sha256 base64url>.<expires>`), kept until they expire (5 minutes) so a sign-in response can't be used twice.

The fields are additive and optional. No migration and no index. A user without them has no passkeys. Rolling back the code leaves the fields unread in the database; they can be removed with `$unset` if wanted.

## API contract and integration
All paths are under `/api/users`. They are custom collection endpoints, matched before Payload's own.

| Method and path | Who | Result |
| --- | --- | --- |
| `GET /passkeys` | logged in and two-factor verified | `200 { isAvailable, passkeys: [{ id, name, createdAt, lastUsedAt, backedUp }] }` |
| `POST /passkeys/register/options` | logged in and two-factor verified | `200` WebAuthn creation options (JSON), and sets the `payload-passkey-register` cookie |
| `POST /passkeys/register/verify` | logged in and two-factor verified | body `{ credential, name? }`; `200 { passkey }` |
| `DELETE /passkeys/:id` | logged in and two-factor verified | `200 { ok: true }`, or `404` |
| `POST /passkeys/login/options` | anyone | `200 { challenge, rpId, timeout, userVerification: "required", allowCredentials: [] }`, and sets the `payload-passkey-login` cookie |
| `POST /passkeys/login/verify` | anyone | body `{ credential }`; `200 { user: { email, id } }`, and sets `payload-token` and `payload-2fa` |

Errors:
- `401`: not logged in, or the account is locked by Payload's failed-login lock.
- `403`: logged in but not two-factor verified. `src/proxy.ts` answers this before the endpoint runs.
- `409`: 10 passkeys already, or the passkey is already added.
- `400`: the passkey response is invalid or expired, or the passkey is unknown. An unknown account and an unknown passkey get the same message.
- `503`: passkeys are off because `SERVER_URL` is not `https://` (or `http://localhost`).
- Every `400` from a passkey check clears that challenge cookie.

Synthetic example:

```bash
curl -X POST https://cms.example.com/api/users/passkeys/login/options \
  -H 'Origin: https://cms.example.com' -c cookies.txt
# 200 {"allowCredentials":[],"challenge":"…","rpId":"cms.example.com","timeout":300000,"userVerification":"required"}
```

The browser then calls `navigator.credentials.get()` with these options and posts the result to `/passkeys/login/verify` with the same cookies. Payload's CSRF check applies as for its own login: browsers send `Origin` and `Sec-Fetch-Site` themselves.

## Security and privacy
- **WebAuthn checks** are written by hand on `node:crypto` (`src/passkeys/webauthn.ts`), so no new dependency. Each response must have:
  - the right type, challenge and origin, and no cross-origin flag;
  - the SHA-256 of the relying party ID;
  - the "user present" and "user verified" flags;
  - a valid signature over the authenticator data and the client data hash;
  - a sign counter that goes up whenever either side is non-zero.
- **Supported keys:** Ed25519 (-8), ES256 (-7) and RS256 (-257, 2048 bits or more). Attestation is `none`. CBOR input is bounded (depth, item count, sizes; no tags, floats or indefinite lengths).
- **Challenges** are 32 random bytes in an HttpOnly, `SameSite=Strict` cookie, signed with a key derived from `PAYLOAD_SECRET`. They last 5 minutes, are tied to their purpose, and a registration challenge is also tied to the user. A used sign-in challenge is recorded on the account until it expires, so a captured response can't be replayed even by a passkey whose counter stays at 0.
- **Relying party** is the host of `SERVER_URL`, which must be `https://` or `http://localhost`; otherwise passkeys are off (`503`, and the button is hidden).
- **Same session as a password login:** a passkey sign-in creates a Payload session (`sessions`, `sid`, the same token lifetime). It then sets `payload-2fa` for that session with the same 12-hour lifetime as a code. Logging out ends it as usual.
- **Account lock:** Payload's failed-login lock (`lockUntil`) is respected. Passkey sign-ins don't count toward it, because a wrong passkey can't be guessed.
- **Adding or removing a passkey** needs a session that passed two-factor, so a stolen password alone can't add one. Only `/api/users/passkeys/login/*` is reachable without two-factor (`ALLOWED_UNVERIFIED` in `src/proxy.ts`).
- **Accounts with no authenticator yet:** a passkey can only be added after two-factor is set up, so the first-login flow is unchanged.
- **Removing:** removing every passkey, or resetting two-factor as in the README, leaves password plus code as before. The README reset command does not remove passkeys; add `passkeys: ""` to its `$unset` to remove them too.
- **Logs:** challenges, credentials and public keys are not logged.

## Admin UX and external costs
- `/admin/login`: "Sign in with a passkey" below the form, shown only where the browser supports passkeys and `SERVER_URL` allows them. It keeps `?redirect=` (only same-site paths, via Payload's `getSafeRedirect`).
- `/admin/2fa` (after two-factor) adds a "Passkeys" section:
  - a list showing each name, added and last used dates, and whether it is synced to other devices;
  - Remove, with a confirmation;
  - an optional name field and "Add a passkey".
- Status is announced through a polite live region, and errors through `role="alert"`. Focus moves to the "Passkeys" heading after a removal. Everything works by keyboard.
- No external service and no cost.

## Implementation plan
Files:
- `src/passkeys/webauthn.ts` (checks), `challenge.ts` (signed challenge cookies), `fields.ts`, `endpoints.ts`, `browser.ts` (browser calls);
- `src/components/PasskeyLogin` (server, `afterLogin`), `PasskeyLoginButton` and `Passkeys` (client);
- `src/collections/Users.ts`, `src/proxy.ts`, `src/components/TwoFactorView`, `src/payload.config.ts`;
- generated `payload-types.ts` and `importMap.js`.

No change to Payload itself and no new dependency.

Deployment: no new variable. `SERVER_URL` must already be the `https://` address admins use. Rollback: revert the commit; existing passkeys then simply stop working, and password plus code still do.

## Acceptance criteria
- [x] Correct functional and failure paths: add, sign in, replay, wrong key, wrong origin or RP, missing UV, counter, expired or reused challenge, unknown passkey, removed passkey.
- [x] Anonymous and unverified access rejected: list and add are `401` anonymously and `403` before two-factor; passkey fields are not readable through the API.
- [x] Existing consumers unaffected: password and code login, the API key routes and published content are unchanged.
- [x] No migration or index; additive optional fields.
- [x] Replays and concurrent use: the counter and the used-challenge record refuse a second use of the same response.
- [x] Generated types and import map updated; unit tests, the CMS test suite and type check pass.
- [x] Admin accessibility checked with axe and keyboard in Chromium; manual screen reader check still to do.

## Verification and release notes
Run from the repository root on Node 24:
- `node --test tests/passkeys.test.ts`: simulated authenticator; registration and sign-in with ES256, Ed25519 and RS256 keys, and the failure paths above.
- `node --test tests/*.test.ts` and `pnpm exec tsc --noEmit -p .`.
- `pnpm generate:types` and `pnpm generate:importmap`.
- A local browser check against a disposable MongoDB, using `SERVER_URL=http://localhost:3000` and Chromium's virtual authenticator:
  - add a passkey on `/admin/2fa`;
  - sign in with it from `/admin/login` keeping `?redirect=`;
  - check that the session and `/api/users` work, that a replay is refused, and that a removed passkey is refused;
  - run axe on both screens.

Not verified:
- the production Docker image built from branch packages (`pnpm build`, `docker compose`);
- real devices (iCloud Keychain, Google Password Manager, Windows Hello, security keys);
- Safari and Firefox;
- a manual screen reader pass;
- 200% zoom.

Remaining risk: two sign-ins sending the very same captured response at the same moment could both pass before either saves. This needs the response itself, which only the passkey can produce for this challenge.
