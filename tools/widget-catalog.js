// Store the compact edition's immutable data as a gzip JSON catalog.
// The executable stays ordinary, inspectable, inline JS. The decoder only
// produces strings and the same literal data objects the bundle created.
import { parse } from 'acorn'
import { gzipSync } from 'node:zlib'

const unsupported = Symbol('Non-JSON initializer')
function literal(n) {
  if (!n) throw unsupported
  if (n.type === 'Literal' && !n.regex && !n.bigint) return n.value
  if (n.type === 'UnaryExpression' && n.operator === '!') return !literal(n.argument)
  if (n.type === 'UnaryExpression' && n.operator === '-') return -literal(n.argument)
  if (n.type === 'ArrayExpression') return n.elements.map(literal)
  if (n.type === 'ObjectExpression')
    return Object.fromEntries(
      n.properties.map((p) => {
        if (p.type !== 'Property' || p.computed || p.kind !== 'init') throw unsupported
        const key = p.key.type === 'Identifier' ? p.key.name : p.key.value
        if (key === '__proto__') throw unsupported
        return [key, literal(p.value)]
      }),
    )
  throw unsupported
}
export function catalog(js) {
  const root = parse(js, { ecmaVersion: 'latest' })
  const wrap = root.body[0].expression?.callee
  if (
    wrap?.type !== 'ArrowFunctionExpression' ||
    wrap.body.type !== 'BlockStatement' ||
    root.body.length !== 1
  )
    throw Error('Expected one esbuild IIFE')
  const values = [],
    strings = new Map(),
    edits = []
  let name = '$$'
  while (js.includes(name)) name += '$'
  // Only replace declarations in the bundle's outer scope. Never move a
  // mutable literal out of a constructor, loop, or per-flight initializer.
  const initializers = new Set(
    wrap.body.body
      .filter((n) => n.type === 'VariableDeclaration')
      .flatMap((n) => n.declarations.map((d) => d.init)),
  )
  function gather(n, parent) {
    if (!n?.type) return
    if (
      initializers.has(n) &&
      ['ArrayExpression', 'ObjectExpression'].includes(n.type) &&
      n.end - n.start > 22
    ) {
      try {
        const value = literal(n)
        edits.push([n, values.length])
        values.push(value)
        return
      } catch (error) {
        if (error !== unsupported) throw error
      }
    }
    if (
      n.type === 'Literal' &&
      typeof n.value === 'string' &&
      n.value.length >= 10 &&
      parent.key !== n &&
      !parent.directive
    ) {
      if (!strings.has(n.value)) {
        strings.set(n.value, values.length)
        values.push(n.value)
      }
      edits.push([n, strings.get(n.value)])
      return
    }
    for (const child of Object.values(n)) {
      if (Array.isArray(child)) for (const q of child) gather(q, n)
      else if (child?.type) gather(child, n)
    }
  }
  gather(root)
  const compressed = gzipSync(JSON.stringify(values), { level: 9 }).toString('base64')
  let cursor = 0,
    src = ''
  for (const [n, i] of edits.sort((a, b) => a[0].start - b[0].start)) {
    if (cursor > n.start) throw Error('Overlapping catalog entries')
    src += js.slice(cursor, n.start)
    if (/[\w$]/.test(js[n.start - 1])) src += ' '
    src += name + '[' + i + ']'
    cursor = n.end
  }
  // Use a local stream, never a network request or dynamic code execution.
  const output =
    '(async()=>{const ' +
    name +
    '=await new Response(new Blob([Uint8Array.from(atob("' +
    compressed +
    '"),s=>s.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream("gzip"))).json();' +
    src +
    js.slice(cursor) +
    '})()'
  parse(output, { ecmaVersion: 'latest' })
  return output
}
