# CMS changelog

Record app-specific user-facing, integration, schema, security and operational changes; upstream Payload release history remains separate. No historical release dates or versions are inferred.

## Unreleased

### Added
- Scoped coding-agent instructions for Claude Code and Codex.
- CMS roadmap, architecture/API guides and reusable feature specification template.
- Passkey sign-in for the admin panel: "Sign in with a passkey" on the login screen, and passkeys added, listed and removed on /admin/2fa. A passkey sign-in counts as two-factor. It needs an https:// SERVER_URL (or http://localhost). New internal `passkeys` and `passkeyUsedChallenges` fields on users are optional and need no migration; reverting the change rolls it back, leaving password and code login as before. See docs/features/passkey-login.md.

- NHL Data → a team: a "Counts on the cap" column in its players, from the HockeyPoolCap API's live cap: a player in the minors counts only for the part of his cap hit above the buried amount (the league's minimum salary plus $375,000), with the exact amount. Read-only; needs the API with buried contracts (`buriedCapHit`), and shows "—" for players in the minors with an older one.

### Changed
- Development documentation index in the app README. No runtime, schema or deployment behavior changes.
- NHL Data → a trade: "Cap, calculated by HockeyPoolCap" shows the cap before the trade as of the cap after it, so before → after is what the trade did; when players outside the trade changed in between (the nightly roster import, call-ups, injuries), the line says how much the "before" includes. Reads the HockeyPoolCap API's new `outsideChange` on each AFTER snapshot; with an older API, it shows the snapshots as kept, as before.
- Emails such as "forgot password" go out over SMTP, e.g. Amazon SES, instead of the SendGrid Web API. New settings `SMTP_HOST`, `SMTP_PORT` (587), `SMTP_USERNAME`, `SMTP_PASSWORD` and `SMTP_SECURITY` (`starttls` by default, which refuses unencrypted connections); `EMAIL_FROM_ADDRESS` and `EMAIL_FROM_NAME` stay. `SENDGRID_API_KEY` and `SENDGRID_API_URL` are no longer read: without `SMTP_HOST` emails are only logged, so set it before deploying (SendGrid's SMTP relay works too, see README "Email (Amazon SES)"). Settings that can't work stop the CMS at startup and `deploy.sh` checks them first. SMTP errors in the log have email addresses replaced by `<address>`. New dependency: `nodemailer` (no dependencies of its own; Payload's own email adapter uses it). Rollback: revert the change and set `SENDGRID_API_KEY` again. The starting privacy policy text in `scripts/legal/` now names Amazon Web Services for emails; the published page in the CMS isn't changed.

Move entries to a verified release version/date only after release. Include migration, compatibility, config and rollback requirements when relevant.
