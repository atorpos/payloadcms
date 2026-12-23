# Feature: Clients from the old database, and EDMs

Status: Built, not deployed (`claude/client-edm`)
Owner: Vigor
Consumer/canonical specification reference: this document; no other repository uses it. Products that companies add themselves are in the [company products spec](https://github.com/atorpos/VgemsAI/blob/main/docs/features/COMPANY_PRODUCTS.md).
Target release: next CMS deployment

## Business objective and success metric
The CMS replaces the team's local client database, and sends and schedules its marketing emails. Success: the old database can be switched off, and an EDM needs no other tool, with fewer than 5 % bounces and 0.1 % complaints.

## Scope and non-goals
- Import of the client master and the list of contacts reviewed for EDMs, combined.
- Every client is **a client of** one or more companies on the company list: the team's own company now, others later.
- A client who signs up in the VgemsAI app or on the website is linked to their old record.
- EDMs: contacts, writing or pasting, preview, test, audience, schedule, sending, results, unsubscribing, bounces and complaints.

Not in this step: opens and clicks (they need tracking of each person); series of emails that follow one another by themselves; EDMs by other companies; the EDM's web page itself, whose address is recorded.

## Existing behavior and ownership
`clients` holds the team's clients and, with `appUserId`, the accounts awoz-api mirrors here. awoz-api sends a sign-up **before its email address is verified**, and changes and deletes it with the account. So an old record and a sign-up with the same address are never merged, only linked (`signup`): otherwise anyone could read, change or delete an old client by typing its address.

## Schema and content lifecycle
- `clients`: `clientOf` (companies, several), `signup` and its other side `earlierRecords`, the old database's codes and further contact details, and `edm`: `receives` (the team chose them), `permission` (not on record, agreed with `permissionNote`, do not contact), `check` (what the review of the address found) and `status`, worked out from these and the do-not-email list. `email` is saved in lower case and indexed.
- `edms`, `edm-deliveries` (one per EDM and address, unique), `do-not-email` (by address, unique), global `marketing-settings`; Payload's own `payload-jobs`.
- Migration `20261223_120000_client_edm_status` sets the status of the clients there already. Its `down` does nothing: earlier versions ignore the fields.
- Deleting a client deletes its deliveries and links; its address stays on the do-not-email list, so that it isn't emailed again.

## API contract and integration
| Method and path | Who | What |
| --- | --- | --- |
| `GET /api/edm/unsubscribe?c=` | anyone with the link | a page with a button; changes nothing |
| `POST /api/edm/unsubscribe?c=` | anyone with the link | unsubscribes, also as `List-Unsubscribe=One-Click` (RFC 8058); again: the same answer |
| `POST /api/edm/ses-events` | Amazon SNS | bounces and complaints; 404 without `SES_EVENTS_TOPIC_ARN`, 403 for another topic or a wrong signature |
| `GET /api/edms/:id/preview`, `/audience` | logged-in users | the email as HTML; how many it goes to |
| `POST /api/edms/:id/test`, `/stop`, `/continue` | logged-in users | a test to one address; 409 when it can't be stopped or continued |

`/api/app/*` is unchanged, and shows none of this.

## Security and privacy
- All collections and the global: logged-in users only. Nobody can write `edm-deliveries`; an EDM that went out can't be changed or deleted.
- `overrideAccess` is used by the sending job, the unsubscribe link and the SNS reports, which have no user. Each only touches the address it's about.
- The unsubscribe code holds the address encrypted (AES-256-GCM, key derived from `PAYLOAD_SECRET`): it can't be made up, and server logs don't show the address. The page shows it masked.
- SNS reports: the topic's ARN, SNS's own certificate from `sns.<region>.amazonaws.com`, the signature and its age are checked before anything is read.
- The preview has a `sandbox` CSP, so pasted HTML can't run scripts or reach the admin panel.
- Errors shown and logged have addresses removed. The import prints counts and line numbers only.
- Client files never go into this public repository; tests use made-up ones.

## Admin UX and external costs
The **Marketing** group: EDM Contacts, EDMs, Sent EDMs, Do-Not-Email List, Settings. Choosing between those who agreed and those without permission on record has no default. Sending is slow on purpose (20 a minute), so that it can stop in time. SES charges per email; there are no other costs.

An EDM stops at more than 5 % bounces (after 20 emails), two complaints, or five refusals in a row; it waits when the mail server doesn't answer. An address is never sent an EDM twice; when it isn't known whether an email arrived, it isn't sent again.

## Implementation plan
`src/clients` (own company, reading the files), `scripts/import-clients.ts`, `deploy/import-clients.sh`, `src/edm`, `src/components/Marketing`. Deploying needs no new setting. Rollback: deploy the previous version; the new fields and collections stay in the database, unused, and the links in EDMs already sent don't work until the new version is back.

## Acceptance criteria
- [x] Both files import together; again, nothing changes.
- [x] "Do not contact" in either file counts.
- [x] Nothing is sent without sender, postal address, content and a choice about permission.
- [x] Each address gets an EDM once: with two runs at the same time, after a restart, and after a lost connection.
- [x] Unsubscribing works by link and from the mail app, twice at the same moment too, and applies to the next EDM.
- [x] Bounces and complaints are recorded and stop the EDM; made-up reports are refused.
- [x] Not logged in: no access to any of it.
- [ ] With the real SES account: sending, a bounce from the mailbox simulator, and the SNS subscription.

## Verification and release notes
Unit tests (`pnpm test`), an end-to-end run against a throwaway MongoDB and a local fake mail server (60 checks), and the production build in a browser: screens, a scheduled EDM sent by the server's timer, unsubscribing. Not done: anything with the real SES account, and how the email looks in real mail apps such as Outlook.

Deployment: deploy, fill in **Marketing → Settings**, import with `--dry-run` first, then set up the bounce reports before the first EDM (README: "EDMs").
