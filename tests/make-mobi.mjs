/**
 * Build a MOBI fixture: a PalmDB whose record 1 carries a MOBI header.
 *
 * This exists because the PalmDOC path is where an off-by-one in the record
 * table produces silent garbage rather than an error, so it needs a file with
 * known content to read back.
 */
import { writeFileSync } from 'node:fs'

const text = `<html><head><guide></head><body>
<h1>First chapter</h1>
<p>Alpha beta gamma. Alpha beta gamma. Alpha beta gamma.</p>
<mbp:pagebreak/>
<h1>Second chapter</h1>
<p>Delta epsilon zeta. Delta epsilon zeta.</p>
</body></html>`

const textBytes = Buffer.from(text, 'utf8')
const chunks = []
// Each raw record holds at most 4096 bytes of text.
for (let offset = 0; offset < textBytes.length; offset += 4096) {
  chunks.push(textBytes.subarray(offset, offset + 4096))
}

// Record 0: the PalmDOC header, 16 bytes.
const record0 = Buffer.alloc(16)
record0.writeUInt16BE(1, 0) // compression 1 = uncompressed
record0.writeUInt32BE(textBytes.length, 4)
record0.writeUInt16BE(chunks.length, 8)
record0.writeUInt16BE(4096, 10)
record0.writeUInt32BE(0, 12) // no encryption

// Record 1: the MOBI header. The full name is appended after it, and its
// offset is measured from the start of record 1, not the file.
const title = Buffer.from('Fixture Book', 'utf8')
const EXTH_EXTRA = 12 + 8 + 5
const headerLength = 0xe8
const exthEnd = 16 + headerLength + EXTH_EXTRA
const record1 = Buffer.alloc(exthEnd + title.length)
record1.writeUInt16BE(1, 0) // PalmDOC compression again
record1.writeUInt32BE(textBytes.length, 4)
record1.writeUInt16BE(chunks.length, 8)
record1.writeUInt16BE(4096, 10)

const mobiAt = 16
record1.write('MOBI', mobiAt, 'ascii')
// The MOBI header is little-endian from this point on, unlike the PalmDOC
// header before it, which is big-endian. That split is the format's, not a slip.
record1.writeUInt32LE(headerLength, mobiAt + 4)
record1.writeUInt32LE(2, mobiAt + 8) // MOBI type
record1.writeUInt32LE(65001, mobiAt + 12) // UTF-8
// The name offset is measured from the START OF RECORD 1, and the name sits
// after the EXTH block. Both are field-relative conventions the reader mirrors.
record1.writeUInt32LE(exthEnd, mobiAt + 0x54) // full-name offset
record1.writeUInt32LE(title.length, mobiAt + 0x58) // full-name length

// The EXTH block follows the MOBI header, at 16 + headerLength.
const exthAt = 16 + headerLength
// One record: an 8-byte header plus five payload bytes.
const author = Buffer.from('Ada X', 'utf8')
record1.write('EXTH', exthAt, 'ascii')
record1.writeUInt32BE(12 + 8 + author.length, exthAt + 4) // whole-block length
record1.writeUInt32BE(1, exthAt + 8) // record count
record1.writeUInt32BE(100, exthAt + 12) // record type: author
record1.writeUInt32BE(8 + author.length, exthAt + 16) // record length
author.copy(record1, exthAt + 20)

// The full name sits after the EXTH block.
title.copy(record1, exthEnd)

const records = [record0, record1, ...chunks]

// PalmDB database header: 78 bytes, then one 8-byte entry per record.
const HEADER_SIZE = 78
const entriesLength = records.length * 8
let cursor = HEADER_SIZE + entriesLength
const header = Buffer.alloc(HEADER_SIZE)
header.write('FixtureBook\0', 0, 'ascii')
header.writeUInt16BE(0, 32) // attributes
header.writeUInt16BE(0, 34) // version
header.write('BOOK', 60, 'ascii')
header.write('MOBI', 64, 'ascii')
header.writeUInt16BE(records.length, 76)

const offsets = Buffer.alloc(entriesLength)
for (let index = 0; index < records.length; index += 1) {
  offsets.writeUInt32BE(cursor, index * 8)
  offsets.writeUInt32BE(index, index * 8 + 4)
  cursor += records[index].length
}

writeFileSync('test-book.mobi', Buffer.concat([header, offsets, ...records]))
console.log('wrote test-book.mobi')
