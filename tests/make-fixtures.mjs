/**
 * Build a small EPUB for verification, using zlib deflate (method 8) so the
 * reader's inflate path is the one exercised, not the stored path.
 */
import { writeFileSync } from 'node:fs'
import { deflateRawSync } from 'node:zlib'

const files = new Map([
  ['META-INF/container.xml', `<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`],
  ['OEBPS/content.opf', `<?xml version="1.0"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>测试之书</dc:title>
    <dc:creator>某位作者</dc:creator>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="c1" href="ch1.xhtml" media-type="application/xhtml+xml"/>
    <item id="c2" href="ch2.xhtml" media-type="application/xhtml+xml"/>
    <item id="img" href="images/dot.png" media-type="image/png"/>
  </manifest>
  <spine>
    <itemref idref="c1"/>
    <itemref idref="c2"/>
  </spine>
</package>`],
  ['OEBPS/nav.xhtml', `<html><body>
<nav epub:type="toc"><ol>
  <li><a href="ch1.xhtml">第一章 起点</a></li>
  <li><a href="ch2.xhtml">第二章 归途</a></li>
</ol></nav></body></html>`],
  ['OEBPS/ch1.xhtml', `<html><body>
<h1>第一章 起点</h1>
<p>这是第一章的正文，包含 <em>强调</em> 与 <script>alert(1)</script> 一段脚本。</p>
<img src="images/dot.png" alt="插图"/>
<img src="https://example.com/tracker.png" alt="远程"/>
</body></html>`],
  ['OEBPS/ch2.xhtml', `<html><body>
<h1>第二章 归途</h1><p>这是第二章的正文。</p></body></html>`],
])

// A 1x1 PNG.
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)

const parts = []
const central = []
let offset = 0

const add = (name, data) => {
  const nameBytes = Buffer.from(name, 'utf8')
  const compressed = deflateRawSync(data, { level: 6 })
  // A stored PNG exercises the method-0 branch; text exercises deflate.
  const stored = name.endsWith('.png')
  const payload = stored ? data : compressed
  const method = stored ? 0 : 8

  const local = Buffer.alloc(30)
  local.writeUInt32LE(0x04034b50, 0)
  local.writeUInt16LE(20, 4)
  local.writeUInt16LE(0, 6)
  local.writeUInt16LE(method, 8)
  local.writeUInt16LE(0, 10)
  local.writeUInt16LE(0, 12)
  local.writeUInt32LE(0, 14)
  local.writeUInt32LE(payload.length, 18)
  local.writeUInt32LE(data.length, 22)
  local.writeUInt16LE(nameBytes.length, 26)
  local.writeUInt16LE(0, 28)

  parts.push(local, nameBytes, payload)

  const entry = Buffer.alloc(46)
  entry.writeUInt32LE(0x02014b50, 0)
  entry.writeUInt16LE(20, 4)
  entry.writeUInt16LE(20, 6)
  entry.writeUInt16LE(0, 8)
  entry.writeUInt16LE(method, 10)
  entry.writeUInt16LE(0, 12)
  entry.writeUInt16LE(0, 14)
  entry.writeUInt32LE(0, 16)
  entry.writeUInt32LE(payload.length, 20)
  entry.writeUInt32LE(data.length, 24)
  entry.writeUInt16LE(nameBytes.length, 28)
  entry.writeUInt16LE(0, 30)
  entry.writeUInt16LE(0, 32)
  entry.writeUInt16LE(0, 34)
  entry.writeUInt16LE(0, 36)
  entry.writeUInt32LE(0, 38)
  entry.writeUInt32LE(offset, 42)
  central.push(entry, nameBytes)

  offset += 30 + nameBytes.length + payload.length
}

for (const [name, text] of files) add(name, Buffer.from(text, 'utf8'))
add('OEBPS/images/dot.png', png)

const directory = Buffer.concat(central)
const eocd = Buffer.alloc(22)
eocd.writeUInt32LE(0x06054b50, 0)
eocd.writeUInt16LE(files.size + 1, 8)
eocd.writeUInt16LE(files.size + 1, 10)
eocd.writeUInt32LE(directory.length, 12)
eocd.writeUInt32LE(offset, 16)

writeFileSync('test-book.epub', Buffer.concat([...parts, directory, eocd]))
console.log('wrote test-book.epub')

/** A PalmDB/MOBI skeleton is written by a separate script; a txt sample is here. */
writeFileSync(
  'test-book.txt',
  [
    '第一章 起点',
    '',
    '这是第一章的正文。',
    '第二段。',
    '',
    '第二章 归途',
    '',
    '这是第二章的正文。',
    '',
    '未经标记的后续段落应当归入第二章。',
  ].join('\n'),
  'utf8',
)
console.log('wrote test-book.txt')
