#!/usr/bin/env node

import fs from 'node:fs'
import path from 'node:path'
import {parseSync, types as t} from '@babel/core'

const ROOT = path.resolve(new URL('../..', import.meta.url).pathname)
const EXAMPLES = path.join(ROOT, 'examples')

const SKIP_DIRS = new Set(['node_modules', 'dist', 'build', '.extension'])
const SOURCE_FILE = /\.(js|jsx|mjs|ts|tsx|mts|vue|svelte)$/
const NOT_EXTENSION_CODE = /\.(spec|test|config|min)\.|\.d\.ts$/

// These answer at once in every browser, so their value is safe to read.
const SYNCHRONOUS =
  /^(i18n\.(getMessage|getUILanguage)|runtime\.(getURL|getManifest|connect|connectNative)|tabs\.connect|extension\.(getURL|getViews|getBackgroundPage)|contextMenus\.create|dom\.openOrClosedShadowRoot|.*\.hasListeners?)$/

// Firefox MV2 has none of these, so the code that calls them is Chromium code.
const CHROMIUM_ONLY = /^(action|offscreen|sidePanel)\./

const offenders = []
let templates = 0
let chromeCalls = 0

function walk(dir) {
  return fs.readdirSync(dir, {withFileTypes: true}).flatMap((entry) => {
    if (SKIP_DIRS.has(entry.name)) return []

    const full = path.join(dir, entry.name)

    return entry.isDirectory() ? walk(full) : [full]
  })
}

function targetsFirefoxMv2(manifestFile) {
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'))
  const version =
    manifest['firefox:manifest_version'] ??
    manifest['gecko:manifest_version'] ??
    manifest.manifest_version

  return version === 2
}

// "tabs.query" for chrome.tabs.query(...), nothing for any other call.
function chromeMethod(node) {
  if (!t.isCallExpression(node) && !t.isOptionalCallExpression(node)) return

  const names = []
  let callee = node.callee

  while (t.isMemberExpression(callee) || t.isOptionalMemberExpression(callee)) {
    names.unshift(callee.property.name)
    callee = callee.object
  }

  const onGlobal =
    t.isIdentifier(callee, {name: 'globalThis'}) ||
    t.isIdentifier(callee, {name: 'window'})
  const root = onGlobal ? names.shift() : callee.name

  if (root === 'chrome' && names.length > 1) return names.join('.')
}

function readsPromise(node, parent, grandparent) {
  if (t.isAwaitExpression(parent) || t.isReturnStatement(parent)) return true
  if (t.isVariableDeclarator(parent)) return true
  if (t.isArrowFunctionExpression(parent)) return parent.async

  // Promise.all([chrome.tabs.query({}), ...])
  if (t.isArrayExpression(parent)) {
    return t.isIdentifier(grandparent?.callee?.object, {name: 'Promise'})
  }

  // A call()?.catch() stops at undefined instead of throwing.
  return (
    (t.isMemberExpression(parent) || t.isOptionalMemberExpression(parent)) &&
    parent.object === node &&
    !parent.optional &&
    ['then', 'catch', 'finally'].includes(parent.property.name)
  )
}

function visit(node, ancestors, report) {
  const method = chromeMethod(node)

  if (method) {
    chromeCalls++

    const [parent, grandparent] = ancestors.filter(
      (ancestor) =>
        !t.isTSAsExpression(ancestor) &&
        !t.isTSNonNullExpression(ancestor) &&
        !t.isTSSatisfiesExpression(ancestor)
    )
    const takesCallback = t.isFunction(node.arguments.at(-1))

    if (
      !takesCallback &&
      !SYNCHRONOUS.test(method) &&
      !CHROMIUM_ONLY.test(method) &&
      readsPromise(node, parent, grandparent)
    ) {
      report(node.loc.start.line, method)
    }
  }

  for (const key of t.VISITOR_KEYS[node.type] ?? []) {
    for (const child of [node[key]].flat()) {
      if (child) visit(child, [node, ...ancestors], report)
    }
  }
}

// Blank out the markup of a component file, so line numbers still match.
function scriptOf(file) {
  const source = fs.readFileSync(file, 'utf8')
  if (!/\.(vue|svelte)$/.test(file)) return source

  let script = ''
  let end = 0

  for (const match of source.matchAll(
    /(<script\b[^>]*>)([\s\S]*?)<\/script>/g
  )) {
    const start = match.index + match[1].length

    script += source.slice(end, start).replace(/[^\n]/g, ' ') + match[2]
    end = start + match[2].length
  }

  return script
}

for (const name of fs.readdirSync(EXAMPLES)) {
  const dir = path.join(EXAMPLES, name)
  if (!fs.statSync(dir).isDirectory()) continue

  const files = walk(dir)
  const manifests = files.filter((file) =>
    /^manifest.*\.json$/.test(path.basename(file))
  )
  if (!manifests.some(targetsFirefoxMv2)) continue

  templates++

  for (const file of files) {
    const base = path.basename(file)
    if (!SOURCE_FILE.test(base) || NOT_EXTENSION_CODE.test(base)) continue

    const plugins = /\.m?ts$/.test(file)
      ? ['typescript']
      : /\.(tsx|vue|svelte)$/.test(file)
        ? ['typescript', 'jsx']
        : ['jsx']
    const ast = parseSync(scriptOf(file), {
      filename: file,
      babelrc: false,
      configFile: false,
      sourceType: 'module',
      parserOpts: {plugins, allowReturnOutsideFunction: true}
    })

    visit(ast.program, [], (line, method) => {
      offenders.push(`${path.relative(ROOT, file)}:${line}: chrome.${method}`)
    })
  }
}

// A scan that matches nothing would report every template as clean.
if (templates < 40 || chromeCalls < 100) {
  console.error(
    `assert-firefox-mv2-promises: scanned only ${templates} Firefox MV2 templates ` +
      `and ${chromeCalls} chrome.* calls, expected at least 40 and 100. ` +
      'The scan stopped matching.'
  )

  process.exit(1)
}

if (offenders.length) {
  console.error(
    `assert-firefox-mv2-promises: ${offenders.length} calls read a promise from chrome.*:\n` +
      offenders.map((line) => `  ${line}`).join('\n') +
      '\nIn Firefox Manifest V2, chrome.* takes a callback and returns undefined. ' +
      'Add `const ext = globalThis.browser ?? chrome` and call ext.* there, or pass a callback.'
  )

  process.exit(1)
}

console.log(
  `assert-firefox-mv2-promises: ${templates} Firefox MV2 templates and ${chromeCalls} chrome.* calls scanned, none read a promise from chrome.*`
)
