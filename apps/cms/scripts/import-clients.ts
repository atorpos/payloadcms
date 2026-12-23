/**
 * Imports the clients of the old client files into Clients, as clients of your own company, and marks those on the
 * reviewed list as "Can receive EDMs" (README: "Importing the old client files").
 *
 *   pnpm payload run scripts/import-clients.ts <master.csv> --edm <review.csv> --client-of "Example Gems" --dry-run
 *   pnpm payload run scripts/import-clients.ts <master.csv> --edm <review.csv> --client-of "Example Gems"
 *
 * Options:
 *   --edm <file>         the contacts reviewed for EDMs; without it, nobody is marked
 *   --client-of <name>   your own company: found on the company list by name, or added to it. Not needed once it's set
 *                        under Marketing → Settings
 *   --update-checks      also for clients imported before: takes the email check, "Can receive EDMs" and "Do not
 *                        contact" from the files again, e.g. after a new review
 *   --dry-run            check the files and show what would happen; nothing is saved
 *
 * On the server, deploy/import-clients.sh runs this inside Docker.
 *
 * Every line is checked first: one that can't be read stops the import before anything is saved. Running it again is
 * safe: clients imported before keep what the team changed, and a client the team had already, with the same email,
 * only gets what was still empty. Nothing personal is printed: problems name the line.
 */
/* eslint-disable no-console -- a command-line script */
import type { Payload } from 'payload'

import { readFile } from 'fs/promises'
import { getPayload } from 'payload'

import type { FileClient } from '../src/clients/clientFile'
import type { Client } from '../src/payload-types'

import { readClientFiles } from '../src/clients/clientFile'
import { ownCompany } from '../src/clients/ownClients'
import { normalizeEmail } from '../src/edm/eligibility'
import { isCompanyName, matchSignup, normalizeName } from '../src/exhibitors/companyMatching'
import { findCandidates } from '../src/exhibitors/findCandidates'
import config from '../src/payload.config'

const USAGE =
  'Usage: pnpm payload run scripts/import-clients.ts <master.csv> [--edm <review.csv>] [--client-of <company>] [--update-checks] [--dry-run]'
const SOURCE = 'Old client files'
const MAX_PROBLEMS_SHOWN = 20

const fail = (message: string): never => {
  console.error(message)
  process.exit(1)
}

const readArgs = (args: string[]) => {
  const values: Record<string, string> = {}
  const flags = new Set<string>()
  const files: string[] = []

  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!

    if (arg === '--dry-run' || arg === '--update-checks') {
      flags.add(arg)
    } else if (arg === '--edm' || arg === '--client-of') {
      const value = args[++i]

      if (!value || value.startsWith('--')) {
        fail(`${arg} needs a value.\n${USAGE}`)
      }
      values[arg] = value!
    } else if (arg.startsWith('--')) {
      // A mistyped --dry-run must not run a real import
      fail(`Unknown option: ${arg}\n${USAGE}`)
    } else {
      files.push(arg)
    }
  }

  if (files.length !== 1) {
    fail(`Give the path of the client master file.\n${USAGE}`)
  }

  return {
    clientOf: values['--client-of'],
    dryRun: flags.has('--dry-run'),
    edmPath: values['--edm'],
    masterPath: files[0]!,
    updateChecks: flags.has('--update-checks'),
  }
}

const readText = async (path: string) =>
  readFile(path, 'utf8').catch(() => fail(`Can't read ${path}`))

/** Your own company: as set, or else found by name; `id: null` when it has to be added to the list */
const findOwnCompany = async ({
  name,
  payload,
}: {
  name: string | undefined
  payload: Payload
}) => {
  const set = await ownCompany({ payload })

  if (!name) {
    return set
      ? { id: set, isSet: true }
      : fail(
          `Say whose clients they are with --client-of, or set your company under Marketing → Settings.\n${USAGE}`,
        )
  }

  const { docs } = await payload.find({
    collection: 'companies',
    depth: 0,
    overrideAccess: true,
    pagination: false,
    where: { matchNames: { in: [normalizeName(name)] } },
  })

  if (set) {
    return docs.some(({ id }) => id === set)
      ? { id: set, isSet: true }
      : fail(
          `Another company is set as yours under Marketing → Settings. Change it there, or leave out --client-of.`,
        )
  }
  if (docs.length > 1) {
    fail(
      `${docs.length} companies on the list are called "${name}". Choose yours under Marketing → Settings.`,
    )
  }

  return { id: docs[0]?.id ?? null, isSet: false }
}

/** The company on the list a client is, as for a sign-up (../src/exhibitors/signupCompanies.ts); never a new one */
const listedCompany = async ({ client, payload }: { client: FileClient; payload: Payload }) => {
  if (!isCompanyName(client.company)) {
    return null
  }

  const details = {
    name: client.company,
    country: client.address?.country,
    website: client.website,
  }
  const candidates = await findCandidates({ details, payload })

  return (
    matchSignup(
      details,
      candidates.filter(({ reviewStatus }) => reviewStatus !== 'newSignup'),
    ).company?.id ?? null
  )
}

const isEmpty = (value: unknown) =>
  value === null || value === undefined || value === '' || (Array.isArray(value) && !value.length)

/** What the file knows and the client doesn't */
const missingFrom = (client: Client, found: Omit<FileClient, 'line'>) => ({
  ...Object.fromEntries(
    Object.entries(found).filter(
      ([field, value]) =>
        !['address', 'edm', 'status'].includes(field) &&
        !isEmpty(value) &&
        isEmpty(client[field as keyof Client]),
    ),
  ),
  // As one: half of an old address in a new one is wrong
  ...(Object.values(client.address ?? {}).every(isEmpty) ? { address: found.address } : {}),
})

const idsOf = (value: Client['clientOf']) =>
  (value ?? []).map((company) => (typeof company === 'object' ? company.id : company))

const { clientOf, dryRun, edmPath, masterPath, updateChecks } = readArgs(process.argv.slice(2))
const { clients, problems, receiving } = readClientFiles({
  edm: edmPath === undefined ? undefined : await readText(edmPath),
  master: await readText(masterPath),
})

if (problems.length || !clients.length) {
  for (const { file, line, message } of problems.slice(0, MAX_PROBLEMS_SHOWN)) {
    console.error(`${file === 'edm' ? 'EDM list' : 'Client master'}, line ${line}: ${message}`)
  }
  if (problems.length > MAX_PROBLEMS_SHOWN) {
    console.error(`… and ${problems.length - MAX_PROBLEMS_SHOWN} more`)
  }
  fail(clients.length ? 'Nothing was imported.' : 'No clients found. Nothing was imported.')
}

const payload = await getPayload({ config })
const own = (await findOwnCompany({ name: clientOf, payload })) as {
  id: null | string
  isSet: boolean
}

// Everyone there already, to find them without a query per line
const { docs: existing } = await payload.find({
  collection: 'clients',
  depth: 0,
  overrideAccess: true,
  pagination: false,
})
const signups = new Map<string, Client>()
const byEmail = new Map<string, Client>()
const byRecord = new Map<string, Client>()

for (const client of existing) {
  const email = normalizeEmail(client.email)

  if (client.appUserId) {
    if (email) signups.set(email, client)
    continue
  }
  if (email && !byEmail.has(email)) byEmail.set(email, client)
  client.sourceRecords?.forEach((record) => byRecord.set(record, client))
}

/** Its email may have been corrected since: then its rows in the old files tell. Not for one of several contacts there. */
const rowsWith = new Map<string, number>()
clients.forEach(({ sourceRecords }) =>
  sourceRecords?.forEach((record) => rowsWith.set(record, (rowsWith.get(record) ?? 0) + 1)),
)
const findExisting = ({ email, sourceRecords }: FileClient) =>
  (email ? byEmail.get(email) : undefined) ??
  sourceRecords
    ?.filter((record) => rowsWith.get(record) === 1)
    .map((record) => byRecord.get(record))
    .find(Boolean)

const plan = clients.map((client) => ({ before: findExisting(client), client }))
const isImported = (client: Client) => Boolean(client.sourceRecords?.length)
const count = {
  added: plan.filter(({ before }) => !before).length,
  completed: plan.filter(({ before }) => before && !isImported(before)).length,
  kept: plan.filter(({ before }) => before && isImported(before)).length,
  linkedToSignup: clients.filter(({ email }) => email && signups.has(email)).length,
  noEmail: clients.filter(({ email }) => !email).length,
}

console.log(
  `${clients.length} clients in the files: ${clients.length - count.noEmail} with an email, ${receiving} marked "Can receive EDMs"`,
)
console.log(
  `  without permission on record among those: ${clients.filter(({ edm }) => edm.receives && edm.permission !== 'agreed').length}`,
)
console.log(
  `  not to be contacted: ${clients.filter(({ edm }) => edm.permission === 'doNotContact').length}`,
)
console.log(
  `New: ${count.added} · there before, completed: ${count.completed} · imported before: ${count.kept}${updateChecks ? ' (their email check is updated)' : ' (kept as they are)'}`,
)
console.log(`Signed up in the app or on the website with the same email: ${count.linkedToSignup}`)
console.log(
  own.id
    ? 'Your company is on the company list.'
    : `"${clientOf}" is added to the company list, which the app shows.`,
)

if (dryRun) {
  console.log('Dry run: nothing was saved.')
  process.exit(0)
}

let company = own.id

if (!company) {
  const created = await payload.create({
    collection: 'companies',
    data: { name: clientOf!, origins: ['team'], reviewStatus: 'ok' },
    depth: 0,
    overrideAccess: true,
  })
  company = created.id
}
if (!own.isSet) {
  await payload.updateGlobal({
    slug: 'marketing-settings',
    data: { ownCompany: company },
    depth: 0,
    overrideAccess: true,
  })
}

let done = 0
let failed = 0
let matched = 0

for (const { before, client } of plan) {
  const { line, ...found } = client

  try {
    const signup = found.email ? signups.get(found.email)?.id : undefined

    if (!before) {
      const companyRecord = await listedCompany({ client, payload })

      if (companyRecord) matched++
      await payload.create({
        collection: 'clients',
        data: { ...found, clientOf: [company], companyRecord, signup, source: SOURCE },
        depth: 0,
        overrideAccess: true,
      })
    } else if (!isImported(before)) {
      await payload.update({
        id: before.id,
        collection: 'clients',
        data: {
          ...missingFrom(before, found),
          clientOf: [...new Set([...idsOf(before.clientOf), company])],
          // What the team set stays; the files can only add
          edm: {
            ...before.edm,
            check: before.edm?.check?.review ? before.edm.check : found.edm.check,
            ...(found.edm.permission === 'doNotContact' ? { permission: 'doNotContact' } : {}),
            receives: before.edm?.receives || found.edm.receives,
          },
          signup: before.signup ?? signup,
        },
        depth: 0,
        overrideAccess: true,
      })
    } else if (updateChecks) {
      await payload.update({
        id: before.id,
        collection: 'clients',
        data: {
          edm: {
            ...before.edm,
            check: found.edm.check,
            // Never the other way: they may have agreed, or asked not to be contacted, since
            ...(found.edm.permission === 'doNotContact' ? { permission: 'doNotContact' } : {}),
            receives: found.edm.receives,
          },
        },
        depth: 0,
        overrideAccess: true,
      })
    }
  } catch (err) {
    failed++
    // The error can quote the value: only its kind and field
    const fields = (err as { data?: { errors?: { path?: string }[] } }).data?.errors
      ?.map(({ path }) => path)
      .join(', ')
    console.error(
      `Line ${line} wasn't saved: ${(err as Error).name}${fields ? ` (${fields})` : ''}`,
    )
  }

  if (++done % 500 === 0) {
    console.log(`  ${done} of ${plan.length}`)
  }
}

console.log(
  `Done. ${matched} new clients are companies on the list already, e.g. exhibitors.${failed ? ` ${failed} weren't saved: run it again after correcting them.` : ''}`,
)
process.exit(failed ? 1 : 0)
