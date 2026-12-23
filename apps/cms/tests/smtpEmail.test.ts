import assert from 'node:assert/strict'
import net from 'node:net'
import { after, before, beforeEach, test } from 'node:test'

import { outcomeOf, readSmtpSettings, smtpAdapter } from '../src/email/smtp.ts'

/** A loopback SMTP server: AUTH PLAIN/LOGIN with one password, no STARTTLS, optionally refusing every message */
const fakeSmtp = {
  authAttempts: 0,
  dropAt: '' as '' | 'data' | 'recipient',
  mails: [] as { data: string; from: string; to: string[] }[],
  port: 0,
  refuseWith: '',
  server: undefined as net.Server | undefined,
}
const PASSWORD = 'test-password'

const serve = (socket: net.Socket) => {
  socket.setEncoding('utf8')
  const reply = (line: string) => socket.write(`${line}\r\n`)
  const decode = (text: string) => Buffer.from(text, 'base64').toString('utf8')
  const login = (user: string, pass: string) => {
    fakeSmtp.authAttempts++
    reply(user === 'cms' && pass === PASSWORD ? '235 Authentication successful' : '535 Authentication Credentials Invalid')
  }
  let buffer = ''
  let data: string | undefined
  let from = ''
  let to: string[] = []
  let loginStep: 'pass' | 'user' | undefined
  let loginUser = ''

  reply('220 fake.smtp ESMTP')
  socket.on('data', (chunk: string) => {
    buffer += chunk
    for (let end = buffer.indexOf('\r\n'); end >= 0; end = buffer.indexOf('\r\n')) {
      const line = buffer.slice(0, end)
      buffer = buffer.slice(end + 2)

      if (data !== undefined) {
        if (line !== '.') {
          data += `${line.startsWith('..') ? line.slice(1) : line}\n`
          continue
        }
        if (fakeSmtp.dropAt === 'data') {
          socket.destroy()
          return
        }
        if (fakeSmtp.refuseWith) {
          reply(fakeSmtp.refuseWith)
        } else {
          fakeSmtp.mails.push({ data, from, to })
          reply('250 Ok queued')
        }
        data = undefined
        continue
      }

      if (loginStep === 'user') {
        loginUser = decode(line)
        loginStep = 'pass'
        reply('334 UGFzc3dvcmQ6')
        continue
      }
      if (loginStep === 'pass') {
        loginStep = undefined
        login(loginUser, decode(line))
        continue
      }

      const [verb = '', ...args] = line.split(' ')
      switch (verb.toUpperCase()) {
        case 'AUTH':
          if (args[0]?.toUpperCase() === 'PLAIN' && args[1]) {
            const [, user = '', pass = ''] = decode(args[1]).split('\0')
            login(user, pass)
          } else if (args[0]?.toUpperCase() === 'LOGIN') {
            loginStep = 'user'
            reply('334 VXNlcm5hbWU6')
          } else {
            reply('504 Unrecognized authentication type')
          }
          break
        case 'DATA':
          data = ''
          reply('354 End data with <CR><LF>.<CR><LF>')
          break
        case 'EHLO':
          socket.write('250-fake.smtp\r\n250 AUTH PLAIN LOGIN\r\n')
          break
        case 'MAIL':
          from = line.match(/<([^>]*)>/)?.[1] ?? ''
          to = []
          reply('250 Ok')
          break
        case 'QUIT':
          reply('221 Bye')
          socket.end()
          break
        case 'RCPT':
          if (fakeSmtp.dropAt === 'recipient') {
            socket.destroy()
            return
          }
          to.push(line.match(/<([^>]*)>/)?.[1] ?? '')
          reply('250 Ok')
          break
        case 'RSET':
          reply('250 Ok')
          break
        default:
          reply('502 Command not implemented')
      }
    }
  })
}

before(async () => {
  fakeSmtp.server = net.createServer(serve)
  await new Promise<void>((resolve) => fakeSmtp.server?.listen(0, '127.0.0.1', resolve))
  fakeSmtp.port = (fakeSmtp.server.address() as net.AddressInfo).port
})

after(() => {
  fakeSmtp.server?.close()
})

beforeEach(() => {
  fakeSmtp.authAttempts = 0
  fakeSmtp.dropAt = ''
  fakeSmtp.mails = []
  fakeSmtp.refuseWith = ''
})

const env = (overrides: Record<string, string> = {}): NodeJS.ProcessEnv => ({
  EMAIL_FROM_ADDRESS: 'noreply@vigor.example',
  EMAIL_FROM_NAME: 'Vigor CMS',
  SMTP_HOST: '127.0.0.1',
  SMTP_PASSWORD: PASSWORD,
  SMTP_PORT: String(fakeSmtp.port),
  SMTP_SECURITY: 'none',
  SMTP_USERNAME: 'cms',
  ...overrides,
})

/** Payload as the adapter uses it: only the logger */
const fakePayload = () => {
  const logs: string[] = []
  const payload = {
    logger: {
      error: ({ msg }: { msg: string }) => logs.push(`error: ${msg}`),
      warn: ({ msg }: { msg: string }) => logs.push(`warn: ${msg}`),
    },
  } as never // a stand-in for Payload, which the adapter only logs with
  return { logs, payload }
}

const initialize = (environment: NodeJS.ProcessEnv) => {
  const adapter = smtpAdapter({ env: environment })
  assert.ok(adapter)
  const { logs, payload } = fakePayload()
  return { email: adapter({ payload }), logs }
}

test('without SMTP_HOST and EMAIL_FROM_ADDRESS, email is not set up and Payload logs emails instead', () => {
  assert.equal(smtpAdapter({ env: {} }), undefined)
  assert.deepEqual(readSmtpSettings({ env: { SMTP_PASSWORD: 'x' } }), {})
})

test('reads the defaults: port 587, starttls and "Payload CMS"', () => {
  const { settings } = readSmtpSettings({
    env: { EMAIL_FROM_ADDRESS: ' noreply@vigor.example ', SMTP_HOST: 'email-smtp.eu-west-1.amazonaws.com' },
  })
  assert.deepEqual(settings, {
    fromAddress: 'noreply@vigor.example',
    fromName: 'Payload CMS',
    host: 'email-smtp.eu-west-1.amazonaws.com',
    password: '',
    port: 587,
    security: 'starttls',
    username: '',
  })
})

test('names what is wrong with the settings', () => {
  const problem = (environment: NodeJS.ProcessEnv) => readSmtpSettings({ env: environment }).problem
  assert.match(problem({ EMAIL_FROM_ADDRESS: 'noreply@vigor.example' }) ?? '', /set SMTP_HOST/)
  assert.match(problem({ SMTP_HOST: 'smtp.vigor.example' }) ?? '', /set EMAIL_FROM_ADDRESS/)
  assert.match(problem(env({ SMTP_SECURITY: 'ssl' })) ?? '', /SMTP_SECURITY must be starttls, tls or none, not "ssl"/)
  assert.match(problem(env({ SMTP_PORT: '587a' })) ?? '', /SMTP_PORT must be a port number/)
  assert.match(problem(env({ SMTP_PORT: '70000' })) ?? '', /SMTP_PORT must be a port number/)
})

test('sends a forgot-password email the way Payload asks for it', async () => {
  const { email, logs } = initialize(env())
  assert.equal(email.defaultFromAddress, 'noreply@vigor.example')
  assert.equal(email.defaultFromName, 'Vigor CMS')

  await email.sendEmail({
    from: `"${email.defaultFromName}" <${email.defaultFromAddress}>`,
    html: '<p>Reset your password: <a href="https://cms.vigor.example/admin/reset/abc">link</a></p>',
    subject: 'Reset your password',
    to: 'editor@vigor.example',
  })

  assert.deepEqual(logs, [])
  assert.equal(fakeSmtp.authAttempts, 1)
  assert.equal(fakeSmtp.mails.length, 1)
  const [mail] = fakeSmtp.mails
  assert.equal(mail?.from, 'noreply@vigor.example')
  assert.deepEqual(mail?.to, ['editor@vigor.example'])
  assert.match(mail?.data ?? '', /^From: "?Vigor CMS"? <noreply@vigor\.example>$/m)
  assert.match(mail?.data ?? '', /^Subject: Reset your password$/m)
  assert.match(mail?.data ?? '', /admin\/reset\/abc/)
})

test('sends from the default sender when the email names none', async () => {
  const { email } = initialize(env())
  await email.sendEmail({ subject: 'Hello', text: 'Hi', to: 'editor@vigor.example' })
  assert.match(fakeSmtp.mails[0]?.data ?? '', /^From: "?Vigor CMS"? <noreply@vigor\.example>$/m)
})

test('a wrong password fails with the server answer', async () => {
  const { email } = initialize(env({ SMTP_PASSWORD: 'wrong' }))
  await assert.rejects(
    email.sendEmail({ subject: 'Hello', text: 'Hi', to: 'editor@vigor.example' }),
    /The mail server didn't take the email: .*535 Authentication Credentials Invalid/,
  )
  assert.equal(fakeSmtp.mails.length, 0)
})

test('a refused email fails without the addresses the server quotes, and without the original error', async () => {
  fakeSmtp.refuseWith =
    '554 Message rejected: Email address is not verified. The following identities failed the check in region ' +
    'US-WEST-2: noreply@vigor.example, editor@vigor.example'
  const { email } = initialize(env())

  const error = await email.sendEmail({ subject: 'Hello', text: 'Hi', to: 'editor@vigor.example' }).then(
    () => undefined,
    (err: unknown) => err,
  )

  assert.ok(error instanceof Error)
  assert.match(error.message, /554 Message rejected: Email address is not verified/)
  assert.match(error.message, /<address>, <address>/)
  assert.doesNotMatch(error.message, /vigor\.example/)
  assert.equal(error.cause, undefined)
})

test('a lost connection: whether the email may have arrived', async () => {
  const { email } = initialize(env())
  const lostAt = async (step: typeof fakeSmtp.dropAt) => {
    fakeSmtp.dropAt = step
    return email.sendEmail({ subject: 'Hello', text: 'Hi', to: 'editor@vigor.example' }).then(
      () => 'sent',
      (err: unknown) => outcomeOf(err),
    )
  }

  assert.equal(await lostAt('recipient'), 'later')
  assert.equal(await lostAt('data'), 'unknown')
  assert.equal(await lostAt(''), 'sent')

  const unreachable = initialize(env({ SMTP_PORT: '1' }))
  await assert.rejects(
    unreachable.email.sendEmail({ subject: 'Hello', text: 'Hi', to: 'editor@vigor.example' }),
    (err: unknown) => outcomeOf(err) === 'later',
  )
})

test('starttls, the default, never logs in or sends over an unencrypted connection', async () => {
  const environment = env()
  delete environment.SMTP_SECURITY
  const { email } = initialize(environment)

  await assert.rejects(email.sendEmail({ subject: 'Hello', text: 'Hi', to: 'editor@vigor.example' }), /STARTTLS/i)
  assert.equal(fakeSmtp.authAttempts, 0)
  assert.equal(fakeSmtp.mails.length, 0)
})

test('wrong settings are logged at startup, and sending fails with the reason', async () => {
  const { email, logs } = initialize(env({ SMTP_SECURITY: 'ssl' }))
  assert.deepEqual(logs, ['error: Emails can\'t be sent: SMTP_SECURITY must be starttls, tls or none, not "ssl"'])
  await assert.rejects(
    email.sendEmail({ subject: 'Hello', text: 'Hi', to: 'editor@vigor.example' }),
    /Emails can't be sent: SMTP_SECURITY must be/,
  )
  assert.equal(fakeSmtp.mails.length, 0)
})

test('an old SENDGRID_API_KEY is pointed out', () => {
  const { logs } = initialize(env({ SENDGRID_API_KEY: 'SG.old' }))
  assert.deepEqual(logs, ['warn: SENDGRID_API_KEY is no longer used: emails go over SMTP (README: "Email")'])
})
