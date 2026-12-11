# Feature: <name>

Status: Proposed
Owner: TBD
Related issue/PR: TBD
Consumer/canonical specification reference: TBD
Target release: TBD

## Business objective and success metric
Problem, users, expected outcome, measurement and why now.

## Scope and non-goals
Requirements, affected sites/apps, actors and workflows, exclusions.

## Existing behavior and ownership
Collections, globals, endpoints, hooks, external API responsibilities and source of truth.

## Schema and content lifecycle
Fields, types, relationships, indexes, localization, drafts/publishing, media, migrations/backfills, retention, compatibility and recovery.

## API contract and integration
Method/path, key scope or session/role requirements, synthetic request/response examples, validation, errors, pagination, idempotency, cache invalidation, consumers and rollout.

## Security and privacy
Access matrix, Local API overrideAccess justification, site/account isolation, secrets, 2FA, data retention, upload/URL risks and audit. Do not put private information in public docs.

## Admin UX and external costs
Admin workflows, accessibility, editor review, provider timeouts, cost limits, retries, import/publish safeguards and failure modes.

## Implementation plan
Phases, files, upstream changes (if unavoidable), dependencies, risks, approval boundaries, deployment and rollback.

## Acceptance criteria
- [ ] Correct functional and failure paths.
- [ ] Anonymous/unauthorized and cross-site/account access rejected.
- [ ] Existing consumers and published content remain compatible.
- [ ] Migration, indexes, retention and backup/restore implications verified where applicable.
- [ ] Hooks, retries and concurrent writes do not duplicate side effects.
- [ ] Generated types/import map, targeted tests and build verified where affected.
- [ ] Admin accessibility, deployment prerequisites and documentation reviewed.

## Verification and release notes
Exact commands/results, manual QA, remaining risks, deployment order and rollback criteria. Mark unrun checks as unverified.
