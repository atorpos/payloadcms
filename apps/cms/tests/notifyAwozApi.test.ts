import type { PayloadRequest } from 'payload'

import assert from 'node:assert/strict'
import http from 'node:http'
import { registerHooks } from 'node:module'
import { after, before, beforeEach, test } from 'node:test'

// The hook imports other files of the CMS without their extension, as Next.js resolves them
registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(/^\.\.?\/(?:.*\/)?[^./]+$/.test(specifier) ? `${specifier}.ts` : specifier, context),
})
const { notifyAwozApi, notifyAwozApiOfOrganization } = await import('../src/hooks/notifyAwozApi.ts')

/** A loopback awoz-api: what it was told, answered at once unless `hold` is set */
const api = {
  calls: [] as string[],
  hold: undefined as Promise<void> | undefined,
  keys: new Set<string | undefined>(),
  status: 204,
}
const server = http.createServer((req, res) => {
  api.calls.push(`${req.method} ${req.url}`)
  api.keys.add(req.headers['x-api-key'] as string | undefined)
  void Promise.resolve(api.hold).then(() => res.writeHead(api.status).end())
})
const PATH = 'POST /api/v1/companies/cache/invalidate?changed='
let warnings: unknown[] = []

const request = (overrides: Partial<PayloadRequest> = {}) =>
  ({
    context: {},
    payload: { logger: { warn: (warning: unknown) => warnings.push(warning) } },
    ...overrides,
  }) as unknown as PayloadRequest

const until = async (done: () => boolean) => {
  const deadline = Date.now() + 5_000
  while (!done() && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  assert.ok(done(), 'timed out')
}
/** Long enough for a call that shouldn't be made */
const aMoment = () => new Promise((resolve) => setTimeout(resolve, 150))

before(() => new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve)))
after(() => server.close())
beforeEach(() => {
  const { port } = server.address() as { port: number }
  process.env.AWOZ_API_URL = `http://127.0.0.1:${port}/`
  process.env.APP_API_KEY = 'test-key'
  Object.assign(api, { calls: [], hold: undefined, status: 204 })
  api.keys.clear()
  warnings = []
})

test('should name what changed, with the key', async () => {
  assert.equal(notifyAwozApi('products', 'organizations')({ req: request() }), undefined)
  await until(() => api.calls.length === 1)
  assert.deepEqual(api.calls, [`${PATH}products,organizations`])
  assert.deepEqual([...api.keys], ['test-key'])
})

test('should make one more call for all that changes during one', async () => {
  let release = () => {}
  api.hold = new Promise((resolve) => (release = resolve))
  notifyAwozApi('events')({ req: request() })
  await until(() => api.calls.length === 1)
  for (let i = 0; i < 500; i++) {
    notifyAwozApi('companies', 'organizations')({ req: request() })
  }
  notifyAwozApi('events')({ req: request() })
  await aMoment()
  assert.equal(api.calls.length, 1)
  release()
  await until(() => api.calls.length === 2)
  await aMoment()
  assert.deepEqual(api.calls, [`${PATH}events`, `${PATH}companies,organizations,events`])
})

test('should wait until the change is saved', async () => {
  const req = request({ transactionID: 'open' })
  notifyAwozApi('news')({ req })
  await aMoment()
  assert.deepEqual(api.calls, [])
  delete req.transactionID
  await until(() => api.calls.length === 1)
})

test('should leave out what awoz-api or an import saves, and do nothing while it isn’t set up', async () => {
  notifyAwozApi('market')({ req: request({ context: { fromAwozApi: true } }) })
  notifyAwozApi('market')({ req: request({ context: { disableRevalidate: true } }) })
  process.env.AWOZ_API_URL = ''
  notifyAwozApi('market')({ req: request() })
  await aMoment()
  assert.deepEqual(api.calls, [])
})

test('should only warn when awoz-api refuses or is away, and tell it the next time', async () => {
  api.status = 503
  notifyAwozApi('news')({ req: request() })
  await until(() => warnings.length === 1)
  const url = process.env.AWOZ_API_URL
  process.env.AWOZ_API_URL = 'http://127.0.0.1:1'
  notifyAwozApi('news')({ req: request() })
  await until(() => warnings.length === 2)
  process.env.AWOZ_API_URL = url
  api.status = 204
  notifyAwozApi('news')({ req: request() })
  await until(() => api.calls.length === 2)
  assert.equal(warnings.length, 2)
})

test('should tell of an organization only when what the app shows of it changed', async () => {
  const organization = { id: 'o1', company: 'c1', publishesDirectly: false, verification: 'requested' }
  const save = (doc: object, operation = 'update') =>
    notifyAwozApiOfOrganization({
      doc: { ...organization, ...doc },
      operation,
      previousDoc: organization,
      req: request(),
    } as never)

  // Someone joined; the company comes as an object or its ID
  save({ company: { id: 'c1', name: 'Wing Fat' }, memberCount: 2 })
  await aMoment()
  assert.deepEqual(api.calls, [])

  const changes: [object, string?][] = [
    [{ verification: 'verified' }],
    [{ publishesDirectly: true }],
    [{ company: 'c2' }],
    [{ company: null }],
    [{}, 'create'],
  ]
  for (const [index, [doc, operation]] of changes.entries()) {
    save(doc, operation)
    await until(() => api.calls.length === index + 1)
  }
  assert.deepEqual(new Set(api.calls), new Set([`${PATH}organizations,companies,products`]))
})
