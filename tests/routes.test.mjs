/**
 * Exercise the host half's routing and path resolution.
 *
 * The routes are a thin layer, but two things in them are worth a test rather
 * than an eyeball: the path jail, which decides what the reader is allowed to
 * hand back to the page, and the byte-range parser, which decides where a read
 * starts and ends.
 */
import assert from 'node:assert/strict'
import { mkdirSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { apply } from '../index.js'

// Point the shared shelf at a temp file so the tests never touch the user's
// real bookshelf. The path is resolved per call in index.js, so this works
// even though the module is imported above.
const testShelfDir = join(tmpdir(), `dsh-ebook-shelf-test-${process.pid}`)
mkdirSync(testShelfDir, { recursive: true })
process.env.DSH_EBOOK_SHELF_FILE = join(testShelfDir, 'shelf.json')

/* ------------------------------------------------------------- harness */

/** A fake web server that records the routes a plugin registers. */
function fakeServer() {
  const routes = new Map()
  return {
    routes,
    register({ kind, path, handler }) {
      routes.set(`${kind}:${path}`, { kind, path, handler })
      return () => routes.delete(`${kind}:${path}`)
    },
  }
}

/** A fake `res` that records what the handler wrote. */
function fakeResponse() {
  const record = { status: 0, headers: {}, body: '', chunks: [] }
  const response = {
    get status() { return record.status },
    get headers() { return record.headers },
    writeHead(status, headers) {
      record.status = status
      record.headers = headers ?? {}
      return response
    },
    end(chunk) {
      if (chunk !== undefined) record.chunks.push(Buffer.from(chunk))
      return response
    },
    // `createReadStream(...).pipe(res)` is how a body is sent, so the fake has
    // to be a writable: a real `ServerResponse` is one, and the route relies on
    // that rather than buffering the file itself.
    writable: true,
    write(chunk) {
      if (chunk !== undefined) record.chunks.push(Buffer.from(chunk))
      return true
    },
    on() { return response },
    once() { return response },
    emit() { return true },
    get body() { return Buffer.concat(record.chunks).toString('utf8') },
    /** Wait for a piped body to settle. */
    finished(headers) {
      void headers
      return new Promise((resolve) => setTimeout(resolve, 50))
    },
  }
  return response
}

function fakeRequest({ url, method = 'GET', headers = {}, body } = {}) {
  const req = {
    method,
    url,
    headers: { host: '127.0.0.1:11333', ...headers },
  }
  if (body !== undefined) {
    // The shelf POST handler reads the body as an async iterable.
    req[Symbol.asyncIterator] = async function* () {
      yield Buffer.from(body)
    }
  }
  return req
}

/** Build a context whose effects run immediately and whose services are stubs. */
function fakeContext({ sessions = new Map(), cwd } = {}) {
  const server = fakeServer()
  const effects = []
  return {
    webServer: server,
    sessions: { get: (id) => sessions.get(id) },
    get(name) {
      if (name === 'workingDirectory') return { get: () => cwd, defaultDirectory: cwd }
      return undefined
    },
    logger: { info() {}, warn() {}, error() {} },
    effect(run, label) {
      const dispose = run()
      effects.push({ label, dispose })
      return () => {}
    },
    disposeAll() {
      for (const entry of effects.reverse()) entry.dispose?.()
    },
  }
}

const call = async (handler, request) => {
  const response = fakeResponse()
  await handler(request, response)
  return response
}

/* --------------------------------------------------------------- tests */

const results = []
const check = async (name, run) => {
  try {
    await run()
    results.push(true)
    console.log(`  ok   ${name}`)
  } catch (error) {
    results.push(false)
    console.log(`  FAIL ${name}: ${error?.message ?? error}`)
  }
}

const workspace = dirname(fileURLToPath(import.meta.url))
const fixture = fileURLToPath(new URL('./test-book.txt', import.meta.url))

/** Let a piped body finish before the assertions read it. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 60))

console.log('\nROUTES')

await check('registers both exact routes with a known service', () => {
  const ctx = fakeContext()
  apply(ctx, {})
  assert.ok(ctx.webServer.routes.has('exact:/api/dsh-ebook-reader/file'), 'file route missing')
  assert.ok(ctx.webServer.routes.has('exact:/api/dsh-ebook-reader/list'), 'list route missing')
  ctx.disposeAll()
})

await check('refuses a request without a Host header', async () => {
  const ctx = fakeContext()
  apply(ctx, {})
  const handler = ctx.webServer.routes.get('exact:/api/dsh-ebook-reader/file').handler
  const res = await call(handler, { method: 'GET', url: '/api/dsh-ebook-reader/file?path=x', headers: {} })
  assert.equal(res.status, 403)
  ctx.disposeAll()
})

await check('refuses a cross-site request', async () => {
  const ctx = fakeContext()
  apply(ctx, {})
  const handler = ctx.webServer.routes.get('exact:/api/dsh-ebook-reader/file').handler
  const res = await call(handler, fakeRequest({
    url: '/api/dsh-ebook-reader/file?path=x',
    headers: { origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' },
  }))
  assert.equal(res.status, 403)
  ctx.disposeAll()
})

await check('refuses a non-loopback host', async () => {
  const ctx = fakeContext()
  apply(ctx, {})
  const handler = ctx.webServer.routes.get('exact:/api/dsh-ebook-reader/file').handler
  const res = await call(handler, { method: 'GET', url: '/api/dsh-ebook-reader/file?path=x', headers: { host: '10.0.0.5:11333' } })
  assert.equal(res.status, 403)
  ctx.disposeAll()
})

await check('refuses a method other than GET or HEAD', async () => {
  const ctx = fakeContext()
  apply(ctx, {})
  const handler = ctx.webServer.routes.get('exact:/api/dsh-ebook-reader/file').handler
  const res = await call(handler, fakeRequest({ url: '/api/dsh-ebook-reader/file?path=x', method: 'POST' }))
  assert.equal(res.status, 405)
  ctx.disposeAll()
})

await check('serves a workspace-relative file', async () => {
  const ctx = fakeContext({ cwd: workspace })
  apply(ctx, {})
  const handler = ctx.webServer.routes.get('exact:/api/dsh-ebook-reader/file').handler
  const res = await call(handler, fakeRequest({ url: '/api/dsh-ebook-reader/file?path=test-book.txt' }))
  await settle()
  assert.equal(res.status, 200, `status was ${res.status}: ${res.body}`)
  assert.ok(res.body.includes('第一章 起点'), 'the file body did not arrive')
  ctx.disposeAll()
})

await check('serves an absolute path', async () => {
  const ctx = fakeContext({ cwd: workspace })
  apply(ctx, {})
  const handler = ctx.webServer.routes.get('exact:/api/dsh-ebook-reader/file').handler
  const res = await call(handler, fakeRequest({
    url: `/api/dsh-ebook-reader/file?path=${encodeURIComponent(fixture)}`,
  }))
  await settle()
  assert.equal(res.status, 200, `status was ${res.status}: ${res.body}`)
  assert.ok(res.body.includes('第一章 起点'), 'the file body did not arrive')
  ctx.disposeAll()
})

await check('answers 404 for a missing file', async () => {
  const ctx = fakeContext({ cwd: workspace })
  apply(ctx, {})
  const handler = ctx.webServer.routes.get('exact:/api/dsh-ebook-reader/file').handler
  const res = await call(handler, fakeRequest({ url: '/api/dsh-ebook-reader/file?path=nope.epub' }))
  assert.equal(res.status, 404)
  ctx.disposeAll()
})

await check('answers 400 for a request with no path', async () => {
  const ctx = fakeContext({ cwd: workspace })
  apply(ctx, {})
  const handler = ctx.webServer.routes.get('exact:/api/dsh-ebook-reader/file').handler
  const res = await call(handler, fakeRequest({ url: '/api/dsh-ebook-reader/file' }))
  assert.equal(res.status, 400)
  ctx.disposeAll()
})

await check('refuses a NUL byte in the path', async () => {
  const ctx = fakeContext({ cwd: workspace })
  apply(ctx, {})
  const handler = ctx.webServer.routes.get('exact:/api/dsh-ebook-reader/file').handler
  const res = await call(handler, fakeRequest({ url: '/api/dsh-ebook-reader/file?path=a%00b' }))
  assert.equal(res.status, 400)
  ctx.disposeAll()
})

await check('honours allowedRoots', async () => {
  const ctx = fakeContext({ cwd: workspace })
  // The configured root is one directory deeper, so the fixture is outside it.
  apply(ctx, { allowedRoots: [`${workspace}/not-this-one`] })
  const handler = ctx.webServer.routes.get('exact:/api/dsh-ebook-reader/file').handler
  const res = await call(handler, fakeRequest({ url: '/api/dsh-ebook-reader/file?path=test-book.txt' }))
  assert.equal(res.status, 400, `status was ${res.status}`)
  assert.ok(res.body.includes('outside every allowed root'), res.body)
  ctx.disposeAll()
})

await check('refuses a symlink that escapes the allowed root', async () => {
  // A link inside an allowed directory pointing at a file outside it is the
  // case a string comparison would wave through; the jail resolves it first.
  const jail = join(workspace, 'jail')
  const link = join(jail, 'escape.txt')
  mkdirSync(jail, { recursive: true })
  try {
    rmSync(link, { force: true })
    symlinkSync(fixture, link)
  } catch {
    // A platform without symlink permission cannot run this check.
    console.log('       (skipped: this platform refused the symlink)')
    return
  }

  const ctx = fakeContext({ cwd: workspace })
  apply(ctx, { allowedRoots: [jail] })
  const handler = ctx.webServer.routes.get('exact:/api/dsh-ebook-reader/file').handler
  const res = await call(handler, fakeRequest({ url: '/api/dsh-ebook-reader/file?path=jail/escape.txt' }))
  assert.equal(res.status, 400, `the escape was served: ${res.status}`)
  assert.ok(res.body.includes('outside every allowed root'), res.body)
  ctx.disposeAll()
  rmSync(jail, { recursive: true, force: true })
})

await check('refuses a relative path when the session has no workspace', async () => {
  const ctx = fakeContext()
  // No cwd and no working directory: a relative path cannot be resolved.
  ctx.get = () => undefined
  apply(ctx, {})
  const handler = ctx.webServer.routes.get('exact:/api/dsh-ebook-reader/file').handler
  const res = await call(handler, fakeRequest({ url: '/api/dsh-ebook-reader/file?path=test-book.txt' }))
  assert.equal(res.status, 400)
  assert.ok(res.body.includes('no workspace'), res.body)
  ctx.disposeAll()
})

await check('answers a byte range', async () => {
  const ctx = fakeContext({ cwd: workspace })
  apply(ctx, {})
  const handler = ctx.webServer.routes.get('exact:/api/dsh-ebook-reader/file').handler
  // A Range read streams from disk, which this fake response does not consume;
  // the status and headers are what the range parser decides.
  const res = await call(handler, fakeRequest({
    url: '/api/dsh-ebook-reader/file?path=test-book.txt',
    headers: { range: 'bytes=0-9' },
  }))
  assert.equal(res.status, 206, `status was ${res.status}`)
  assert.equal(res.headers['content-range']?.startsWith('bytes 0-9/'), true, res.headers['content-range'])
  ctx.disposeAll()
})

await check('rejects an unsatisfiable range', async () => {
  const ctx = fakeContext({ cwd: workspace })
  apply(ctx, {})
  const handler = ctx.webServer.routes.get('exact:/api/dsh-ebook-reader/file').handler
  const res = await call(handler, fakeRequest({
    url: '/api/dsh-ebook-reader/file?path=test-book.txt',
    headers: { range: 'bytes=999999-' },
  }))
  assert.equal(res.status, 416)
  ctx.disposeAll()
})

await check('reports a file over the size cap instead of truncating it', async () => {
  const ctx = fakeContext({ cwd: workspace })
  apply(ctx, { maxFileBytes: 10 })
  const handler = ctx.webServer.routes.get('exact:/api/dsh-ebook-reader/file').handler
  const res = await call(handler, fakeRequest({ url: '/api/dsh-ebook-reader/file?path=test-book.txt' }))
  assert.equal(res.status, 413)
  assert.ok(res.body.includes('too-large'), res.body)
  ctx.disposeAll()
})

await check('answers HEAD without a body', async () => {
  const ctx = fakeContext({ cwd: workspace })
  apply(ctx, {})
  const handler = ctx.webServer.routes.get('exact:/api/dsh-ebook-reader/file').handler
  const res = await call(handler, fakeRequest({ url: '/api/dsh-ebook-reader/file?path=test-book.txt', method: 'HEAD' }))
  assert.equal(res.status, 200)
  assert.equal(res.body, '', 'HEAD returned a body')
  ctx.disposeAll()
})

console.log('\nLIBRARY SCAN')

await check('lists the ebooks beside the fixture', async () => {
  const ctx = fakeContext({ cwd: workspace })
  apply(ctx, {})
  const handler = ctx.webServer.routes.get('exact:/api/dsh-ebook-reader/list').handler
  const res = await call(handler, fakeRequest({ url: '/api/dsh-ebook-reader/list' }))
  assert.equal(res.status, 200, res.body)
  const payload = JSON.parse(res.body)
  assert.equal(payload.ok, true)
  const names = payload.entries.map((entry) => entry.name)
  assert.ok(names.includes('test-book.epub'), `epub missing from ${names.join(', ')}`)
  assert.ok(names.includes('test-book.mobi'), `mobi missing from ${names.join(', ')}`)
  assert.ok(names.includes('test-book.txt'), `txt missing from ${names.join(', ')}`)
  ctx.disposeAll()
})

await check('does not list a non-book file', async () => {
  const ctx = fakeContext({ cwd: workspace })
  apply(ctx, {})
  const handler = ctx.webServer.routes.get('exact:/api/dsh-ebook-reader/list').handler
  const res = await call(handler, fakeRequest({ url: '/api/dsh-ebook-reader/list' }))
  const names = JSON.parse(res.body).entries.map((entry) => entry.name)
  assert.ok(!names.includes('parsers.test.mjs'), 'a test file was listed as a book')
  ctx.disposeAll()
})

console.log('\nSHARED SHELF')

await check('registers the shelf route', () => {
  const ctx = fakeContext()
  apply(ctx, {})
  assert.ok(ctx.webServer.routes.has('exact:/api/dsh-ebook-reader/shelf'), 'shelf route missing')
  ctx.disposeAll()
})

await check('adds a book and reads it back', async () => {
  const ctx = fakeContext()
  apply(ctx, {})
  const handler = ctx.webServer.routes.get('exact:/api/dsh-ebook-reader/shelf').handler
  const add = await call(handler, fakeRequest({
    url: '/api/dsh-ebook-reader/shelf',
    method: 'POST',
    body: JSON.stringify({ ops: [{ type: 'add', path: 'D:/books/三体.epub' }] }),
  }))
  assert.equal(add.status, 200, add.body)
  const added = JSON.parse(add.body)
  assert.ok(added.books['D:/books/三体.epub'], 'the book was not added')
  const get = await call(handler, fakeRequest({ url: '/api/dsh-ebook-reader/shelf' }))
  const read = JSON.parse(get.body)
  assert.ok(read.books['D:/books/三体.epub'], 'the book did not persist')
  ctx.disposeAll()
})

await check('records progress and resumes across a fresh context', async () => {
  const ctx = fakeContext()
  apply(ctx, {})
  const handler = ctx.webServer.routes.get('exact:/api/dsh-ebook-reader/shelf').handler
  await call(handler, fakeRequest({
    url: '/api/dsh-ebook-reader/shelf',
    method: 'POST',
    body: JSON.stringify({ ops: [{ type: 'progress', path: '/srv/books/a.epub', chapter: 3, fraction: 0.42 }] }),
  }))
  // A fresh context stands in for a new conversation / new session.
  const ctx2 = fakeContext()
  apply(ctx2, {})
  const handler2 = ctx2.webServer.routes.get('exact:/api/dsh-ebook-reader/shelf').handler
  const get = await call(handler2, fakeRequest({ url: '/api/dsh-ebook-reader/shelf' }))
  const saved = JSON.parse(get.body).progress['/srv/books/a.epub']
  assert.equal(saved.chapter, 3)
  assert.equal(saved.fraction, 0.42)
  ctx.disposeAll()
  ctx2.disposeAll()
})

await check('removes a book and its progress', async () => {
  const ctx = fakeContext()
  apply(ctx, {})
  const handler = ctx.webServer.routes.get('exact:/api/dsh-ebook-reader/shelf').handler
  await call(handler, fakeRequest({
    url: '/api/dsh-ebook-reader/shelf',
    method: 'POST',
    body: JSON.stringify({ ops: [
      { type: 'add', path: 'remove-me.epub' },
      { type: 'progress', path: 'remove-me.epub', chapter: 1, fraction: 0.5 },
      { type: 'remove', path: 'remove-me.epub' },
    ] }),
  }))
  const get = await call(handler, fakeRequest({ url: '/api/dsh-ebook-reader/shelf' }))
  const shelf = JSON.parse(get.body)
  assert.ok(!shelf.books['remove-me.epub'], 'book still on shelf')
  assert.ok(!shelf.progress['remove-me.epub'], 'progress still on shelf')
  ctx.disposeAll()
})

await check('rejects an untrusted shelf request', async () => {
  const ctx = fakeContext()
  apply(ctx, {})
  const handler = ctx.webServer.routes.get('exact:/api/dsh-ebook-reader/shelf').handler
  const res = await call(handler, { method: 'GET', url: '/api/dsh-ebook-reader/shelf', headers: { host: '10.0.0.5:11333' } })
  assert.equal(res.status, 403)
  ctx.disposeAll()
})

await check('registers the native pick route with a trust fence', async () => {
  const ctx = fakeContext()
  apply(ctx, {})
  assert.ok(ctx.webServer.routes.has('exact:/api/dsh-ebook-reader/pick'), 'pick route missing')
  const handler = ctx.webServer.routes.get('exact:/api/dsh-ebook-reader/pick').handler
  const untrusted = await call(handler, { method: 'GET', url: '/api/dsh-ebook-reader/pick', headers: { host: '10.0.0.5:11333' } })
  assert.equal(untrusted.status, 403)
  const wrongMethod = await call(handler, fakeRequest({ url: '/api/dsh-ebook-reader/pick', method: 'POST' }))
  assert.equal(wrongMethod.status, 405)
  ctx.disposeAll()
})

// Clean up the temp shelf.
rmSync(testShelfDir, { recursive: true, force: true })

const failed = results.filter((ok) => !ok).length
console.log(`\n${results.length - failed}/${results.length} checks passed`)
if (failed > 0) process.exitCode = 1
