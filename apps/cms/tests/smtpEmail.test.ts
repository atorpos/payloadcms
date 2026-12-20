import type { AddressInfo, Socket } from 'node:net'

import assert from 'node:assert/strict'
import net from 'node:net'
import { after, before, beforeEach, test } from 'node:test'

import { describeSmtpError, smtpAdapter } from '../src/email/smtp.ts'

// MARK: A fake SMTP server on localhost (synthetic addresses and credentials, nothing real)

type Delivery = { data: string; from: string; to: string[] }

const server = {
  deliveries: [] as Delivery[],
  logins: [] as string[],
  offersStartTLS: false,
  port: 0,
  rejectRecipients: false,
}

const fakeServer = net.createServer((socket: Socket) => {
  let buffer = ''
  let readingData = false
  let current: Delivery = { data: '', from: '', to: [] }
  const reply = (line: string) => socket.write(`${line}\r\n`)

  reply('220 fake.smtp.test ESMTP')
  socket.on('data', (chunk) => {
    buffer += chunk.toString('utf8')
    let end: number
    while ((end = buffer.indexOf('\r\n')) >= 0) {
      const line = buffer.slice(0, end)
      buffer = buffer.slice(end + 2)

      if (readingData) {
        if (line === '.') {
          readingData = false
          server.deliveries.push(current)
          current = { data: '', from: '', to: [] }
          reply('250 2.0.0 Ok: queued as FAKE123')
        } else {
          current.data += `${line.startsWith('..') ? line.slice(1) : line}\n`
        }
        continue
      }

      const command = line.toUpperCase()
      if (command.startsWith('EHLO')) {
        reply('250-fake.smtp.test')
        if (server.offersStartTLS) {
          reply('250-STARTTLS')
        }
        reply('250 AUTH PLAIN LOGIN')
      } else if (command.startsWith('AUTH PLAIN ')) {
        const [, user, pass] = Buffer.from(line.slice(11), 'base64').toString('utf8').split('\0')
        server.logins.push(`${user}:${pass}`)
        reply(user === 'ses-smtp-user' && pass === 'ses-smtp-password' ? '235 2.7.0 Authentication successful' : '535 Authentication Credentials Invalid')
      } else if (command.startsWith('MAIL FROM:')) {
        current.from = line.slice(10).trim()
        reply('250 Ok')
      } else if (command.startsWith('RCPT TO:')) {
        const to = line.slice(8).trim()
        if (server.rejectRecipients) {
          reply(`550 5.1.1 ${to}: Recipient address rejected`)
        } else {
          current.to.push(to)
          reply('250 Ok')
        }
      } else if (command === 'DATA') {
        readingData = true
        reply('354 End data with <CR><LF>.<CR><LF>')
      } else if (command === 'RSET') {
        current = { data: '', from: '', to: [] }
        reply('250 Ok')
      } else if (command === 'QUIT') {
        reply('221 Bye')
        socket.end()
      } else {
        reply('502 5.5.1 Unrecognized command')
      }
    }
  })
  socket.on('error', () => {})
})

before(async () => {
  await new Promise<void>((resolve) => fakeServer.listen(0, '127.0.0.1', resolve))
  server.port = (fakeServer.address() as AddressInfo).port
})

after(async () => {
  await new Promise<void>((resolve) => fakeServer.close(() => resolve()))
})

beforeEach(() => {
  server.deliveries = []
  server.logins = []
  server.offersStartTLS = false
  server.rejectRecipients = false
})

const env = (overrides: Record<string, string> = {}): Record<string, string> => ({
  EMAIL_FROM_ADDRESS: 'cms@example.test',
  EMAIL_FROM_NAME: 'Example CMS',
  SMTP_HOST: '127.0.0.1',
  SMTP_PASSWORD: 'ses-smtp-password',
  SMTP_PORT: String(server.port),
  SMTP_SECURITY: 'none',
  SMTP_USERNAME: 'ses-smtp-user',
  ...overrides,
})

const adapterFor = (overrides: Record<string, string> = {}) => {
  const adapter = smtpAdapter({ env: env(overrides) })
  assert.ok(adapter)
  return adapter({ payload: {} as never })
}

// MARK: Tests

test('should leave email off (Payload logs it) without SMTP_HOST', () => {
  assert.equal(smtpAdapter({ env: { EMAIL_FROM_ADDRESS: 'cms@example.test' } }), undefined)
  assert.equal(smtpAdapter({ env: { SMTP_HOST: '  ' } }), undefined)
})

test('should stop at startup on settings that cannot work', () => {
  assert.throws(() => smtpAdapter({ env: env({ EMAIL_FROM_ADDRESS: '' }) }), /EMAIL_FROM_ADDRESS/)
  assert.throws(() => smtpAdapter({ env: env({ EMAIL_FROM_ADDRESS: 'not an address' }) }), /EMAIL_FROM_ADDRESS/)
  assert.throws(() => smtpAdapter({ env: env({ SMTP_PASSWORD: '' }) }), /SMTP_USERNAME and SMTP_PASSWORD/)
  assert.throws(() => smtpAdapter({ env: env({ SMTP_SECURITY: 'ssl' }) }), /SMTP_SECURITY/)
  assert.throws(() => smtpAdapter({ env: env({ SMTP_PORT: 'abc' }) }), /SMTP_PORT/)
  assert.throws(() => smtpAdapter({ env: env({ SMTP_PORT: '70000' }) }), /SMTP_PORT/)
})

test('should sign in and deliver a "forgot password" email as Payload sends it', async () => {
  const email = adapterFor()

  assert.equal(email.name, 'smtp')
  assert.equal(email.defaultFromAddress, 'cms@example.test')
  assert.equal(email.defaultFromName, 'Example CMS')

  const result = (await email.sendEmail({
    from: `"${email.defaultFromName}" <${email.defaultFromAddress}>`,
    html: '<p>Reset your password: <a href="https://cms.example.test/admin/reset/abc">link</a></p>',
    subject: 'Reset your password',
    to: 'editor@example.test',
  })) as { messageID: string }

  assert.deepEqual(server.logins, ['ses-smtp-user:ses-smtp-password'])
  assert.equal(server.deliveries.length, 1)
  const [delivery] = server.deliveries
  assert.equal(delivery!.from, '<cms@example.test>')
  assert.deepEqual(delivery!.to, ['<editor@example.test>'])
  // nodemailer drops the quotes Payload puts around the name, as they aren't needed
  assert.match(delivery!.data, /^From: Example CMS <cms@example\.test>$/m)
  assert.match(delivery!.data, /^To: editor@example\.test$/m)
  assert.match(delivery!.data, /^Subject: Reset your password$/m)
  assert.match(delivery!.data, /admin\/reset\/abc/)
  assert.match(result.messageID, /@/)
})

test('should send from EMAIL_FROM_ADDRESS when a message names no sender', async () => {
  const email = adapterFor()

  await email.sendEmail({ subject: 'Hello', text: 'Plain text', to: ['a@example.test', 'b@example.test'] })

  const [delivery] = server.deliveries
  assert.equal(delivery!.from, '<cms@example.test>')
  assert.deepEqual(delivery!.to, ['<a@example.test>', '<b@example.test>'])
  assert.match(delivery!.data, /^From: Example CMS <cms@example\.test>$/m)
})

test('should refuse to send without encryption when STARTTLS is required', async () => {
  const email = adapterFor({ SMTP_SECURITY: 'starttls' })

  await assert.rejects(email.sendEmail({ subject: 'Hello', text: 'x', to: 'editor@example.test' }), /SMTP server/)

  assert.deepEqual(server.logins, [], 'the password must not be sent in plain text')
  assert.equal(server.deliveries.length, 0)
})

test('should default to STARTTLS', async () => {
  const email = adapterFor({ SMTP_SECURITY: '' })

  await assert.rejects(email.sendEmail({ subject: 'Hello', text: 'x', to: 'editor@example.test' }))

  assert.deepEqual(server.logins, [])
})

test('should report a refusal without the addresses it quotes', async () => {
  server.rejectRecipients = true
  const email = adapterFor()

  const err = await email.sendEmail({ subject: 'Hello', text: 'x', to: 'editor@example.test' }).then(
    () => assert.fail('the email should not be sent'),
    (error: unknown) => error as Error,
  )

  assert.match(err.message, /^The SMTP server didn't take the email: /)
  assert.match(err.message, /550 5\.1\.1 <address>: Recipient address rejected/)
  assert.doesNotMatch(err.message, /example\.test/)
  assert.equal(err.cause, undefined)
})

test('should report wrong credentials', async () => {
  const email = adapterFor({ SMTP_PASSWORD: 'wrong-password' })

  await assert.rejects(
    email.sendEmail({ subject: 'Hello', text: 'x', to: 'editor@example.test' }),
    /EAUTH .*535 Authentication Credentials Invalid/,
  )
  assert.equal(server.deliveries.length, 0)
})

test('should describe SMTP errors with addresses redacted', () => {
  assert.equal(
    describeSmtpError({
      err: Object.assign(new Error('Message failed'), {
        code: 'EMESSAGE',
        response:
          '554 Message rejected: Email address is not verified. The following identities failed the check in region US-EAST-1: cms@example.test',
      }),
    }),
    'EMESSAGE 554 Message rejected: Email address is not verified. The following identities failed the check in region US-EAST-1: <address>',
  )
  assert.equal(
    describeSmtpError({ err: Object.assign(new Error('Connection timeout'), { code: 'ETIMEDOUT' }) }),
    'ETIMEDOUT Connection timeout',
  )
  assert.equal(describeSmtpError({ err: 'boom "x@y.z"' }), 'boom "<address>"')
})
