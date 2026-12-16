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
- The CMS is its own repository and installs Payload from npm (4.0.0-canary.20261215, which includes every upstream change the previous image was built from) instead of building Payload's packages from the monorepo. `pnpm-lock.yaml` is committed and the image installs it with `--frozen-lockfile`. The Docker build context is the repository root; the compose project name stays `payload-cms`, so the media and certificate volumes carry over. The generated types and admin import map are regenerated for this Payload version (new optional upload and session fields Payload already had; no data migration). Rollback: redeploy the previous image or the old checkout (see the cutover guide).

Move entries to a verified release version/date only after release. Include migration, compatibility, config and rollback requirements when relevant.
