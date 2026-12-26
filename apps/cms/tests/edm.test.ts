import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createSign } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'

import type { MarketingSetting } from '../src/payload-types.ts'

import { edmStatusOf } from '../src/edm/eligibility.ts'
import { htmlProblem, MAX_HTML_BYTES, tooManyProblems } from '../src/edm/limits.ts'
import { hasContent, renderEdm, unknownPlaceholders } from '../src/edm/render.ts'
import { answersIn, isSignedBySns, isSnsUrl, signedText } from '../src/edm/snsMessage.ts'
import { createUnsubscribeToken, readUnsubscribeToken } from '../src/edm/unsubscribeToken.ts'
import { EmailNotSentError, outcomeOf } from '../src/email/smtp.ts'

const settings = {
  fromName: 'Example Gems',
  postalAddress: '1 Example Road\nHong Kong',
  reason: 'You are a client of ours.',
} as MarketingSetting

const text = (value: string) => ({
  type: 'text',
  detail: 0,
  format: 0,
  mode: 'normal',
  style: '',
  text: value,
  version: 1,
})
const body = (...children: unknown[]) =>
  ({
    root: { type: 'root', children, direction: null, format: '', indent: 0, version: 1 },
  }) as never
const paragraph = (...children: unknown[]) => ({
  type: 'paragraph',
  children,
  direction: null,
  format: '',
  indent: 0,
  version: 1,
})

const render = (edm: object, contact = { company: 'A & B <Gems>', name: 'Sam' as null | string }) =>
  renderEdm({
    contact,
    edm: { content: 'write', subject: 'Hello', ...edm } as never,
    serverURL: 'https://cms.example.com',
    settings,
    unsubscribeUrl: 'https://cms.example.com/api/edm/unsubscribe?c=code',
  })

test('an EDM written in the CMS', () => {
  const {
    html,
    subject,
    text: plain,
  } = render({
    body: body(paragraph(text('Dear {{name|friend}} of {{company}}, 5 < 6'))),
    buttonLabel: 'See it',
    pageUrl: 'https://www.example.com/edm?a=1&b=2',
    subject: 'For {{name|you}}',
  })

  assert.equal(subject, 'For Sam')
  assert.match(html, /Dear Sam of A &amp; B &lt;Gems&gt;, 5 &lt; 6/)
  assert.match(html, /href="https:\/\/www\.example\.com\/edm\?a=1&amp;b=2"[^>]*>See it</)
  assert.match(html, /View in browser/)
  assert.match(html, /1 Example Road<br>Hong Kong/)
  assert.match(html, /href="https:\/\/cms\.example\.com\/api\/edm\/unsubscribe\?c=code"/)
  assert.match(plain, /Dear Sam of A & B <Gems>, 5 < 6/)
  assert.match(plain, /See it \(https:\/\/www\.example\.com\/edm\?a=1&b=2\)/)
  assert.match(plain, /Unsubscribe \(https:\/\/cms\.example\.com\/api\/edm\/unsubscribe\?c=code\)/)
})

test('a contact without a name, and a name with a line break', () => {
  const nameless = render(
    { body: body(paragraph(text('Dear {{name|friend}}'))), subject: 'Hi {{name}}' },
    { company: 'X', name: null },
  )
  assert.equal(nameless.subject, 'Hi')
  assert.match(nameless.html, /Dear friend/)

  const { subject } = render({ subject: 'Hi {{name}}' }, { company: 'X', name: 'A\r\nBcc: x@y.z' })
  assert.equal(subject, 'Hi A Bcc: x@y.z')
})

test('pasted HTML always ends with the address and the unsubscribe link', () => {
  for (const html of [
    '<html><body class="x"><p>{{name}}</p></body></html>',
    '<p>{{name}}</p>',
    '<html><body><p>{{name}}</p>',
    // The tag's name in a comment, too
    '<html><body><!-- </body> --><p>{{name}}</p></body></html>',
  ]) {
    const { html: result } = render({ content: 'html', html }, { company: '', name: '<b>' })
    const end = result.slice(result.indexOf('&lt;b&gt;'))

    assert.match(end, /1 Example Road/)
    assert.match(end, /unsubscribe\?c=code"/)
  }

  const { html } = render({
    content: 'html',
    html: '<a href="{{page}}">x</a><a href="{{unsubscribe}}">y</a>',
    pageUrl: 'https://www.example.com/?a=1&b=2',
  })
  assert.match(html, /<a href="https:\/\/www\.example\.com\/\?a=1&amp;b=2">x/)
  assert.match(html, /<a href="https:\/\/cms\.example\.com\/api\/edm\/unsubscribe\?c=code">y/)
})

test('an email that would arrive broken', () => {
  const pasted = (html: string) => htmlProblem(render({ content: 'html', html }).html)
  const image = '<img src="data:image/png;base64,iVBORw0KGgo=">'

  assert.equal(
    pasted('<p>Data: image/s of our stand</p><img src="https://www.example.com/a.jpg">'),
    null,
  )
  assert.match(pasted(`<p>Hello</p>${image}`)!, /^An image is inside the HTML/)
  assert.match(
    pasted(`${image}<div style="background:url(DATA:image/svg+xml,%3Csvg)">`)!,
    /^2 images are/,
  )
  // Bytes, not characters: Chinese has three each
  assert.match(pasted('珠'.repeat(MAX_HTML_BYTES / 3))!, /^The email is too long, 10\d KB/)
  assert.equal(pasted('a'.repeat(MAX_HTML_BYTES / 3)), null)
})

test('a replacement with $ is only text', () => {
  const { html } = render(
    { content: 'html', html: '<body>{{company}}</body>' },
    { company: "$& $' $1", name: '' },
  )
  assert.match(html, /\$&amp; \$&#39; \$1/)
})

test('placeholders and empty emails', () => {
  assert.deepEqual(unknownPlaceholders('{{name}} {{ company | x }} {{nmae}}', { isHtml: false }), [
    'nmae',
  ])
  assert.deepEqual(unknownPlaceholders('{{page}}', { isHtml: true }), [])
  assert.deepEqual(unknownPlaceholders('{{page}}', { isHtml: false }), ['page'])

  assert.equal(hasContent({ body: body(paragraph()), content: 'write' } as never), false)
  assert.equal(hasContent({ body: body(paragraph(text('a'))), content: 'write' } as never), true)
  assert.equal(hasContent({ content: 'html', html: '  ' } as never), false)
})

test('who can get EDMs', () => {
  const of = (edm: object, email: null | string = 'a@example.com', isBlocked = false) =>
    edmStatusOf({ client: { edm, email } as never, isBlocked })

  assert.equal(of({ receives: true }), 'ready')
  assert.equal(of({ receives: false }), 'notChosen')
  assert.equal(of({ receives: true }, null), 'noEmail')
  assert.equal(of({ receives: true }, 'a@example.com', true), 'doNotEmail')
  assert.equal(of({ permission: 'doNotContact', receives: true }), 'doNotContact')
})

test('unsubscribe codes', () => {
  const secret = 'a-secret'
  const token = createUnsubscribeToken({ edm: 'edm1', email: 'a@example.com', secret })

  assert.deepEqual(readUnsubscribeToken({ secret, token }), { edm: 'edm1', email: 'a@example.com' })
  assert.doesNotMatch(Buffer.from(token, 'base64url').toString('latin1'), /example/)
  assert.equal(readUnsubscribeToken({ secret: 'another', token }), null)
  assert.equal(readUnsubscribeToken({ secret, token: `${token.slice(0, -2)}AA` }), null)
  for (const wrong of [null, '', 'x', 'a b', 'A'.repeat(2000)]) {
    assert.equal(readUnsubscribeToken({ secret, token: wrong }), null)
  }
})

test('when to stop an EDM', () => {
  const stop = (
    counts: { bounced?: number; complained?: number; sent: number },
    accepted?: never,
  ) => Boolean(tooManyProblems({ accepted, counts: { bounced: 0, complained: 0, ...counts } }))

  assert.equal(stop({ bounced: 5, sent: 19 }), false)
  assert.equal(stop({ bounced: 1, sent: 20 }), false)
  assert.equal(stop({ bounced: 2, sent: 20 }), true)
  assert.equal(stop({ complained: 1, sent: 200 }), false)
  assert.equal(stop({ complained: 2, sent: 5 }), true)
  // The team continued after these
  assert.equal(
    stop({ bounced: 2, sent: 30 }, { bounced: 2, complained: 0, sent: 20 } as never),
    false,
  )
  assert.equal(
    stop({ bounced: 4, sent: 40 }, { bounced: 2, complained: 0, sent: 20 } as never),
    true,
  )
})

test('what an SMTP answer means for the address', () => {
  const of = ({ code, wasHandedOver = true }: { code?: number; wasHandedOver?: boolean }) =>
    outcomeOf(
      new EmailNotSentError({
        err: Object.assign(new Error('x'), { responseCode: code }),
        wasHandedOver,
      }),
    )

  assert.equal(of({ code: 554 }), 'failed')
  assert.equal(of({ code: 550, wasHandedOver: false }), 'failed')
  assert.equal(of({ code: 454 }), 'later')
  assert.equal(of({ code: 535, wasHandedOver: false }), 'later')
  assert.equal(of({ wasHandedOver: false }), 'later')
  assert.equal(of({}), 'unknown')
  assert.equal(outcomeOf(new TypeError('x')), 'later')
})

let folder = ''
before(() => {
  folder = mkdtempSync(path.join(tmpdir(), 'sns-test-'))
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-days',
      '1',
      '-subj',
      '/CN=sns.example',
      '-keyout',
      'key.pem',
      '-out',
      'cert.pem',
    ],
    { cwd: folder, stdio: 'ignore' },
  )
})
after(() => rmSync(folder, { force: true, recursive: true }))

test('SNS signatures', () => {
  const certificate = readFileSync(path.join(folder, 'cert.pem'), 'utf8')
  const key = readFileSync(path.join(folder, 'key.pem'), 'utf8')
  const message = {
    Message: '{"eventType":"Bounce"}',
    MessageId: '1',
    Signature: '',
    SignatureVersion: '2',
    SigningCertURL: 'https://sns.eu-west-1.amazonaws.com/x.pem',
    Timestamp: '2026-01-01T00:00:00.000Z',
    TopicArn: 'arn:aws:sns:eu-west-1:000000000000:ses',
    Type: 'Notification' as const,
  }
  message.Signature = createSign('RSA-SHA256').update(signedText(message)).sign(key, 'base64')

  assert.equal(isSignedBySns({ certificate, message }), true)
  assert.equal(isSignedBySns({ certificate, message: { ...message, Message: '{}' } }), false)
  assert.equal(
    isSignedBySns({ certificate, message: { ...message, SignatureVersion: '1' } }),
    false,
  )
  assert.equal(
    isSignedBySns({ certificate, message: { ...message, SignatureVersion: '3' } }),
    false,
  )
  assert.equal(isSignedBySns({ certificate: 'x', message }), false)

  assert.equal(isSnsUrl('https://sns.us-east-1.amazonaws.com/a.pem'), true)
  for (const url of [
    'http://sns.us-east-1.amazonaws.com/a.pem',
    'https://sns.us-east-1.amazonaws.com.evil.example/a.pem',
    'https://evil.example/sns.us-east-1.amazonaws.com',
    'https://sns.us-east-1.amazonaws.com:8443/a.pem',
    'https://sns.us-east-1.amazonaws.com@evil.example/',
    undefined,
  ]) {
    assert.equal(isSnsUrl(url), false)
  }
})

test('bounces and complaints in a report', () => {
  const bounce = (bounceType: string) => ({
    bounce: { bouncedRecipients: [{ emailAddress: 'Name <a@example.com>' }], bounceType },
  })

  assert.deepEqual(answersIn({ ...bounce('Permanent'), eventType: 'Bounce' }), {
    answer: 'bounced',
    emails: ['a@example.com'],
  })
  assert.deepEqual(
    answersIn({ ...bounce('Permanent'), notificationType: 'Bounce' })?.answer,
    'bounced',
  )
  assert.equal(answersIn({ ...bounce('Transient'), eventType: 'Bounce' }), null)
  assert.deepEqual(
    answersIn({
      complaint: { complainedRecipients: [{ emailAddress: 'a@example.com' }] },
      eventType: 'Complaint',
    }),
    { answer: 'complained', emails: ['a@example.com'] },
  )
  assert.equal(answersIn({ eventType: 'Delivery' }), null)
})
