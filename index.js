/**
 * Host half of the ebook reader.
 *
 * The reader itself is entirely a browser concern: EPUB is a ZIP, MOBI is a
 * PalmDOC container, and TXT needs only a decoder. None of that needs Node, and
 * doing it in the page keeps the book off the network entirely.
 *
 * What the page *cannot* do is open a file the user owns. So this half owns
 * exactly two routes and nothing else:
 *
 *   GET /api/dsh-ebook-reader/list?sessionId=&dir=
 *       Bounded directory scan for readable ebook files.
 *   GET /api/dsh-ebook-reader/file?sessionId=&path=
 *       The file's bytes, with `Range` support so a huge book can be probed.
 *
 * Both routes live under `/api`, which the connection layer already guards, but
 * they are registered as exact paths, so they do not inherit that layer's
 * session-cookie check. They hand out file contents, so every request is fenced
 * here on the same loopback/authority rules before anything is read.
 *
 * @module dsh-ebook-reader
 */
import { createReadStream } from 'node:fs'
import { realpath, stat } from 'node:fs/promises'
import { extname, isAbsolute, join, normalize, resolve, sep } from 'node:path'
import { normalizeConfig } from './lib/config.js'
import { isTrustedCaller } from './lib/trust.js'

export const name = 'dsh-ebook-reader'

/**
 * The services this half needs.
 *
 * `webServer` is the route carrier and `sessions` resolves a session id to the
 * workspace it is rooted at. Declaring them keeps activation from running
 * before either exists, which would silently register no route at all.
 */
export const inject = ['webServer', 'sessions']

/** Exact paths served to the browser half. */
export const FILE_ROUTE = '/api/dsh-ebook-reader/file'
export const LIST_ROUTE = '/api/dsh-ebook-reader/list'

/** Suffixes the reader can open. Kept in step with the client's own table. */
const EBOOK_EXTENSIONS = new Set([
  '.epub', '.mobi', '.azw', '.azw3', '.prc', '.pdb',
  '.fb2', '.txt', '.md', '.text',
  '.pdf',
])

/** Directory depth the library scan descends to. */
const MAX_SCAN_DEPTH = 3

/** Entries kept per scan, so one enormous tree cannot stall the request. */
const MAX_SCAN_ENTRIES = 400

/** Directories never worth descending into when looking for a book. */
const SKIP_DIRECTORIES = new Set([
  'node_modules', '.git', '.svn', '.hg', 'dist', 'build', 'out',
  'target', 'bin', 'obj', '.next', '.nuxt', '.cache', '.venv', 'venv',
  '__pycache__', 'vendor', '.idea', '.vscode',
])

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  })
  res.end(body)
}

/**
 * The workspace a session's relative paths resolve against.
 *
 * The committed working directory wins over the immutable header, because a
 * session may have `cd`-ed since it was created. A session the host cannot see
 * at all is answered with the default directory the workspace service reports.
 * @param ctx - the plugin context.
 * @param sessionId - the session named by the request.
 * @returns the absolute directory, or `undefined` when nothing can name one.
 */
function workspaceOf(ctx, sessionId) {
  const session = ctx.sessions.get(sessionId)
  if (session !== undefined) {
    const committed = ctx.get('workingDirectory')?.get(session)
    if (typeof committed === 'string' && committed.length > 0) return committed
    const cwd = session.header?.cwd
    if (typeof cwd === 'string' && cwd.length > 0) return cwd
  }
  const fallback = ctx.get('workingDirectory')?.defaultDirectory
  if (typeof fallback === 'string' && fallback.length > 0) return fallback
  return undefined
}

function isInside(root, target) {
  if (target === root) return true
  const prefix = root.endsWith(sep) ? root : `${root}${sep}`
  return target.startsWith(prefix)
}

/**
 * Turn a request's path into an absolute path that may be read.
 *
 * A relative path resolves against the session's workspace; an absolute one is
 * taken as given. When `allowedRoots` is configured, the result must sit inside
 * one of them — that is the whole point of the setting.
 *
 * The check runs against the SYMLINK-RESOLVED path as well, because comparing
 * the string alone would accept `<root>/link/book.epub` where `link` points
 * anywhere on the disk.
 * @param settings - the resolved row config.
 * @param workspace - the session's workspace, or `undefined`.
 * @param requested - the path from the query string.
 * @returns the absolute path to read.
 * @throws when the path is empty, escapes a configured root, or the workspace cannot be named.
 */
async function resolveTarget(settings, workspace, requested) {
  const raw = String(requested ?? '')
  if (raw.trim() === '') throw new Error('path is required')
  if (raw.includes('\0')) throw new Error('path contains a NUL byte')

  let absolute
  if (isAbsolute(raw)) {
    absolute = normalize(raw)
  } else {
    if (workspace === undefined) throw new Error('this session has no workspace directory')
    absolute = normalize(join(workspace, raw))
  }

  if (settings.allowedRoots.length === 0) return absolute

  // Only the RESOLVED path is judged. Accepting the literal path as well would
  // pass `<root>/link/book` whenever `link` points outside the root, which is
  // exactly the escape this check exists to stop. When the target does not
  // exist, `realpathOrSelf` returns the literal path and nothing is readable
  // from it anyway.
  const real = await realpathOrSelf(absolute)
  const permitted = settings.allowedRoots.some((root) => isInside(resolve(root), real))
  if (!permitted) throw new Error('path is outside every allowed root')
  return absolute
}

/** The fully resolved path, or the original when it does not exist yet. */
async function realpathOrSelf(path) {
  try {
    return await realpath(path)
  } catch {
    return path
  }
}

/**
 * Answer one byte read, honouring a single `Range` header.
 *
 * Ranges matter here because the page sniffs a container's first bytes before
 * committing to a parser, and because a very large book should not have to
 * arrive whole before it can be started.
 */
async function serveFile(req, res, absolute, settings) {
  let info
  try {
    info = await stat(absolute)
  } catch {
    sendJson(res, 404, { ok: false, error: 'not-found' })
    return
  }
  if (!info.isFile()) {
    sendJson(res, 400, { ok: false, error: 'not-a-file' })
    return
  }
  if (info.size > settings.maxFileBytes) {
    sendJson(res, 413, {
      ok: false,
      error: 'too-large',
      bytes: info.size,
      limit: settings.maxFileBytes,
    })
    return
  }

  const type = contentTypeOf(absolute)
  const headers = {
    'content-type': type,
    'accept-ranges': 'bytes',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  }

  const range = parseRange(req.headers?.range, info.size)
  if (req.method === 'HEAD') {
    res.writeHead(200, { ...headers, 'content-length': info.size })
    res.end()
    return
  }
  if (range === null) {
    res.writeHead(416, { ...headers, 'content-range': `bytes */${info.size}` })
    res.end()
    return
  }
  if (range === undefined) {
    res.writeHead(200, { ...headers, 'content-length': info.size })
    createReadStream(absolute).pipe(res)
    return
  }

  const { start, end } = range
  res.writeHead(206, {
    ...headers,
    'content-length': end - start + 1,
    'content-range': `bytes ${start}-${end}/${info.size}`,
  })
  createReadStream(absolute, { start, end }).pipe(res)
}

/** Media type for a suffix. Everything the reader opens is binary except text. */
function contentTypeOf(absolute) {
  const suffix = extname(absolute).toLowerCase()
  if (suffix === '.pdf') return 'application/pdf'
  if (suffix === '.epub' || suffix === '.zip') return 'application/epub+zip'
  if (suffix === '.txt' || suffix === '.md' || suffix === '.text') return 'text/plain; charset=utf-8'
  return 'application/octet-stream'
}

/**
 * Parse one `Range: bytes=a-b` header.
 * @param header - the raw header value.
 * @param size - the file's size.
 * @returns `undefined` for no range (the whole file), `null` for a range that
 *   cannot be satisfied, or the inclusive window.
 */
function parseRange(header, size) {
  if (typeof header !== 'string' || header.length === 0) return undefined
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (match === null) return undefined
  const [, rawStart, rawEnd] = match
  if (rawStart === '' && rawEnd === '') return null
  if (rawStart === '') {
    const length = Number(rawEnd)
    if (!Number.isFinite(length) || length <= 0) return null
    return { start: Math.max(0, size - length), end: size - 1 }
  }
  const start = Number(rawStart)
  const end = rawEnd === '' ? size - 1 : Math.min(Number(rawEnd), size - 1)
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) return null
  return { start, end }
}

/** Whether a directory entry looks like a book the reader can open. */
function isEbook(name) {
  return EBOOK_EXTENSIONS.has(extname(name).toLowerCase())
}

/**
 * Collect readable books under one directory.
 *
 * The scan is depth- and count-bounded rather than exhaustive: a library is for
 * finding a book quickly, and a workspace root can hold tens of thousands of
 * files. Hidden directories and build output are skipped for the same reason.
 */
async function scanDirectory(root, depth = 0, collected = []) {
  if (depth > MAX_SCAN_DEPTH || collected.length >= MAX_SCAN_ENTRIES) return collected
  let entries
  try {
    const { readdir } = await import('node:fs/promises')
    entries = await readdir(root, { withFileTypes: true })
  } catch {
    return collected
  }
  entries.sort((left, right) => left.name.localeCompare(right.name))
  for (const entry of entries) {
    if (collected.length >= MAX_SCAN_ENTRIES) break
    if (entry.name.startsWith('.')) continue
    const full = join(root, entry.name)
    if (entry.isDirectory()) {
      if (SKIP_DIRECTORIES.has(entry.name.toLowerCase())) continue
      await scanDirectory(full, depth + 1, collected)
      continue
    }
    if (!entry.isFile() || !isEbook(entry.name)) continue
    collected.push({ path: full, name: entry.name })
  }
  return collected
}

/**
 * Mount the host half.
 * @param ctx - the plugin's Cordis context.
 * @param config - the bundle row's config.
 */
export function apply(ctx, config) {
  const settings = normalizeConfig(config)
  const logger = ctx?.logger ?? null

  const fence = (req) => isTrustedCaller(req, settings.allowHosts)

  ctx.effect(() => {
    const webServer = ctx.webServer
    if (webServer === null || webServer === undefined || typeof webServer.register !== 'function') {
      logger?.error?.('[dsh-ebook-reader] webServer.register unavailable; no routes were registered')
      return () => {}
    }

    const disposeFile = webServer.register({
      kind: 'exact',
      path: FILE_ROUTE,
      handler: async (req, res) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          res.writeHead(405, { allow: 'GET, HEAD' })
          res.end()
          return
        }
        if (!fence(req)) {
          sendJson(res, 403, { ok: false, error: 'untrusted request' })
          return
        }
        try {
          const url = new URL(req.url ?? '/', 'http://dsh.internal')
          const sessionId = url.searchParams.get('sessionId') ?? ''
          const workspace = workspaceOf(ctx, sessionId)
          const absolute = await resolveTarget(settings, workspace, url.searchParams.get('path'))
          await serveFile(req, res, absolute, settings)
        } catch (error) {
          logger?.warn?.(`[dsh-ebook-reader] file read failed: ${error?.message ?? error}`)
          sendJson(res, 400, { ok: false, error: error?.message ?? String(error) })
        }
      },
    })

    const disposeList = webServer.register({
      kind: 'exact',
      path: LIST_ROUTE,
      handler: async (req, res) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          res.writeHead(405, { allow: 'GET, HEAD' })
          res.end()
          return
        }
        if (!fence(req)) {
          sendJson(res, 403, { ok: false, error: 'untrusted request' })
          return
        }
        try {
          const url = new URL(req.url ?? '/', 'http://dsh.internal')
          const sessionId = url.searchParams.get('sessionId') ?? ''
          const workspace = workspaceOf(ctx, sessionId)
          const requested = url.searchParams.get('dir') ?? ''
          const root =
            requested.trim() === ''
              ? workspace
              : await resolveTarget(settings, workspace, requested)
          if (root === undefined) {
            sendJson(res, 200, { ok: true, root: null, entries: [], truncated: false })
            return
          }
          const entries = await scanDirectory(root)
          sendJson(res, 200, {
            ok: true,
            root,
            entries,
            truncated: entries.length >= MAX_SCAN_ENTRIES,
          })
        } catch (error) {
          logger?.warn?.(`[dsh-ebook-reader] scan failed: ${error?.message ?? error}`)
          sendJson(res, 400, { ok: false, error: error?.message ?? String(error) })
        }
      },
    })

    return () => {
      disposeList()
      disposeFile()
    }
  }, 'dsh-ebook-reader: file routes')

  logger?.info?.(`[dsh-ebook-reader] ready (maxFileBytes ${settings.maxFileBytes})`)
}
