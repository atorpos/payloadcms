import type { EmailReview } from '../edm/options'
import type { Client } from '../payload-types'

/**
 * Reads the old client files for scripts/import-clients.ts: the client master and the list of contacts reviewed for
 * EDMs, two CSV files with a header line. Only turns rows into client records; saving them is up to the script.
 *
 * The files hold personal data and stay outside this public repository, so problems name the line, never what's in it.
 */

type Row = Record<string, string>

export type ClientFileProblem = { file: 'edm' | 'master'; line: number; message: string }

export type FileClient = Pick<
  Client,
  | 'address'
  | 'clientCodes'
  | 'company'
  | 'contactName'
  | 'email'
  | 'fax'
  | 'oldWebDomains'
  | 'otherCompanyNames'
  | 'otherContacts'
  | 'otherPhones'
  | 'phone'
  | 'sourceRecords'
  | 'status'
  | 'unreadableEmail'
  | 'website'
> & { edm: NonNullable<Client['edm']>; line: number }

/** Columns without which a file isn't the one expected */
const REQUIRED = {
  edm: ['Email', 'Company', 'Christmas_review'],
  master: ['Email', 'Company', 'Christmas_review', 'Marketing_permission', 'Source_records'],
}

const REVIEWS: Record<string, EmailReview> = {
  '1 - Email on matching site': 'onSite',
  '2 - Likely active business': 'likelyActive',
  '3 - Matching website': 'matchingSite',
  'Alternative address': 'alternative',
  'Correct email': 'correctEmail',
  'Do not contact': 'doNotContact',
  'Hold for domain check': 'holdDomain',
  'No email': 'noEmail',
  'Review contact details': 'reviewContact',
  'Verify company and contact': 'verifyCompany',
  'Wrong address or prior bounce': 'wrongAddress',
}

type Check = NonNullable<NonNullable<Client['edm']>['check']>

const MAIL_DOMAINS: Record<string, Check['mailDomain']> = {
  'Domain not found': 'notFound',
  Inconclusive: 'inconclusive',
  'Mail route found': 'found',
  'Mail server not resolved': 'notResolved',
  'No MX record': 'noMx',
  'Rejects email': 'rejects',
  'Unusable or parked mail server': 'parked',
}

const ADDRESS_TYPES: Record<string, Check['addressType']> = {
  Administrative: 'administrative',
  Other: 'other',
  'Shared or role': 'shared',
}

const PERMISSIONS: Record<string, NonNullable<Client['edm']>['permission']> = {
  'Do not contact': 'doNotContact',
  'Not documented': 'notDocumented',
}

const STATUSES: Record<string, Client['status']> = {
  'Likely active': 'active',
  'Matching website': 'active',
  Unconfirmed: 'unconfirmed',
}

/** Misspelled, or two names for one country: an EDM can go to the clients of a country */
const COUNTRIES: Record<string, string> = {
  Briasil: 'Brazil',
  Burma: 'Myanmar',
  Korea: 'South Korea',
  'Slovak Republic': 'Slovakia',
  Turklye: 'Turkey',
}

/** A CSV file's lines, each with its cells: quoted cells can hold commas, quotes ("") and line breaks */
export const parseCsv = (text: string): { cells: string[]; line: number }[] => {
  const rows: { cells: string[]; line: number }[] = []
  const input = text.replace(/^\uFEFF/, '')
  let cells: string[] = []
  let cell = ''
  let isQuoted = false
  let line = 1
  let start = 1

  const endRow = () => {
    cells.push(cell)
    if (cells.some((value) => value.trim())) {
      rows.push({ cells, line: start })
    }
    cells = []
    cell = ''
  }

  for (let i = 0; i < input.length; i++) {
    const char = input[i]!

    if (char === '\n') {
      line++
    }

    if (isQuoted) {
      if (char !== '"') {
        cell += char
      } else if (input[i + 1] === '"') {
        cell += '"'
        i++
      } else {
        isQuoted = false
      }
    } else if (char === '"' && !cell) {
      isQuoted = true
    } else if (char === ',') {
      cells.push(cell)
      cell = ''
    } else if (char === '\n') {
      endRow()
      start = line
    } else if (char !== '\r') {
      cell += char
    }
  }
  endRow()

  return rows
}

const readRows = ({
  file,
  problems,
  text,
}: {
  file: 'edm' | 'master'
  problems: ClientFileProblem[]
  text: string
}): { line: number; row: Row }[] => {
  const [header, ...lines] = parseCsv(text)
  const columns = header?.cells.map((name) => name.trim()) ?? []
  const missing = REQUIRED[file].filter((name) => !columns.includes(name))

  if (missing.length) {
    problems.push({ file, line: 1, message: `these columns are missing: ${missing.join(', ')}` })
    return []
  }

  return lines.flatMap(({ cells, line }) => {
    if (cells.length !== columns.length) {
      problems.push({
        file,
        line,
        message: `has ${cells.length} cells instead of ${columns.length}`,
      })
      return []
    }
    return [{ line, row: Object.fromEntries(columns.map((name, i) => [name, cells[i]!.trim()])) }]
  })
}

const list = (value: string | undefined) => [
  ...new Set(
    (value ?? '')
      .split(' | ')
      .map((part) => part.trim())
      .filter(Boolean),
  ),
]

/** As ../edm/eligibility.ts keeps them; this module imports nothing, so that its test can load it */
const normalizeEmail = (email: string | undefined) => email?.trim().toLowerCase() || null

const isEmail = (value: string) => /^[^\s@"(),:;<>[\\\]]+@(?:[\w-]+\.)+[a-z]{2,}$/i.test(value)
const isUrl = (value: string) => /^https?:\/\/\S+$/.test(value)
const dayOf = (value: string | undefined) =>
  value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00.000Z` : undefined

/**
 * The clients of both files together: every row of the master, marked "Can receive EDMs" when its address is on the
 * reviewed list, and a client of its own for a reviewed address the master doesn't have. Someone who asked not to be
 * contacted never gets EDMs, whatever the list says.
 */
export const readClientFiles = ({
  edm,
  master,
}: {
  edm?: string
  master: string
}): { clients: FileClient[]; problems: ClientFileProblem[]; receiving: number } => {
  const problems: ClientFileProblem[] = []
  const rows = readRows({ file: 'master', problems, text: master })
  const reviewed = new Map<string, { line: number; row: Row }>()

  for (const entry of edm === undefined ? [] : readRows({ file: 'edm', problems, text: edm })) {
    const email = normalizeEmail(entry.row.Email)

    if (!email || !isEmail(email)) {
      problems.push({ file: 'edm', line: entry.line, message: 'has no valid email address' })
    } else {
      reviewed.set(email, entry)
    }
  }

  const clients: FileClient[] = []
  const seen = new Map<string, number>()

  const add = (file: 'edm' | 'master', line: number, row: Row) => {
    const email = normalizeEmail(row.Email)
    const review = email ? reviewed.get(email)?.row : undefined
    const client = toClient({ file, line, problems, review, row })

    if (client.email) {
      const before = seen.get(client.email)

      if (before !== undefined) {
        problems.push({ file, line, message: `has the same email address as line ${before}` })
        return
      }
      seen.set(client.email, line)
    }
    clients.push(client)
  }

  rows.forEach(({ line, row }) => add('master', line, row))

  for (const [email, { line, row }] of reviewed) {
    if (!seen.has(email)) {
      add('edm', line, row)
    }
  }

  return {
    clients,
    problems,
    receiving: clients.filter((client) => client.edm.receives).length,
  }
}

const toClient = ({
  file,
  line,
  problems,
  review,
  row,
}: {
  file: 'edm' | 'master'
  line: number
  problems: ClientFileProblem[]
  /** The same contact on the reviewed list */
  review: Row | undefined
  row: Row
}): FileClient => {
  // The reviewed list's own columns count, where it has them
  const value = (name: string) => review?.[name] || row[name] || undefined
  const known = <T>(name: string, values: Record<string, T>): T | undefined => {
    const text = value(name)

    if (text && !Object.hasOwn(values, text)) {
      problems.push({ file, line, message: `has an unknown ${name}` })
      return undefined
    }
    return text ? values[text] : undefined
  }

  const address = value('Email')
  const email = address && isEmail(address) ? normalizeEmail(address) : null
  const listed = known('Marketing_permission', PERMISSIONS) ?? 'notDocumented'
  // In either file, it counts
  const permission = row.Marketing_permission === 'Do not contact' ? 'doNotContact' : listed
  const country = value('Country_or_region')
  const website = value('Company_URL')
  const evidenceUrl = value('Email_evidence_URL')

  return {
    address: {
      city: value('City'),
      country: country && (COUNTRIES[country] ?? country),
      postalCode: value('Postal_code'),
      state: value('State_region'),
      street: value('Street_address'),
    },
    clientCodes: list(row.Client_codes),
    // Required: a few old records have a person only, or a phone number
    company: value('Company') || value('Contact_on_file') || 'Unknown company',
    contactName: value('Contact_on_file'),
    edm: {
      check: {
        addressType: known('Address_type', ADDRESS_TYPES),
        checkedAt: dayOf(value('Email_match_checked') || value('Domain_check_date')),
        evidence: value('Activity_evidence'),
        evidenceUrl: evidenceUrl && isUrl(evidenceUrl) ? evidenceUrl : undefined,
        mailDomain: known('Mail_domain_check', MAIL_DOMAINS),
        notes: list(row.Review_notes).join('; ') || undefined,
        review: known('Christmas_review', REVIEWS),
      },
      permission,
      receives: Boolean(review && email) && permission !== 'doNotContact',
    },
    email,
    fax: value('Fax_or_mobile'),
    line,
    oldWebDomains: list(row.Original_web_domains),
    otherCompanyNames: list(row.Other_company_names),
    otherContacts: list(row.Other_contact_names),
    otherPhones: list(row.Other_phone),
    phone: value('Phone'),
    sourceRecords: list(row.Source_records),
    status: known('Company_activity', STATUSES) ?? 'unconfirmed',
    unreadableEmail: value('Unparsed_email_text') ?? (email ? undefined : address),
    website: website && isUrl(website) ? website : undefined,
  }
}
