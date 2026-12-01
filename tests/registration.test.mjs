/**
 * Execute the plugin's `apply()` against a stub slot runtime.
 *
 * This is the strongest check available without a browser: it runs the shipped
 * registration code, so a wrong service name, a slot that is never injected, or
 * a throw during registration all surface here instead of in the user's sidebar.
 * It does not render React — that needs the host's own tree — so the components
 * are exercised only as far as their declarations.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

/** Capture the bundle's factory, as the page's loader would. */
let factory
const registeredStyles = []
globalThis.window = {
  __ModuleLoader__: { load: ({ id, factory: register }) => { factory = register } },
  localStorage: { store: new Map(), getItem(k) { return this.store.get(k) ?? null }, setItem(k, v) { this.store.set(k, v) } },
}
globalThis.document = {
  head: { appendChild() {} },
  createElement: () => ({ setAttribute() {}, textContent: '', remove() {} }),
  querySelectorAll: () => [],
}
globalThis.DeferredStream = undefined

const stubRequire = (name) => {
  if (name === 'react') {
    return {
      createElement: (...args) => ({ type: 'element', args }),
      useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
      useEffect: () => {},
      useLayoutEffect: () => {},
      useRef: (initial) => ({ current: initial ?? null }),
      useCallback: (fn) => fn,
      useMemo: (fn) => fn(),
      memo: (fn) => fn,
    }
  }
  throw new Error(`unexpected module: ${name}`)
}

await import('../client.js')
assert.ok(typeof factory === 'function', 'the bundle registered no factory')
const plugin = factory(stubRequire)

/**
 * The address helpers, taken from the bundle's own scope.
 *
 * They are not part of the plugin's export, so they are lifted the same way the
 * parser harness does: by evaluating the factory body with a return naming them.
 */
const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
const scope = (() => {
  const marker = 'factory: (require) => {'
  const start = source.indexOf(marker)
  const open = source.indexOf('{', start)
  let depth = 0
  let index = open
  for (; index < source.length; index += 1) {
    if (source[index] === '{') depth += 1
    else if (source[index] === '}') {
      depth -= 1
      if (depth === 0) break
    }
  }
  const body = source.slice(open + 1, index)
  const tail = body.lastIndexOf('return { inject:')
  return new Function('require', `${body.slice(0, tail)}
    return { fileAddressFor, parseFileAddress, readProgress, writeProgress, readPrefs, writePrefs }`)(stubRequire)
})()

const results = []
const check = (name, run) => {
  try {
    run()
    results.push(true)
    console.log(`  ok   ${name}`)
  } catch (error) {
    results.push(false)
    console.log(`  FAIL ${name}: ${error?.message ?? error}`)
  }
}

console.log('\nPLUGIN SHAPE')

check('declares the services it reads', () => {
  assert.deepEqual(plugin.inject, ['slots', 'locale', 'sidebarRightTabs', 'sidebarRight'])
})

check('exports an apply function', () => {
  assert.equal(typeof plugin.apply, 'function')
})

/* ------------------------------------------------ registration against stubs */

/** A context whose services record what the plugin registers. */
function stubContext() {
  const seen = {
    types: [],
    bodies: [],
    titles: [],
    dictionaries: [],
    styles: [],
    effects: [],
    opened: [],
  }

  const ctx = {
    seen,
    locale: {
      bind: () => (key) => key,
      register: (ns, dictionaries) => {
        seen.dictionaries.push({ ns, dictionaries })
        return () => {}
      },
    },
    sidebarRightTabs: {
      register: (definition) => {
        seen.types.push(definition)
        return () => {}
      },
    },
    sidebarRight: {
      openResource: (address) => { seen.opened.push(address) },
    },
    slots: {
      inject: (slot, callback) => {
        // The real inject defers until the slot is declared; calling it straight
        // away is what proves the callback itself works.
        const dispose = callback()
        return () => dispose?.()
      },
      register: (options, component) => {
        if (options.name === 'sidebar.right.pane.tab') seen.bodies.push({ options, component })
        else if (options.name === 'sidebar.right.pane.tab.title') seen.titles.push({ options, component })
        return () => {}
      },
    },
    effect: (run, label) => {
      const dispose = run()
      seen.effects.push({ label, dispose })
      return () => {}
    },
  }
  return ctx
}

console.log('\nREGISTRATION')

check('registers without throwing', () => {
  const ctx = stubContext()
  plugin.apply(ctx)
})

const ctx = stubContext()
plugin.apply(ctx)

check('registers exactly one tab type', () => {
  assert.equal(ctx.seen.types.length, 1, `registered ${ctx.seen.types.length} types`)
})

check('the type carries the fields the registry requires', () => {
  const type = ctx.seen.types[0]
  assert.equal(type.id, 'dsh-ebook-reader')
  assert.equal(type.kind, 'ebook')
  assert.deepEqual(type.patterns, ['dsh-resource://file/[\\s\\S]+'])
  assert.equal(type.priority, 'extension')
  assert.equal(typeof type.canOpen, 'function')
  assert.equal(typeof type.title, 'function')
  assert.ok(Array.isArray(type.guide) && type.guide.length === 1, 'missing guide entry')
  const entry = type.guide[0]
  assert.equal(typeof entry.id, 'string')
  assert.equal(typeof entry.order, 'number')
  assert.equal(typeof entry.title, 'function')
  assert.equal(typeof entry.description, 'function')
})

check('the guide entry resolves to real copy', () => {
  const entry = ctx.seen.types[0].guide[0]
  // The bound translator reads `ctx.locale.bind`, which the stub returns a key
  // for; what matters here is that the thunks return a string at all.
  assert.equal(typeof entry.title(), 'string')
  assert.equal(typeof entry.description(), 'string')
})

check('registers the body and the chip title under the type id', () => {
  assert.equal(ctx.seen.bodies.length, 1, 'body not registered')
  assert.equal(ctx.seen.titles.length, 1, 'title not registered')
  assert.equal(ctx.seen.bodies[0].options.key, 'dsh-ebook-reader')
  assert.equal(ctx.seen.titles[0].options.key, 'dsh-ebook-reader')
  assert.equal(typeof ctx.seen.bodies[0].component, 'function')
  assert.equal(typeof ctx.seen.titles[0].component, 'function')
})

check('registers both locales', () => {
  assert.equal(ctx.seen.dictionaries.length, 1)
  const { ns, dictionaries } = ctx.seen.dictionaries[0]
  assert.equal(ns, 'dsh-ebook-reader')
  assert.ok(dictionaries.zh !== undefined, 'no zh dictionary')
  assert.ok(dictionaries.en !== undefined, 'no en dictionary')
})

check('the two dictionaries cover the same keys', () => {
  const { zh, en } = ctx.seen.dictionaries[0].dictionaries
  const zhKeys = Object.keys(zh).sort()
  const enKeys = Object.keys(en).sort()
  assert.deepEqual(zhKeys, enKeys, 'the dictionaries disagree on their key set')
})

check('installs its stylesheet through an effect', () => {
  const styled = ctx.seen.effects.some((entry) => entry.label.includes('styles'))
  assert.ok(styled, 'no style effect registered')
})

check('the body injects a translator and an opener', () => {
  const { options } = ctx.seen.bodies[0]
  assert.equal(typeof options.inject, 'function')
  const injected = options.inject('session-1')
  assert.equal(typeof injected.t, 'function')
  assert.equal(typeof injected.onOpenResource, 'function')
  assert.equal(injected.sessionId, 'session-1')
})

check('the opener reports a failure instead of throwing', () => {
  const { options } = ctx.seen.bodies[0]
  const injected = options.inject('session-1')
  // The stub's `openResource` records; a throwing host must not escape.
  injected.onOpenResource('dsh-resource://file/session/s/a.epub')
})

console.log('\nCLAIMING')

const type = ctx.seen.types[0]

check('claims the ebook suffixes', () => {
  for (const suffix of ['.epub', '.mobi', '.azw', '.azw3', '.prc', '.pdb', '.fb2', '.txt']) {
    const address = `dsh-resource://file/session/s1/books/a${suffix}`
    assert.equal(type.canOpen(address), true, `${suffix} was not claimed`)
  }
})

check('leaves ordinary documents to the shipped viewers', () => {
  // Claiming these would take Markdown and PDF away from the better viewers
  // DSH already ships for them.
  for (const suffix of ['.md', '.pdf', '.png', '.js', '.json', '.csv']) {
    const address = `dsh-resource://file/session/s1/docs/a${suffix}`
    assert.equal(type.canOpen(address), false, `${suffix} was claimed`)
  }
})

check('refuses a non-file address', () => {
  assert.equal(type.canOpen('sidebar://ebook'), false)
  assert.equal(type.canOpen('dsh-resource://browser/abc'), false)
})

check('titles a tab after its file', () => {
  assert.equal(type.title('dsh-resource://file/session/s1/books/三体.epub'), '三体')
  assert.equal(type.title('dsh-resource://file/session/s1/books/a.mobi'), 'a')
})

console.log('\nADDRESSES')

check('a Windows drive path becomes an absolute address', () => {
  // A drive-lettered path has no leading slash, so the session-relative form
  // would resolve it against the workspace and never find the file.
  const address = scope.fileAddressFor('s1', 'D:\\books\\a.epub')
  assert.ok(address.startsWith('dsh-resource://file/absolute/'), address)
  const parsed = scope.parseFileAddress(address)
  assert.equal(parsed.scope, 'absolute')
  assert.equal(parsed.path, 'D:/books/a.epub')
})

check('a POSIX absolute path keeps its leading slash', () => {
  const address = scope.fileAddressFor('s1', '/srv/books/a.epub')
  assert.ok(address.startsWith('dsh-resource://file/session/s1//'), address)
  assert.equal(scope.parseFileAddress(address).path, '/srv/books/a.epub')
})

check('a relative path stays session-relative', () => {
  const address = scope.fileAddressFor('s1', 'books/a.epub')
  const parsed = scope.parseFileAddress(address)
  assert.equal(parsed.scope, 'session')
  assert.equal(parsed.path, 'books/a.epub')
})

check('a name with spaces and non-ASCII survives', () => {
  const address = scope.fileAddressFor('s1', 'books/三体 第一部.epub')
  assert.equal(scope.parseFileAddress(address).path, 'books/三体 第一部.epub')
})

console.log('\nPROGRESS')

check('progress round-trips a chapter and a fraction', () => {
  const store = globalThis.window.localStorage.store
  store.clear()
  assert.equal(scope.readProgress('books/a.epub'), undefined)
  scope.writeProgress('books/a.epub', 3, 0.42)
  const saved = scope.readProgress('books/a.epub')
  assert.equal(saved.chapter, 3)
  assert.equal(saved.fraction, 0.42)
})

check('progress clamps a fraction into range', () => {
  scope.writeProgress('books/b.epub', 0, 1.7)
  assert.equal(scope.readProgress('books/b.epub').fraction, 1)
  scope.writeProgress('books/b.epub', 0, -0.4)
  assert.equal(scope.readProgress('books/b.epub').fraction, 0)
})

check('one book does not disturb another', () => {
  scope.writeProgress('books/a.epub', 3, 0.42)
  scope.writeProgress('books/c.epub', 7, 0.9)
  assert.equal(scope.readProgress('books/a.epub').chapter, 3)
  assert.equal(scope.readProgress('books/c.epub').chapter, 7)
})

check('a damaged progress table is ignored, not thrown', () => {
  const store = globalThis.window.localStorage.store
  store.set('dsh-ebook-reader.progress.v1', '{not json')
  assert.equal(scope.readProgress('books/a.epub'), undefined)
  store.clear()
})

check('stored preferences default the contents to closed', () => {
  const store = globalThis.window.localStorage.store
  store.clear()
  assert.equal(scope.readPrefs().toc, false)
})

const failed = results.filter((ok) => !ok).length
console.log(`\n${results.length - failed}/${results.length} checks passed`)
if (failed > 0) process.exitCode = 1
