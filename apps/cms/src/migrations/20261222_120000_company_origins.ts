import type { MigrateDownArgs, MigrateUpArgs } from '@payloadcms/db-mongodb'

/**
 * Companies → "On the list from" for the companies there before the field: the exhibitor search found it or
 * an event has it as an exhibitor, else the team added it. Sign-ups come next (20261222_120100).
 *
 * Runs once by itself when the CMS starts in production (prodMigrations in payload.config.ts);
 * locally, run `pnpm payload migrate`.
 */
export async function up({ payload, session }: MigrateUpArgs): Promise<void> {
  const companies = payload.db.collections.companies.collection
  const exhibiting = await payload.db.collections['event-exhibitors'].collection.distinct(
    'company',
    {},
    { session },
  )
  const without = { 'origins.0': { $exists: false } }
  const { modifiedCount: exhibitors } = await companies.updateMany(
    { ...without, $or: [{ foundBy: 'claude' }, { _id: { $in: exhibiting } }] },
    { $set: { origins: ['exhibitor'] } },
    { session },
  )
  const { modifiedCount: team } = await companies.updateMany(
    without,
    { $set: { origins: ['team'] } },
    { session },
  )

  payload.logger.info(`Companies: ${exhibitors} from exhibitor lists, ${team} from the team`)
}

export async function down({ payload, session }: MigrateDownArgs): Promise<void> {
  await payload.db.collections.companies.collection.updateMany(
    {},
    { $unset: { origins: '' } },
    { session },
  )
}
