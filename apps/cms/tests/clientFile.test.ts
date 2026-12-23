import assert from 'node:assert/strict'
import { test } from 'node:test'

import { parseCsv, readClientFiles } from '../src/clients/clientFile.ts'

const HEADER = [
  'Email',
  'Company',
  'Contact_on_file',
  'Country_or_region',
  'Christmas_review',
  'Marketing_permission',
  'Company_activity',
  'Company_URL',
  'Other_phone',
  'Unparsed_email_text',
  'Source_records',
  'Email_match_checked',
]
const EDM_HEADER = ['Email', 'Company', 'Christmas_review', 'Marketing_permission']
const csv = (header: string[], ...rows: Record<string, string>[]) =>
  `\uFEFF${[header, ...rows.map((row) => header.map((name) => row[name] ?? ''))]
    .map((cells) => cells.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(','))
    .join('\r\n')}\r\n`

const row = (more: Record<string, string>) => ({
  Christmas_review: 'Correct email',
  Company: 'Example Gems',
  Marketing_permission: 'Not documented',
  Source_records: 'A1',
  ...more,
})

test('CSV with quotes, commas and line breaks', () => {
  assert.deepEqual(parseCsv('\uFEFFa,b\r\n"x, ""y""\nz",\r\n\r\n1,2'), [
    { cells: ['a', 'b'], line: 1 },
    { cells: ['x, "y"\nz', ''], line: 2 },
    { cells: ['1', '2'], line: 5 },
  ])
})

test('both files together', () => {
  const { clients, problems, receiving } = readClientFiles({
    edm: csv(
      EDM_HEADER,
      row({ Christmas_review: '1 - Email on matching site', Email: 'ANN@example.com' }),
      row({
        Christmas_review: '3 - Matching website',
        Company: 'Only Here',
        Email: 'new@example.com',
      }),
      row({ Christmas_review: '3 - Matching website', Email: 'no@example.com' }),
    ),
    master: csv(
      HEADER,
      row({
        Company_activity: 'Matching website',
        Company_URL: 'https://www.example.com',
        Country_or_region: 'Turklye',
        Email: 'ann@example.com',
        Email_match_checked: '2026-01-02',
        Other_phone: '1 | 2 | 1',
        Source_records: 'A1 | A2',
      }),
      row({
        Company: '',
        Contact_on_file: 'Bo Example',
        Email: '',
        Unparsed_email_text: 'bo at example',
      }),
      row({
        Christmas_review: 'Do not contact',
        Email: 'no@example.com',
        Marketing_permission: 'Do not contact',
      }),
    ),
  })

  assert.deepEqual(problems, [])
  assert.equal(clients.length, 4)
  assert.equal(receiving, 2)

  const [ann, bo, no, only] = clients
  assert.equal(ann?.email, 'ann@example.com')
  assert.equal(ann?.address?.country, 'Turkey')
  assert.deepEqual(ann?.otherPhones, ['1', '2'])
  assert.deepEqual(ann?.sourceRecords, ['A1', 'A2'])
  assert.equal(ann?.status, 'active')
  assert.equal(ann?.edm.receives, true)
  assert.equal(ann?.edm.permission, 'notDocumented')
  assert.equal(ann?.edm.check?.review, 'onSite')
  assert.equal(ann?.edm.check?.checkedAt, '2026-01-02T12:00:00.000Z')

  assert.equal(bo?.company, 'Bo Example')
  assert.equal(bo?.email, null)
  assert.equal(bo?.unreadableEmail, 'bo at example')
  assert.equal(bo?.status, 'unconfirmed')
  assert.equal(bo?.edm.receives, false)

  // Asked not to be contacted: whatever the reviewed list says
  assert.equal(no?.edm.receives, false)
  assert.equal(no?.edm.permission, 'doNotContact')

  assert.equal(only?.company, 'Only Here')
  assert.equal(only?.edm.receives, true)
})

test('problems name the line, not what is in it', () => {
  const twice = readClientFiles({
    master: csv(HEADER, row({ Email: 'a@example.com' }), row({ Email: 'A@example.com ' })),
  })
  assert.deepEqual(twice.problems, [
    { file: 'master', line: 3, message: 'has the same email address as line 2' },
  ])

  const unknown = readClientFiles({
    edm: csv(EDM_HEADER, row({ Email: 'secret' })),
    master: csv(HEADER, row({ Christmas_review: 'constructor', Email: 'a@example.com' })),
  })
  assert.deepEqual(
    unknown.problems.map(({ file, line }) => [file, line]),
    [
      ['edm', 2],
      ['master', 2],
    ],
  )
  assert.doesNotMatch(JSON.stringify(unknown.problems), /secret|constructor/)

  assert.match(
    readClientFiles({ master: 'x,y\n1,2' }).problems[0]?.message ?? '',
    /columns are missing/,
  )
  assert.match(
    readClientFiles({ master: `${csv(HEADER)}"only one"` }).problems[0]?.message ?? '',
    /1 cells instead of 12/,
  )
})
