/**
 * Verify the chapter sanitiser against hostile markup.
 *
 * The sanitiser walks a parsed document, so it needs a DOM. No jsdom is
 * installed in this environment, so the minimum the function actually touches is
 * implemented here: `createElement('template')`, `innerHTML`, `createTreeWalker`,
 * `attributes`, `removeAttribute`/`setAttribute`, and parent/child links.
 *
 * That is enough to exercise the real `sanitizeHtml` from `client.js` — the
 * import allow-list, the attribute filter, the unwrap pass, and the image rule
 * are the shipped ones. What this does NOT prove is how a real browser parses a
 * malformed document, which is why the design does not depend on the parser's
 * leniency: every element is checked after parsing, whatever it turned into.
 */
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

/* ---------------------------------------------------- minimal DOM */

class FakeAttribute {
  constructor(name, value) {
    this.name = name
    this.value = value
  }
}

class FakeNode {
  constructor(tagName) {
    this.tagName = tagName
    this.childNodes = []
    this.parentNode = null
    this.attributes = []
  }
  get firstChild() {
    return this.childNodes.length > 0 ? this.childNodes[0] : null
  }
  appendChild(node) {
    if (node.parentNode !== null) node.parentNode.removeChild(node)
    node.parentNode = this
    this.childNodes.push(node)
    return node
  }
  insertBefore(node, reference) {
    // The DOM spec's first step: a node being inserted is detached from its old
    // parent. Without that, an unwrap loop that re-inserts `firstChild` would
    // never make progress — which is exactly how this harness hung once.
    if (node.parentNode !== null) node.parentNode.removeChild(node)
    node.parentNode = this
    const at = this.childNodes.indexOf(reference)
    if (at === -1) this.childNodes.push(node)
    else this.childNodes.splice(at, 0, node)
    return node
  }
  removeChild(node) {
    const at = this.childNodes.indexOf(node)
    if (at !== -1) this.childNodes.splice(at, 1)
    node.parentNode = null
    return node
  }
  setAttribute(name, value) {
    const existing = this.attributes.find((entry) => entry.name === name)
    if (existing === undefined) this.attributes.push(new FakeAttribute(name, String(value)))
    else existing.value = String(value)
  }
  getAttribute(name) {
    const found = this.attributes.find((entry) => entry.name === name)
    return found === undefined ? null : found.value
  }
  removeAttribute(name) {
    this.attributes = this.attributes.filter((entry) => entry.name !== name)
  }
  get textContent() {
    return this.childNodes.map((child) => child.textContent).join('')
  }
  set textContent(value) {
    this.childNodes = []
    if (value !== '') this.appendChild(new FakeNode('#text'))
  }
}

class TextNode extends FakeNode {
  constructor(text) {
    super('#text')
    this.text = text
  }
  get textContent() {
    return this.text
  }
}

/**
 * Parse a subset of HTML into the fake tree.
 *
 * Deliberately naive, and deliberately linear: it scans for `<` and the next
 * `>`, so no input can backtrack. It recognises tags, closing tags, and text,
 * and applies the browser's two rules that matter here — an unknown tag is still
 * an element, and an unclosed one nests.
 */
function parseFragment(html) {
  const root = new FakeNode('#fragment')
  const stack = [root]
  const source = String(html)
  let cursor = 0

  const pushText = (text) => {
    if (text !== '') stack[stack.length - 1].appendChild(new TextNode(text))
  }

  while (cursor < source.length) {
    const open = source.indexOf('<', cursor)
    if (open === -1) {
      pushText(source.slice(cursor))
      break
    }
    pushText(source.slice(cursor, open))
    const close = source.indexOf('>', open)
    if (close === -1) {
      pushText(source.slice(open))
      break
    }
    const raw = source.slice(open + 1, close)
    cursor = close + 1

    if (raw.startsWith('!') || raw.startsWith('?')) continue
    if (raw.startsWith('/')) {
      if (stack.length > 1) stack.pop()
      continue
    }

    // Tag name, then attributes.
    const space = raw.search(/\s/)
    const name = (space === -1 ? raw : raw.slice(0, space)).toLowerCase().replace(/\/$/, '')
    if (name === '') continue
    const element = new FakeNode(name)

    const attributeText = space === -1 ? '' : raw.slice(space)
    const attributePattern = /([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g
    let attribute
    while ((attribute = attributePattern.exec(attributeText)) !== null) {
      element.setAttribute(attribute[1].toLowerCase(), attribute[2] ?? attribute[3] ?? attribute[4] ?? '')
    }

    stack[stack.length - 1].appendChild(element)
    if (raw.endsWith('/')) continue
    if (!['br', 'img', 'hr', 'meta', 'link', 'input'].includes(name)) stack.push(element)
  }
  return root
}

/**
 * A preorder walker over the fake tree, matching the API the sanitiser uses.
 *
 * `nextNode()` returns the node it moved to, or `null` at the end — the DOM's
 * contract, and the one the sanitiser's `while (walker.nextNode() !== null)`
 * loop depends on. Returning a boolean here is what once made that loop spin
 * forever.
 */
function createTreeWalker(root) {
  const all = []
  const visit = (node) => {
    for (const child of node.childNodes) {
      if (child.tagName !== '#text') {
        all.push(child)
        visit(child)
      }
    }
  }
  visit(root)
  let cursor = 0
  let current = null
  return {
    nextNode() {
      if (cursor >= all.length) return null
      current = all[cursor]
      cursor += 1
      return current
    },
    get currentNode() {
      return current
    },
  }
}

globalThis.NodeFilter = { SHOW_ELEMENT: 1 }
globalThis.document = {
  createElement(tag) {
    const element = new FakeNode(tag)
    if (tag === 'template') {
      // A template's `content` is a separate fragment in the real DOM, and
      // `innerHTML` fills it rather than the template element itself.
      const content = new FakeNode('#fragment')
      element.content = content
      Object.defineProperty(element, 'innerHTML', {
        set(value) {
          const parsed = parseFragment(String(value))
          content.childNodes = parsed.childNodes
          for (const child of content.childNodes) child.parentNode = content
        },
      })
    }
    return element
  },
  createTreeWalker: (root) => createTreeWalker(root),
}
globalThis.window = {
  __ModuleLoader__: { load: ({ factory }) => { captured = factory } },
  localStorage: { getItem: () => null, setItem: () => {} },
}

let captured
const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')

/** Lift the factory body, as the parser harness does, so the real code runs. */
function factoryBody() {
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
  return body.slice(0, tail)
}

const stubRequire = () => ({ createElement: () => null, useState: (v) => [v, () => {}] })
const scope = new Function('require', `${factoryBody()}
  return { sanitizeHtml, ALLOWED_TAGS, ALLOWED_ATTRIBUTES }`)(stubRequire)

/* ------------------------------------------------------- assertions */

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

/** Serialise the sanitised fragment back to a string for assertions. */
function serialise(node) {
  if (node.tagName === '#text') return node.text ?? ''
  const attributes = node.attributes.map((entry) => ` ${entry.name}="${entry.value}"`).join('')
  const children = node.childNodes.map(serialise).join('')
  return `<${node.tagName}${attributes}>${children}</${node.tagName}>`
}

const sanitize = (html) => serialise(scope.sanitizeHtml(html, undefined))

console.log('\nSANITISER')

check('drops a script element but keeps its siblings', () => {
  const out = sanitize('<p>safe</p><script>alert(1)</script><p>after</p>')
  assert.ok(!out.includes('<script'), 'script survived')
  assert.ok(!out.includes('alert'), 'script text survived')
  assert.ok(out.includes('safe') && out.includes('after'), 'text was lost')
})

check('drops inline event handlers', () => {
  const out = sanitize('<p onclick="steal()">text</p>')
  assert.ok(!out.includes('onclick'), 'event handler survived')
  assert.ok(out.includes('text'), 'text was lost')
})

check('drops javascript: and every other href', () => {
  const out = sanitize('<a href="javascript:alert(1)">click</a>')
  assert.ok(!out.includes('javascript:'), 'javascript: URL survived')
  assert.ok(!out.includes('href'), 'href survived at all')
  assert.ok(out.includes('click'), 'link text was lost')
})

check('unwraps a disallowed element instead of deleting its text', () => {
  const out = sanitize('<font color="red">kept text</font>')
  assert.ok(!out.includes('<font'), 'font survived')
  assert.ok(out.includes('kept text'), 'text inside the font was lost')
})

check('keeps allow-listed structure', () => {
  const out = sanitize('<h2>Title</h2><p>Body <em>emphasis</em></p><blockquote>Q</blockquote>')
  assert.ok(out.includes('<h2>'))
  assert.ok(out.includes('<em>'))
  assert.ok(out.includes('<blockquote>'))
})

check('refuses a remote image and strips its src', () => {
  const out = sanitize('<img src="https://tracker.example/pixel.gif" alt="x"/>')
  assert.ok(!out.includes('https://tracker.example'), 'remote source survived')
  assert.ok(!out.includes('<img'), 'an unresolvable image was kept')
})

check('turns an in-archive image into a deferred asset reference', () => {
  const seen = []
  const out = serialise(scope.sanitizeHtml('<img src="pic.png" alt="art"/>', (src) => {
    seen.push(src)
    return 'OEBPS/pic.png'
  }))
  assert.deepEqual(seen, ['pic.png'], 'the resolver saw an unexpected reference')
  assert.ok(out.includes('data-ebr-asset="OEBPS/pic.png"'), 'asset path was not recorded')
  assert.ok(!out.includes(' src='), 'a live src survived')
})

check('strips an SVG, including anything inside it', () => {
  const out = sanitize('<svg onload="alert(1)"><script>alert(2)</script></svg>')
  assert.ok(!out.includes('<svg'), 'svg survived')
  assert.ok(!out.includes('onload'), 'onload survived')
  assert.ok(!out.includes('alert'), 'script text survived')
})

check('strips iframes and style elements', () => {
  const out = sanitize('<iframe src="https://evil"></iframe><style>*{}</style><p>ok</p>')
  assert.ok(!out.includes('<iframe'), 'iframe survived')
  assert.ok(!out.includes('<style'), 'style survived')
  assert.ok(out.includes('ok'), 'legitimate text was lost')
})

check('deletes a form with its contents', () => {
  const out = sanitize('<form action="https://evil"><input name="x"/><p>inside</p></form><p>after</p>')
  assert.ok(!out.includes('<form'), 'form survived')
  assert.ok(!out.includes('<input'), 'input survived')
  assert.ok(!out.includes('https://evil'), 'the action URL survived')
  // A form is dropped whole rather than unwrapped: its children exist to submit
  // something, and hoisting them would leave a fake form's prose in the page as
  // if it were the book's own text.
  assert.ok(out.includes('after'), 'the text after the form was lost')
})

const failed = results.filter((ok) => !ok).length
console.log(`\n${results.length - failed}/${results.length} checks passed`)
if (failed > 0) process.exitCode = 1
