/**
 * Build a synthetic HUFF/CDIC MOBI fixture.
 *
 * PalmDB layout:
 *   record 0  PalmDOC header (compression 17480) + HUFF index/count at 0x70/0x74
 *   record 1  MOBI header + EXTH (author)
 *   record 2  one compressed text record
 *   record 3  HUFF table
 *   record 4  CDIC table
 *
 * The tables follow the derived test vector in docs/HUFF-CDIC-NOTES.md:
 * every cache entry forces a 2-bit code, and four dictionary entries map the
 * four 2-bit codes to A/B/C/D. A byte of 0xE4 (bit pairs 11 10 01 00) then
 * decodes to "ABCD".
 */
import { writeFileSync } from 'node:fs'

const text = '<html><body><h1>HUFF test</h1><p>ABCD</p></body></html>'
const compressed = Buffer.from([0xe4])

/* --------------------------------------------------------------- HUFF */
const huff = Buffer.alloc(0x518 + 8) // BE tables plus ignored LE duplicates
huff.write('HUFF', 0, 'ascii')
huff.writeUInt32BE(24, 4)
huff.writeUInt32BE(0x18, 8)   // cache table offset
huff.writeUInt32BE(0x418, 12) // base table offset

// cache[code>>24] for all 256 top bytes: codelen 2, terminator, maxcodeRaw 3.
// 0x0382 = (3 << 8) | 0x80 | 2
for (let i = 0; i < 256; i += 1) huff.writeUInt32BE(0x0382, 0x18 + i * 4)

// base table: 32 interleaved (min, max) pairs. With all codes terminating in
// the cache, only the first pair matters; fill the rest with safe values.
for (let i = 0; i < 32; i += 1) {
  huff.writeUInt32BE(i === 1 ? 0 : 0xffffffff, 0x418 + i * 8)
  huff.writeUInt32BE(3, 0x418 + i * 8 + 4)
}

/* --------------------------------------------------------------- CDIC */
// 4 phrases, 2 bits each. Offsets are relative to byte 16.
const phrases = ['A', 'B', 'C', 'D'].map((ch) => {
  const entry = Buffer.alloc(2 + ch.length)
  entry.writeUInt16BE(0x8000 | ch.length, 0) // leaf flag + length
  entry.write(ch, 2, 'ascii')
  return entry
})
const offsetTableSize = 4 * 2
let cursor = offsetTableSize
const offsets = []
for (const phrase of phrases) { offsets.push(cursor); cursor += phrase.length + 2 }

const cdic = Buffer.alloc(16 + cursor)
cdic.write('CDIC', 0, 'ascii')
cdic.writeUInt32BE(16, 4)
cdic.writeUInt32BE(4, 8)  // phrase count
cdic.writeUInt32BE(2, 12) // bits
offsets.forEach((offset, i) => cdic.writeUInt16BE(offset, 16 + i * 2))
for (let i = 0; i < phrases.length; i += 1) {
  phrases[i].copy(cdic, 16 + offsets[i])
}

/* ----------------------------------------------------------- records */
const record0 = Buffer.alloc(0x78)
record0.writeUInt16BE(17480, 0) // HUFF/CDIC compression
record0.writeUInt32BE(text.length, 4)
record0.writeUInt16BE(1, 8)     // one text record
record0.writeUInt16BE(0, 12)    // no encryption
record0.writeUInt32BE(3, 0x70)  // huff index
record0.writeUInt32BE(2, 0x74)  // huff count (HUFF + 1 CDIC)

const title = Buffer.from('HUFF Book', 'utf8')
// 16 PalmDOC + 0xe8 MOBI + 12 EXTH header + (8 + title) EXTH record + title
const record1 = Buffer.alloc(16 + 0xe8 + 12 + (8 + title.length) + title.length)
record1.writeUInt16BE(17480, 0)
record1.writeUInt32BE(text.length, 4)
record1.writeUInt16BE(1, 8)
const mobi = 16
record1.write('MOBI', mobi, 'ascii')
record1.writeUInt32LE(0xe8, mobi + 4)
record1.writeUInt32LE(65001, mobi + 12)
const exthAt = mobi + 0xe8
record1.write('EXTH', exthAt, 'ascii')
record1.writeUInt32BE(12 + 8 + title.length, exthAt + 4)
record1.writeUInt32BE(1, exthAt + 8)
record1.writeUInt32BE(100, exthAt + 12)
record1.writeUInt32BE(8 + title.length, exthAt + 16)
title.copy(record1, exthAt + 20)
// The EXTH block is 12 bytes of header + one 8+length record. The full name
// sits immediately after it, still inside record 1.
const nameAt = exthAt + 12 + (8 + title.length)
record1.writeUInt32LE(nameAt, mobi + 0x54)
record1.writeUInt32LE(title.length, mobi + 0x58)
title.copy(record1, nameAt)

const records = [record0, record1, compressed, huff, cdic]
const HEADER = 78
const table = Buffer.alloc(records.length * 8)
let offset = HEADER + table.length
records.forEach((record, i) => {
  table.writeUInt32BE(offset, i * 8)
  table.writeUInt32BE(i, i * 8 + 4)
  offset += record.length
})

const header = Buffer.alloc(HEADER)
header.write('HUFFBook\0', 0, 'ascii')
header.write('BOOK', 60, 'ascii')
header.write('MOBI', 64, 'ascii')
header.writeUInt16BE(records.length, 76)

writeFileSync('test-huff.mobi', Buffer.concat([header, table, ...records]))
console.log('wrote test-huff.mobi')
