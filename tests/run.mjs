/**
 * Run every suite, regenerating the fixtures first.
 *
 * The fixtures are built rather than committed: a small EPUB and PalmDB are
 * exactly what the container readers must be tested against, and a binary blob
 * in the repository would say nothing about what it contains.
 */
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))

/** Run one command, inheriting output. */
function run(command, args) {
  const result = spawnSync(command, args, { cwd: here, stdio: 'inherit', shell: false })
  if (result.error !== undefined) throw result.error
  return result.status ?? 1
}

console.log('building fixtures')
if (run(process.execPath, ['make-fixtures.mjs']) !== 0) process.exit(1)
if (run(process.execPath, ['make-mobi.mjs']) !== 0) process.exit(1)
if (run(process.execPath, ['make-huff.mjs']) !== 0) process.exit(1)

const suites = ['registration.test.mjs', 'parsers.test.mjs', 'sanitizer.test.mjs', 'routes.test.mjs']
let failed = 0
for (const suite of suites) {
  console.log(`\n=== ${suite} ===`)
  if (run(process.execPath, [suite]) !== 0) failed += 1
}

console.log(failed === 0 ? '\nAll suites passed.' : `\n${failed} suite(s) failed.`)
process.exitCode = failed === 0 ? 0 : 1
