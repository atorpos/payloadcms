/** SES starts new accounts at 14 a second; an EDM needn't go anywhere near that */
export const MAX_PER_MINUTE = 200
/** After this many emails, an EDM stops by itself when too many addresses don't work or people complain */
export const MIN_SENT_TO_JUDGE = 20
/** SES reviews an account at 5% bounces and stops it at 10%, and with it the app's sign-in codes */
export const MAX_BOUNCE_RATE = 0.05
/** SES reviews an account at 0.1% complaints: with a few hundred emails, two are too many */
export const MAX_COMPLAINTS = 2
/** Refused one after another: something is wrong with the sender or the EDM, not with the addresses */
export const MAX_REFUSED_IN_A_ROW = 5
/** Gmail cuts off a longer email, and with it the unsubscribe link at its end */
export const MAX_HTML_BYTES = 100_000
/** Contacts chosen one by one */
export const MAX_CHOSEN = 500

type Problems = { bounced: number; complained: number; sent: number }

/** Too many bounces or complaints, leaving out those the team continued with: why it should stop, or null */
export const tooManyProblems = ({
  accepted,
  counts,
}: {
  accepted?: Problems
  counts: Problems
}) => {
  const bounced = counts.bounced - (accepted?.bounced ?? 0)
  const complained = counts.complained - (accepted?.complained ?? 0)
  const sent = counts.sent - (accepted?.sent ?? 0)

  if (complained >= MAX_COMPLAINTS) {
    return `Stopped: ${complained} people marked it as spam.`
  }
  if (sent >= MIN_SENT_TO_JUDGE && bounced / sent > MAX_BOUNCE_RATE) {
    return `Stopped: ${bounced} of ${sent} addresses don’t work.`
  }
  return null
}
