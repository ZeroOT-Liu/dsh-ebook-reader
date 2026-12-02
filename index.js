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
import { mkdir, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { homedir } from 'node:os'
import { basename, extname, isAbsolute, join, normalize, resolve, sep } from 'node:path'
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
export const SHELF_ROUTE = '/api/dsh-ebook-reader/shelf'
export const PROGRESS_ROUTE = '/api/dsh-ebook-reader/progress'
export const PICK_ROUTE = '/api/dsh-ebook-reader/pick'

/** Where the shared shelf lives: one file, shared by every session/workspace. */
function shelfFile() {
  return process.env.DSH_EBOOK_SHELF_FILE
    ? resolve(process.env.DSH_EBOOK_SHELF_FILE)
    : join(homedir(), '.dsh', 'ebook-reader-shelf.json')
}
/** Cap on remembered books, so the shelf file cannot grow without bound. */
const SHELF_LIMIT = 500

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

/* --------------------------------------------------------- shared shelf */

/** An empty shelf document. */
function emptyShelf() {
  return { books: {}, progress: {} }
}

/**
 * Load the shared shelf from disk, tolerating a missing or damaged file.
 * A damaged file is renamed aside rather than overwritten in place, so a user
 * can recover it manually if needed.
 */
async function loadShelf() {
  const file = shelfFile()
  try {
    const raw = await readFile(file, 'utf8')
    const parsed = JSON.parse(raw)
    if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return {
        books: parsed.books !== null && typeof parsed.books === 'object' && !Array.isArray(parsed.books) ? parsed.books : {},
        progress: parsed.progress !== null && typeof parsed.progress === 'object' && !Array.isArray(parsed.progress) ? parsed.progress : {},
      }
    }
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      try { await rename(file, `${file}.broken-${Date.now()}`) } catch { /* best effort */ }
    }
  }
  return emptyShelf()
}

/** Persist the shelf atomically, so a crash cannot leave a half-written file. */
async function saveShelf(shelf) {
  const file = shelfFile()
  await mkdir(dirnameOf(file), { recursive: true })
  const temp = `${file}.tmp-${process.pid}`
  await writeFile(temp, JSON.stringify(shelf, null, 2), 'utf8')
  await rename(temp, file)
}

/** Directory holding the shelf file. */
function dirnameOf(file) {
  const slash = Math.max(file.lastIndexOf('/'), file.lastIndexOf('\\'))
  return slash === -1 ? '.' : file.slice(0, slash)
}

/** Normalise a shelf key from a request, rejecting empty values. */
function shelfKey(value) {
  const key = String(value ?? '')
  return key.trim() === '' ? undefined : key
}

/**
 * Open the native Windows file dialog and return the chosen book paths.
 *
 * The chooser runs in a short-lived PowerShell child process (STA is required
 * by Windows Forms). An Alt key is synthesised first so the dialog comes to
 * the foreground even though the host spawned it in the background — the same
 * trick DSH's own native directory picker uses on Windows. Cancelling returns
 * an empty array.
 * @returns the absolute paths the operator selected.
 */
const execFileAsync = promisify(execFile)

async function pickBooksNative() {
  // Keep the script ASCII-only: Windows PowerShell 5.1 reads a BOM-less UTF-8
  // .ps1 as ANSI, so any non-ASCII character (filter/title text) is mangled and
  // breaks string quoting. Use English labels here; the UI stays localized.
  const filter = 'Ebooks (*.epub;*.mobi;*.azw;*.azw3;*.prc;*.pdb;*.fb2;*.txt;*.md;*.text;*.pdf)|'
    + '*.epub;*.mobi;*.azw;*.azw3;*.prc;*.pdb;*.fb2;*.txt;*.md;*.text;*.pdf|All files (*.*)|*.*'
  // Write the chooser to a temp .ps1 so PowerShell quoting stays simple.
  const scriptFile = join(homedir(), '.dsh', `ebook-picker-${process.pid}.ps1`)
  const script = [
    'Add-Type -AssemblyName System.Windows.Forms',
    '$d = New-Object System.Windows.Forms.OpenFileDialog',
    `$d.Filter = '${filter}'`,
    '$d.Multiselect = $true',
    "$d.Title = 'Add ebooks'",
    'if ($d.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { $d.FileNames | ForEach-Object { Write-Output $_ } }',
  ].join('\r\n')
  await mkdir(join(homedir(), '.dsh'), { recursive: true })
  // A UTF-8 BOM is harmless for ASCII content and protects any future labels.
  await writeFile(scriptFile, `\uFEFF${script}`, 'utf8')

  const { stdout } = await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-STA', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptFile],
    { windowsHide: true, maxBuffer: 1024 * 1024 },
  ).finally(async () => {
    // Best effort cleanup; a locked file simply stays until the next pick.
    try {
      await rm(scriptFile, { force: true })
    } catch {
      // Ignore: a leftover temp script does not affect reading.
    }
  })
  return String(stdout).split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== '')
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

    /**
     * Shared shelf: the same book list and reading positions in every session.
     * GET returns the whole shelf; POST applies a small batch of operations
     * (`add`, `remove`, `progress`) so a page can sync in one round trip.
     */
    const disposeShelf = webServer.register({
      kind: 'exact',
      path: SHELF_ROUTE,
      handler: async (req, res) => {
        if (req.method !== 'GET' && req.method !== 'POST') {
          res.writeHead(405, { allow: 'GET, POST' })
          res.end()
          return
        }
        if (!fence(req)) {
          sendJson(res, 403, { ok: false, error: 'untrusted request' })
          return
        }
        try {
          if (req.method === 'GET') {
            const shelf = await loadShelf()
            sendJson(res, 200, { ok: true, ...shelf })
            return
          }
          // POST: read the JSON body with a bounded size.
          const chunks = []
          let size = 0
          for await (const chunk of req) {
            size += chunk.length
            if (size > 1024 * 1024) {
              sendJson(res, 413, { ok: false, error: 'body-too-large' })
              return
            }
            chunks.push(chunk)
          }
          let payload
          try {
            payload = JSON.parse(Buffer.concat(chunks).toString('utf8'))
          } catch {
            sendJson(res, 400, { ok: false, error: 'invalid-json' })
            return
          }
          const ops = Array.isArray(payload?.ops) ? payload.ops : []
          const shelf = await loadShelf()
          for (const op of ops) {
            if (op?.type === 'add') {
              const path = shelfKey(op.path)
              if (path === undefined) continue
              shelf.books[path] = {
                path,
                name: basename(path.replace(/\\/g, '/')) || path,
                addedAt: Number(op.addedAt) || Date.now(),
              }
            } else if (op?.type === 'remove') {
              const path = shelfKey(op.path)
              if (path === undefined) continue
              delete shelf.books[path]
              delete shelf.progress[path]
            } else if (op?.type === 'progress') {
              const path = shelfKey(op.path)
              if (path === undefined) continue
              const chapter = Number(op.chapter)
              const fraction = Number(op.fraction)
              if (!Number.isInteger(chapter) || chapter < 0 || !Number.isFinite(fraction)) continue
              shelf.progress[path] = {
                chapter,
                fraction: Math.min(1, Math.max(0, fraction)),
                updatedAt: Number(op.updatedAt) || Date.now(),
              }
              // Reading a book also puts it on the shelf, even if it was
              // opened from a chat link or a path the user never added.
              if (shelf.books[path] === undefined) {
                shelf.books[path] = {
                  path,
                  name: basename(path.replace(/\\/g, '/')) || path,
                  addedAt: Date.now(),
                }
              }
            }
          }
          // Bound the shelf by evicting the least recently added books.
          const keys = Object.keys(shelf.books)
          if (keys.length > SHELF_LIMIT) {
            keys
              .sort((a, b) => (shelf.books[a].addedAt ?? 0) - (shelf.books[b].addedAt ?? 0))
              .slice(0, keys.length - SHELF_LIMIT)
              .forEach((key) => {
                delete shelf.books[key]
                delete shelf.progress[key]
              })
          }
          await saveShelf(shelf)
          sendJson(res, 200, { ok: true, ...shelf })
        } catch (error) {
          logger?.warn?.(`[dsh-ebook-reader] shelf failed: ${error?.message ?? error}`)
          sendJson(res, 400, { ok: false, error: error?.message ?? String(error) })
        }
      },
    })

    /** Open a native file chooser on the host and return the chosen paths. */
    const disposePick = webServer.register({
      kind: 'exact',
      path: PICK_ROUTE,
      handler: async (req, res) => {
        if (req.method !== 'GET') {
          res.writeHead(405, { allow: 'GET' })
          res.end()
          return
        }
        if (!fence(req)) {
          sendJson(res, 403, { ok: false, error: 'untrusted request' })
          return
        }
        try {
          if (process.platform !== 'win32') {
            sendJson(res, 501, { ok: false, error: 'native-pick is only available on Windows' })
            return
          }
          const paths = await pickBooksNative()
          sendJson(res, 200, { ok: true, paths })
        } catch (error) {
          logger?.warn?.(`[dsh-ebook-reader] native pick failed: ${error?.message ?? error}`)
          sendJson(res, 400, { ok: false, error: error?.message ?? String(error) })
        }
      },
    })

    return () => {
      disposePick()
      disposeShelf()
      disposeList()
      disposeFile()
    }
  }, 'dsh-ebook-reader: file routes')

  logger?.info?.(`[dsh-ebook-reader] ready (maxFileBytes ${settings.maxFileBytes})`)
}
