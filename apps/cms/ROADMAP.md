# CMS roadmap

Proposed priorities for owner review, not authorization or committed release dates. Existing features are described in [README.md](README.md) and [architecture](docs/ARCHITECTURE.md).

| Priority | Candidate | Intended outcome | Status |
| --- | --- | --- | --- |
| P0 | Access-control and integration-key regression review | Protect private content, admin 2FA and separate application scopes | Proposed |
| P0 | MongoDB and media recovery readiness | Verify backup/restore, migration compatibility and retention | Proposed |
| P1 | API contract and integration coverage | Protect VgemsAI, HockeyPoolCap and website consumers | Proposed |
| P1 | Discovery and content integrity | Verify matching, source evidence, claim/withdrawal behavior and editorial review | Proposed |
| P1 | Hockey admin and trade workflow reliability | Preserve upstream trade state, review and publication gates | Proposed |
| P1 | Observability and resource review | Improve sanitized health, import and integration diagnostics without unnecessary infrastructure | Proposed |
| P2 | Upstream upgrade and production-image reproducibility | Minimize fork divergence and verify local-package Docker builds | Proposed |
| P2 | Content localization and accessible admin UX | Improve site-specific content workflows and operator usability | Proposed |
| P2 | [Passkey sign-in for the admin panel](docs/features/passkey-login.md) | Phishing-resistant sign-in that still satisfies admin 2FA | In progress |
| P1 | [Clients from the old database, and EDMs](docs/features/client-edm.md) | The CMS replaces the local client database and sends its marketing emails | In progress |

Use [feature template](docs/features/TEMPLATE.md) for substantial work; link approved feature docs/issues/PRs here. Status: Proposed, Approved, In progress, Verified, Released, Deferred. Keep one canonical cross-repository contract and coordinate deployment; a merge is not evidence of production release.
