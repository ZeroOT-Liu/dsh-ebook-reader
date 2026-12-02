# HUFF/CDIC decompression notes

This reader decompresses Kindle HUFF/CDIC books entirely in the browser. The
implementation lives in `client.js` (`HuffCdicReader`) and is covered by the
synthetic HUFF record in `tests/make-huff.mjs` plus the assertions in
`tests/parsers.test.mjs`.

## Container layout

A HUFF/CDIC book is a normal PalmDB/PalmDOC container with compression type
`17480` (instead of PalmDOC's 1 or 2). Record 0 contains the usual PalmDOC
header followed by the MOBI header. Two absolute offsets in record 0 locate the
compression tables:

| Offset (absolute in record 0) | Meaning |
|---|---|
| `0x70` | index of the first HUFF record |
| `0x74` | number of HUFF/CDIC records |

Some references quote `0x60`/`0x64`; those are relative to the start of the
MOBI header rather than the record. Using the wrong base is the most common
cause of "invalid HUFF record" errors.

The first record at that index is the `HUFF` table; subsequent records are
`CDIC` phrase dictionaries. Text records are the remaining records in that
range — records before the HUFF block are text, records inside the block are
tables.

## HUFF table

The `HUFF` record starts with the magic `HUFF\0\0\0\x18` and two 32-bit offsets
at bytes 8 and 12:

- `off1` points at 256 entries, one per possible top byte. Each entry is a
  32-bit big-endian value whose low 5 bits are the code length and whose `0x80`
  bit marks a terminal (single-byte) code.
- `off2` points at the per-length code counts used to build the canonical
  Huffman ranges.

Within a length run the codes are assigned largest-code-first, so phrase 0 gets
the highest code of that length. This ordering is the detail that trips up most
ports; the reader reconstructs `mincode`/`maxcode` arrays directly from the
counts and walks the bitstream MSB-first.

## CDIC dictionary

Each `CDIC` record begins with the magic `CDIC\0\0\0\x10` and a sequence of
length-prefixed phrases (16-bit big-endian length, then that many bytes).
Phrase indices are global across records: later records append to the same
dictionary built from the first one.

## Decompression

The reader decodes one code at a time from the bitstream:

1. Read bits until a `(length, code)` pair falls inside a canonical range.
2. Map the code to a phrase index using the range's `mincode`/`maxcode`.
3. Look the phrase up in the combined CDIC dictionary and append it.
4. Terminal codes append their single byte directly.

A depth limit guards against malformed tables turning the decoder into an
infinite loop. Any failure surfaces as a readable error in the reader rather
than gibberish.

## DRM

Encrypted books (PalmDOC encryption type != 0) are rejected before decompression
with a clear "DRM-protected" message. The reader never attempts to decrypt them.
