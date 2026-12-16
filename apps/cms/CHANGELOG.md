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
- Sign-in screens (login, forgot and reset password, first user, /admin/2fa) are sized like GitHub's sign-in form: the full-width submit button, "Sign in with a passkey" and "Add a passkey" are 32px tall with 14px text (were 24px with 12px), the same height as the fields, and field text is 14px (16px below 768px, so phones don't zoom into a field). The labels of "Sign in with a passkey" and the /admin/2fa buttons are centered (they sat at the left edge). CSS only, in `src/app/(payload)/custom.css` and the passkey button's stylesheet; the rest of the admin keeps Payload's sizes. Reverting the commit restores the old look.

Move entries to a verified release version/date only after release. Include migration, compatibility, config and rollback requirements when relevant.
