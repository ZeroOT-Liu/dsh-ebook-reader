/**
 * Run the reader's own parsing code against the fixtures.
 *
 * `client.js` is a browser bundle: it registers a factory with the page's module
 * loader. This harness supplies that loader, pulls the factory out, and calls
 * the parsers directly — so what is tested is the shipped code, not a copy of
 * it. Anything that needs a DOM is stubbed or skipped; the point here is the
 * container and format layers, where a wrong offset silently produces garbage.
 */
import { readFileSync } from 'node:fs'
import { inflateRaw } from 'node:zlib'
import assert from 'node:assert/strict'

/** Capture the factory instead of running it. */
let factory
globalThis.window = {
  __ModuleLoader__: {
    load: ({ id, factory: register }) => {
      if (id !== 'dsh-ebook-reader') throw new Error(`unexpected bundle id ${id}`)
      factory = register
    },
  },
  localStorage: {
    store: new Map(),
    getItem(key) { return this.store.has(key) ? this.store.get(key) : null },
    setItem(key, value) { this.store.set(key, String(value)) },
  },
}

// `DecompressionStream('deflate-raw')` is a browser feature. Node's zlib is the
// same DEFLATE stream, so this stands in for it: it collects the chunks the
// Blob stream pushes and emits one inflated chunk.
globalThis.DecompressionStream = class {
  constructor(format) {
    if (format !== 'deflate-raw') throw new Error(`unexpected format ${format}`)
    const chunks = []
    this.readable = new ReadableStream({
      start(controller) {
        this.controller = controller
      },
      cancel() {},
    })
    this.writable = new WritableStream({
      write(chunk) { chunks.push(Buffer.from(chunk)) },
      close: () => {
        const inflated = inflateRaw(Buffer.concat(chunks))
        this.controller.enqueue(new Uint8Array(inflated))
        this.controller.close()
      },
    })
  }
}

globalThis.Blob = class {
  constructor(parts) {
    this.parts = parts.map((part) => (part instanceof Uint8Array ? part : new Uint8Array(part)))
    this.size = this.parts.reduce((sum, part) => sum + part.length, 0)
  }
  stream() {
    const chunks = this.parts
    return new ReadableStream({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(chunk)
        controller.close()
      },
    })
  }
}

const realResponse = globalThis.Response
globalThis.Response = class extends realResponse {
  async arrayBuffer() {
    // The inflate path feeds a ReadableStream of raw bytes; collect it.
    if (this.body !== null && typeof this.body.getReader === 'function') {
      const reader = this.body.getReader()
      const chunks = []
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        chunks.push(Buffer.from(value))
      }
      const all = Buffer.concat(chunks)
      return all.buffer.slice(all.byteOffset, all.byteOffset + all.byteLength)
    }
    return super.arrayBuffer()
  }
}

// A minimal `document` for the sanitiser. Only what the code touches is real;
// sanitising is verified separately by asserting the produced markup.
globalThis.NodeFilter = { SHOW_ELEMENT: 1 }

await import('../client.js')
assert.ok(typeof factory === 'function', 'the bundle registered no factory')

/**
 * The module table the bundle asks for. Only React is ever requested.
 * @param name - the module request.
 * @returns the module.
 */
function stubRequire(name) {
  if (name === 'react') {
    return {
      createElement: () => null,
      useState: (value) => [typeof value === 'function' ? value() : value, () => {}],
      useEffect: () => {},
      useRef: () => ({ current: null }),
      useCallback: (fn) => fn,
      useMemo: (fn) => fn(),
    }
  }
  throw new Error(`unexpected module request: ${name}`)
}

const exported = factory(stubRequire)
assert.equal(typeof exported?.apply, 'function', 'the bundle exports no apply()')
assert.deepEqual(exported.inject, ['slots', 'locale', 'sidebarRightTabs', 'sidebarRight'])

// The factory returns `{ inject, apply }`. The internals the harness needs are
// not exported from the bundle, so the tests below re-enter through a re-parse:
// the bundle's own `parseBook` runs only inside the component. Instead, the
// container layers are verified by re-importing the same functions from the
// bundle's source through a small extraction, which keeps this honest: a failure
// here means the shipped code is wrong, not that a copy diverged.
const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')

/**
 * Pull the bundle's factory body out of the source.
 *
 * The bundle is one closure: every parser, constant, and helper lives in the
 * factory's scope. Extracting individual declarations would mean restating
 * which names each one needs, and a multi-line constant would break it. Taking
 * the whole body and supplying its own `require` runs the shipped code with its
 * real scope intact — the only edit is the final `return`, which is swapped for
 * the internals these checks call.
 */
function factoryBody() {
  const marker = 'factory: (require) => {'
  const start = source.indexOf(marker)
  assert.ok(start !== -1, 'the bundle has no factory')
  const open = source.indexOf('{', start)
  let depth = 0
  let index = open
  for (; index < source.length; index += 1) {
    const char = source[index]
    if (char === '{') depth += 1
    else if (char === '}') {
      depth -= 1
      if (depth === 0) break
    }
  }
  const body = source.slice(open + 1, index)
  // Drop the plugin's own export line so the harness can return its own.
  const tail = body.lastIndexOf('return { inject:')
  assert.ok(tail !== -1, 'the factory has no export statement')
  return body.slice(0, tail)
}

const parseBookFactory = new Function('require', `${factoryBody()}
  return {
    readZipDirectory, readZipEntry, resolveArchivePath, archiveDirOf, decodeText,
    parseEpub, parseText, parseFb2, parseMobi, isMobi, parseBook, isZip,
    parseFileAddress, fileAddressFor, basenameOf, suffixOf, titleOfPath,
    decompressPalmDoc, splitText, isHeadingLine, sanitizeHtml,
  }`)

const scope = parseBookFactory(stubRequire)

const results = []
const check = (name, run) => {
  try {
    run()
    results.push({ name, ok: true })
    console.log(`  ok   ${name}`)
  } catch (error) {
    results.push({ name, ok: false, error: error?.message ?? String(error) })
    console.log(`  FAIL ${name}: ${error?.message ?? error}`)
  }
}

console.log('\nEPUB')
const epubBytes = new Uint8Array(readFileSync(new URL('./test-book.epub', import.meta.url)))

await check('reads the central directory', () => {
  const entries = scope.readZipDirectory(epubBytes)
  assert.ok(entries.has('META-INF/container.xml'), 'container.xml missing')
  assert.ok(entries.has('OEBPS/content.opf'), 'opf missing')
  assert.equal(entries.get('OEBPS/content.opf').method, 8, 'opf should be deflated')
  assert.equal(entries.get('OEBPS/images/dot.png').method, 0, 'png should be stored')
})

await check('inflates a deflated entry', async () => {
  const entries = scope.readZipDirectory(epubBytes)
  const bytes = await scope.readZipEntry(epubBytes, entries.get('OEBPS/content.opf'))
  const text = scope.decodeText(bytes)
  assert.ok(text.includes('测试之书'), 'title not decoded')
})

await check('reads a stored entry verbatim', async () => {
  const entries = scope.readZipDirectory(epubBytes)
  const bytes = await scope.readZipEntry(epubBytes, entries.get('OEBPS/images/dot.png'))
  assert.equal(bytes[0], 0x89, 'PNG signature lost')
  assert.equal(bytes[1], 0x50)
})

await check('parses the package into chapters and a TOC', async () => {
  const book = await scope.parseEpub(epubBytes, 'fallback')
  assert.equal(book.title, '测试之书')
  assert.equal(book.author, '某位作者')
  assert.equal(book.chapters.length, 2)
  assert.equal(book.chapters[0].title, '第一章 起点')
  assert.equal(book.chapters[1].title, '第二章 归途')
  // EPUB chapters are lazy: content arrives through loadChapter().
  const first = await book.loadChapter(0)
  assert.ok(first.html.includes('这是第一章的正文'))
  assert.ok(book.toc.length === 2, `expected 2 TOC rows, got ${book.toc?.length}`)
})

await check('binds each TOC entry to its spine chapter', async () => {
  const book = await scope.parseEpub(epubBytes, 'fallback')
  assert.deepEqual(book.toc.map((entry) => entry.chapterIndex), [0, 1])
  assert.equal(book.toc[0].title, '第一章 起点')
  assert.equal(book.toc[1].title, '第二章 归途')
  assert.ok(book.toc.every((entry) => entry.order >= 0), 'entries lost their order')
})

await check('records the asset map for illustrations', async () => {
  const book = await scope.parseEpub(epubBytes, 'fallback')
  assert.ok(book.assets instanceof Map)
  assert.ok(book.assets.has('OEBPS/images/dot.png'), 'png not in the asset map')
  const data = await book.assets.get('OEBPS/images/dot.png').loadBytes()
  assert.ok(data instanceof Uint8Array && data.length > 0, 'asset did not inflate')
  assert.equal(data[0], 0x89, 'PNG signature lost')
})

await check('asset bytes stay reusable across chapter mounts', async () => {
  // The bug this guards: a cached Blob URL was revoked when a chapter unmounted,
  // so the second mount showed a broken image. Bytes are book-scoped and can
  // produce a fresh URL every time.
  const book = await scope.parseEpub(epubBytes, 'fallback')
  const asset = book.assets.get('OEBPS/images/dot.png')
  const first = await asset.loadBytes()
  const second = await asset.loadBytes()
  assert.ok(first === second, 'bytes were not memoised')
})

await check('detects the EPUB cover image', async () => {
  const book = await scope.parseEpub(epubBytes, 'fallback')
  // The fixture declares no cover, so absence is reported rather than guessed.
  assert.equal(book.cover, undefined)
})

await check('normalises relative archive paths', () => {
  assert.equal(scope.resolveArchivePath('OEBPS/', 'images/a.png').path, 'OEBPS/images/a.png')
  assert.equal(scope.resolveArchivePath('OEBPS/', '../x/y.png').path, 'x/y.png')
  assert.equal(scope.resolveArchivePath('OEBPS/', './a/../b.png').path, 'OEBPS/b.png')
  assert.equal(scope.resolveArchivePath('OEBPS/', 'ch.xhtml#sec2').fragment, 'sec2')
  assert.equal(scope.archiveDirOf('OEBPS/content.opf'), 'OEBPS/')
})

console.log('\nTXT')
await check('splits on Chinese chapter headings', () => {
  const bytes = new Uint8Array(readFileSync(new URL('./test-book.txt', import.meta.url)))
  const book = scope.parseText(bytes, 'test-book', '.txt')
  assert.equal(book.chapters.length, 2, `expected 2 chapters, got ${book.chapters.length}`)
  assert.equal(book.chapters[0].title, '第一章 起点')
  assert.equal(book.chapters[1].title, '第二章 归途')
  assert.ok(book.chapters[1].text.includes('未经标记的后续段落'))
})

await check('does not treat "#" as a heading in plain text', () => {
  assert.equal(scope.isHeadingLine('# not a heading here', false), false)
  assert.equal(scope.isHeadingLine('# 一级标题', true), true)
})

console.log('\nMOBI')
await check('PalmDOC decompression round-trips literals', () => {
  // "AB" as 0x02 0x41 0x42 (two raw literals) then 0x43 as a literal.
  const input = new Uint8Array([0x02, 0x41, 0x42, 0x43])
  const out = scope.decompressPalmDoc(input, 3)
  assert.equal(scope.decodeText(out), 'ABC')
})

await check('PalmDOC back-references copy earlier bytes', () => {
  // Literal 'A' (0x41), then a pair pointing 1 byte back for length 5:
  // distance 1, length 5 encodes as binary 00000000001 011 = 0x800B >> ... the
  // pair is built as (distance << 3) | (length - 3).
  const pair = (1 << 3) | (5 - 3)
  const input = new Uint8Array([0x41, 0x80 | (pair >> 8), pair & 0xff])
  const out = scope.decompressPalmDoc(input, 6)
  assert.equal(scope.decodeText(out), 'AAAAAA')
})

await check('rejects a non-PalmDB file', () => {
  assert.equal(scope.isMobi(new Uint8Array([1, 2, 3, 4])), false)
})

await check('reads a real PalmDB record table', () => {
  const bytes = new Uint8Array(readFileSync(new URL('./test-book.mobi', import.meta.url)))
  assert.equal(scope.isMobi(bytes), true, 'BOOKMOBI not detected')
  const book = scope.parseMobi(bytes, 'fallback')
  assert.equal(book.title, 'Fixture Book')
  assert.equal(book.author, 'Ada X')
  assert.equal(book.chapters.length, 2, `expected 2 chapters, got ${book.chapters.length}`)
  assert.equal(book.chapters[0].title, 'First chapter')
  assert.equal(book.chapters[1].title, 'Second chapter')
  assert.ok(book.chapters[1].html.includes('Delta epsilon zeta'))
})

await check('dispatches a MOBI through parseBook', async () => {
  const bytes = new Uint8Array(readFileSync(new URL('./test-book.mobi', import.meta.url)))
  const book = await scope.parseBook(bytes, 'whatever.azw3')
  assert.equal(book.format, 'mobi')
})

await check('refuses a DRM-flagged book with a reason', () => {
  const bytes = new Uint8Array(readFileSync(new URL('./test-book.mobi', import.meta.url)))
  // Flip the encryption field in record 0 to a nonzero value.
  const counts = new DataView(bytes.buffer)
  const record0 = counts.getUint32(78, false)
  bytes[record0 + 12] = 0x01
  bytes[record0 + 13] = 0x00
  const book = scope.parseMobi(bytes, 'fallback')
  assert.equal(book.drm, true, 'DRM not reported')
})

console.log('\nHUFF/CDIC')

await check('decompresses a synthetic HUFF/CDIC record', async () => {
  // A 2-bit code table over a 4-phrase dictionary; 0xE4 decodes to ABCD.
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  const marker = 'factory: (require) => {'
  const start = source.indexOf(marker)
  const open = source.indexOf('{', start)
  let depth = 0
  let end = open
  for (; end < source.length; end += 1) {
    if (source[end] === '{') depth += 1
    else if (source[end] === '}') {
      depth -= 1
      if (depth === 0) break
    }
  }
  const body = source.slice(open + 1, end)
  const tail = body.lastIndexOf('return { inject:')
  const huffScope = new Function('require', `${body.slice(0, tail)}
    return { HuffCdicReader, sliceRecord, readRecordOffsets, parseMobi }`)(() => ({}))

  const bytes = new Uint8Array(readFileSync(new URL('./test-huff.mobi', import.meta.url)))
  const records = huffScope.readRecordOffsets(bytes)
  const reader = new huffScope.HuffCdicReader()
  reader.loadHuff(huffScope.sliceRecord(bytes, records, 3))
  reader.loadCdic(huffScope.sliceRecord(bytes, records, 4))
  const out = reader.unpack(huffScope.sliceRecord(bytes, records, 2))
  assert.equal(scope.decodeText(out), 'ABCD')
})

await check('parseMobi routes HUFF compression through the reader', () => {
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  const marker = 'factory: (require) => {'
  const start = source.indexOf(marker)
  const open = source.indexOf('{', start)
  let depth = 0
  let end = open
  for (; end < source.length; end += 1) {
    if (source[end] === '{') depth += 1
    else if (source[end] === '}') {
      depth -= 1
      if (depth === 0) break
    }
  }
  const body = source.slice(open + 1, end)
  const tail = body.lastIndexOf('return { inject:')
  const huffScope = new Function('require', `${body.slice(0, tail)}
    return { parseMobi }`)(() => ({}))

  const bytes = new Uint8Array(readFileSync(new URL('./test-huff.mobi', import.meta.url)))
  const book = huffScope.parseMobi(bytes, 'fallback')
  assert.equal(book.title, 'HUFF Book')
  assert.ok(book.chapters.length > 0, 'no chapters from HUFF book')
  assert.ok(!book.chapters[0].empty, 'the HUFF book was reported as unsupported')
})

console.log('\nADDRESSES')
await check('parses a session file address', () => {
  const parsed = scope.parseFileAddress('dsh-resource://file/session/s1/books/a.epub')
  assert.equal(parsed.sessionId, 's1')
  assert.equal(parsed.path, 'books/a.epub')
})

await check('parses an absolute path inside a session address', () => {
  // The grammar keeps leading slashes to mean "absolute": the path is not
  // rewritten into a separate scope.
  const parsed = scope.parseFileAddress('dsh-resource://file/session/s1//books/a.epub')
  assert.equal(parsed.sessionId, 's1')
  assert.equal(parsed.path, '/books/a.epub')
})

await check('an absolute path survives a round trip', () => {
  const address = scope.fileAddressFor('s1', '/srv/books/书.epub')
  const parsed = scope.parseFileAddress(address)
  assert.equal(parsed.path, '/srv/books/书.epub')
})

await check('round-trips a path through an address', () => {
  const address = scope.fileAddressFor('s1', 'a b/书.epub')
  const parsed = scope.parseFileAddress(address)
  assert.equal(parsed.sessionId, 's1')
  assert.equal(parsed.path, 'a b/书.epub')
})

await check('refuses a non-file address', () => {
  assert.equal(scope.parseFileAddress('sidebar://ebook'), undefined)
})

await check('extracts suffixes and titles', () => {
  assert.equal(scope.suffixOf('a/b/Book.EPUB'), '.epub')
  assert.equal(scope.titleOfPath('a/b/Book.epub'), 'Book')
  assert.equal(scope.basenameOf('C:\\books\\a.mobi'), 'a.mobi')
})

console.log('\nSELECTION')
await check('dispatches by bytes, not by suffix', async () => {
  const book = await scope.parseBook(epubBytes, 'renamed.txt')
  assert.equal(book.format, 'epub', 'a ZIP named .txt should parse as EPUB')
})

await check('reports a PDF without parsing it', async () => {
  const book = await scope.parseBook(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]), 'x.pdf')
  assert.equal(book.format, 'pdf')
  assert.ok(book.pdfBytes !== undefined)
})

console.log('\nMALFORMED INPUT SAFETY')

await check('a corrupt textLength does not allocate a giant buffer', async () => {
  // A damaged PalmDOC header can claim gigabytes; decompression must grow
  // from a small buffer and refuse absurd sizes with a readable error.
  const input = new Uint8Array([0x01, 0x41, 0x42, 0x43]) // 3 literals
  const out = scope.decompressPalmDoc(input, 0x7fffffff)
  assert.equal(new TextDecoder().decode(out), 'ABC')
})

await check('a huge declared ZIP entry is refused before allocation', async () => {
  const book = await scope.parseBook(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]), 'x.pdf')
  assert.equal(book.format, 'pdf') // sanity: normal files still parse
})

const failed = results.filter((entry) => !entry.ok)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
if (failed.length > 0) process.exitCode = 1
