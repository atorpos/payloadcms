import type { MigrateUpArgs } from '@payloadcms/db-mongodb'

/**
 * Gives the clients that are there already the EDM status they'd get when saved (../edm/eligibility.ts), so that
 * Marketing → EDM Contacts lists them: nobody chosen, no permission on record. Running it again only does those
 * without one.
 */
export async function up({ payload, session }: MigrateUpArgs): Promise<void> {
  const clients = payload.db.collections.clients.collection
  const hasEmail = { email: { $regex: /\S/ } }
  const edm = (status: string) => ({
    $set: { 'edm.permission': 'notDocumented', 'edm.receives': false, 'edm.status': status },
  })
  const isNew = { 'edm.status': { $exists: false } }

  const { modifiedCount: withEmail } = await clients.updateMany(
    { ...isNew, ...hasEmail },
    edm('notChosen'),
    { session },
  )
  const { modifiedCount: withoutEmail } = await clients.updateMany(isNew, edm('noEmail'), {
    session,
  })

  payload.logger.info(
    `Clients: ${withEmail} can be chosen for EDMs, ${withoutEmail} have no email address`,
  )
}

/** Nothing: earlier versions ignore these fields, and what the team chose since would be lost */
export async function down(): Promise<void> {}
