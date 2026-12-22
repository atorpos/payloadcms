import type { MigrateDownArgs, MigrateUpArgs } from '@payloadcms/db-mongodb'

import { linkClientToCompany, linkOrganizationToCompany } from '../exhibitors/signupCompanies'

/**
 * Puts the companies of everyone who signed up before on the company list, as a sign-up now does by itself
 * (../exhibitors/signupCompanies.ts). A company that can't be linked is logged and left out: the CMS starts
 * all the same. Running it again only does those without a company.
 *
 * Saved one by one, outside the migration's transaction, which can't take long. That's why the companies
 * already there get their origin in a migration of its own, before this one.
 *
 * `down` takes off again what an earlier version of the CMS would show in the app: the unchecked sign-ups, except
 * those a product has, and the shows companies only said they'd exhibit at. Verified companies stay linked: a new
 * link would go by the name alone.
 */
export async function up({ payload }: MigrateUpArgs): Promise<void> {
  const { docs: clients } = await payload.find({
    collection: 'clients',
    depth: 0,
    overrideAccess: true,
    pagination: false,
    sort: 'createdAt',
    where: { and: [{ appUserId: { exists: true } }, { companyRecord: { exists: false } }] },
  })

  for (const client of clients) {
    if (client.appUserId) {
      await linkClientToCompany({ client, payload })
    }
  }

  const { docs: organizations } = await payload.find({
    collection: 'organizations',
    depth: 0,
    overrideAccess: true,
    pagination: false,
    where: { company: { exists: false } },
  })

  for (const organization of organizations) {
    await linkOrganizationToCompany({ organization, payload })
  }

  const { totalDocs } = await payload.count({
    collection: 'companies',
    overrideAccess: true,
    where: { reviewStatus: { equals: 'newSignup' } },
  })

  payload.logger.info(
    `Companies: looked up those of ${clients.length} sign-ups and ${organizations.length} companies in the app; ${totalDocs} new ones to check`,
  )
}

export async function down({ payload, session }: MigrateDownArgs): Promise<void> {
  const { clients, companies, organizations } = payload.db.collections
  const exhibitors = payload.db.collections['event-exhibitors'].collection
  const products = payload.db.collections['vigor-products'].collection
  const versions = payload.db.versions['vigor-products'].collection
  const used = [
    ...(await products.distinct('company', {}, { session })),
    ...(await versions.distinct('version.company', {}, { session })),
  ]

  await companies.collection.deleteMany(
    { _id: { $nin: used }, reviewStatus: 'newSignup' },
    { session },
  )
  await clients.collection.updateMany({}, { $unset: { companyRecord: '' } }, { session })
  await organizations.collection.updateMany(
    { verification: { $ne: 'verified' } },
    { $unset: { company: '' } },
    { session },
  )
  await exhibitors.deleteMany({ attendanceStatus: 'planned', discoveredAt: null }, { session })
  await exhibitors.updateMany(
    { attendanceStatus: 'planned' },
    { $set: { attendanceStatus: 'withdrawn', withdrawnAt: new Date() }, $unset: { saidBy: '' } },
    { session },
  )
}
