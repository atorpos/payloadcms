# CMS changelog

Record app-specific user-facing, integration, schema, security and operational changes; upstream Payload release history remains separate. No historical release dates or versions are inferred.

## Unreleased

### Added
- Scoped coding-agent instructions for Claude Code and Codex.
- CMS roadmap, architecture/API guides and reusable feature specification template.
- Passkey sign-in for the admin panel: "Sign in with a passkey" on the login screen, and passkeys added, listed and removed on /admin/2fa. A passkey sign-in counts as two-factor. It needs an https:// SERVER_URL (or http://localhost). New internal `passkeys` and `passkeyUsedChallenges` fields on users are optional and need no migration; reverting the change rolls it back, leaving password and code login as before. See docs/features/passkey-login.md.

- Vigor website → Products, for the VgemsAI app: **More photos**, **Grades** (AAA, AA, A, B), **Also comes in** (further materials), **Company** (one of Business → Companies) and **Prices by combination** (a price and SKU of its own for a gemstone, size, grade and material). `GET /api/app/products` adds `images`, `metals`, `grades`, `variants` and `company` (name and country only); its other fields are unchanged, so awoz-api can be updated before or after. All new fields are optional: no migration, and the website is unaffected. Combination prices and the company are readable by logged-in editors only, like the price. `metal` is now labelled Material in the admin panel. Rollback: the previous version ignores the new fields; they stay in the database.

- NHL Data → a team: a "Counts on the cap" column in its players, from the HockeyPoolCap API's live cap: a player in the minors counts only for the part of his cap hit above the buried amount (the league's minimum salary plus $375,000), with the exact amount. Read-only; needs the API with buried contracts (`buriedCapHit`), and shows "—" for players in the minors with an older one.

### Changed
- "Forgot password" emails go over SMTP, e.g. Amazon SES, with the same settings as awoz-api and the Vigor website: `SMTP_HOST`, `SMTP_USERNAME`, `SMTP_PASSWORD` and `EMAIL_FROM_ADDRESS` (optional: `EMAIL_FROM_NAME`, `SMTP_PORT`, `SMTP_SECURITY`). STARTTLS on port 587 is required by default. `SENDGRID_API_KEY` and `SENDGRID_API_URL` are no longer read; `deploy/deploy.sh` points out a leftover key and checks the new settings. A wrong or partial setting is logged at startup and makes sending fail with the reason (before, a missing key quietly wrote the emails to the log), and a refused email's error hides the addresses the mail server quotes. New dependency: nodemailer. Deploy: add the SMTP settings to `.env` with this version; rollback: the previous version with `SENDGRID_API_KEY` set again. The Privacy Policy's first version in `scripts/legal/` names Amazon Web Services instead of Twilio SendGrid for emails; the published page is edited under **Pages**.
- Development documentation index in the app README. No runtime, schema or deployment behavior changes.
- Sign-in screens (login, forgot and reset password, first user, /admin/2fa) are sized like GitHub's sign-in form: the full-width submit button, "Sign in with a passkey" and "Add a passkey" are 32px tall with 14px text (were 24px with 12px), the same height as the fields, and field text is 14px (16px below 768px, so phones don't zoom into a field). The labels of "Sign in with a passkey" and the /admin/2fa buttons are centered (they sat at the left edge). CSS only, in `src/app/(payload)/custom.css` and the passkey button's stylesheet; the rest of the admin keeps Payload's sizes. Reverting the commit restores the old look.

Move entries to a verified release version/date only after release. Include migration, compatibility, config and rollback requirements when relevant.
