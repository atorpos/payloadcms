/** Choices about a client's email address and EDMs, for the Clients fields (./clientFields.ts) and the import */

/** What the review of the old client files found, in its own words (deploy/import-clients.sh) */
export const emailReviews = [
  { label: '1 – Email on the company’s website', value: 'onSite' },
  { label: '2 – Likely active business', value: 'likelyActive' },
  { label: '3 – Matching website', value: 'matchingSite' },
  { label: 'Verify company and contact', value: 'verifyCompany' },
  { label: 'Review contact details', value: 'reviewContact' },
  { label: 'Alternative address', value: 'alternative' },
  { label: 'Correct the email first', value: 'correctEmail' },
  { label: 'Hold for domain check', value: 'holdDomain' },
  { label: 'Wrong address or bounced before', value: 'wrongAddress' },
  { label: 'Do not contact', value: 'doNotContact' },
  { label: 'No email', value: 'noEmail' },
] as const

export const mailDomainChecks = [
  { label: 'Mail route found', value: 'found' },
  { label: 'Domain not found', value: 'notFound' },
  { label: 'No mail server', value: 'noMx' },
  { label: 'Rejects email', value: 'rejects' },
  { label: 'Unusable or parked mail server', value: 'parked' },
  { label: 'Mail server not resolved', value: 'notResolved' },
  { label: 'Inconclusive', value: 'inconclusive' },
] as const

export const addressTypes = [
  { label: 'Shared, e.g. info@ or sales@', value: 'shared' },
  { label: 'Administrative, e.g. webmaster@', value: 'administrative' },
  { label: 'Other, e.g. a person’s', value: 'other' },
] as const

/** Whether they agreed to marketing emails from us: not the same as an address that works */
export const permissions = [
  { label: 'Not on record', value: 'notDocumented' },
  { label: 'Agreed', value: 'agreed' },
  { label: 'Do not contact', value: 'doNotContact' },
] as const

/** Worked out on every save (./eligibility.ts) */
export const edmStatuses = [
  { label: 'Can get EDMs', value: 'ready' },
  { label: 'Not chosen for EDMs', value: 'notChosen' },
  { label: 'No email', value: 'noEmail' },
  { label: 'Do not contact', value: 'doNotContact' },
  { label: 'On the do-not-email list', value: 'doNotEmail' },
] as const

export const doNotEmailReasons = [
  { label: 'Unsubscribed', value: 'unsubscribed' },
  { label: 'Bounced: the address doesn’t work', value: 'bounced' },
  { label: 'Marked an email as spam', value: 'complained' },
  { label: 'Asked us', value: 'asked' },
] as const

export type EmailReview = (typeof emailReviews)[number]['value']
export type Permission = (typeof permissions)[number]['value']
export type EdmStatus = (typeof edmStatuses)[number]['value']
export type DoNotEmailReason = (typeof doNotEmailReasons)[number]['value']

/** As Payload's `options`: a mutable list */
export const optionsOf = <T extends string>(list: readonly { label: string; value: T }[]) =>
  list.map(({ label, value }) => ({ label, value }))

export const labelOf = (
  list: readonly { label: string; value: string }[],
  value: null | string | undefined,
) => list.find((option) => option.value === value)?.label ?? ''
