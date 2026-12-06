#!/usr/bin/env node

import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(new URL('../..', import.meta.url).pathname)
const EXAMPLES = path.join(ROOT, 'examples')

const SKIP_DIRS = new Set(['node_modules', 'dist', 'build', '.extension'])
const KEY = 'data_collection_permissions'

const offenders = []
let manifests = 0

// The owner declares what the extension collects to Mozilla, so a template
// ships no declaration. A default one gets copied into every new project.
function findKey(value, trail) {
  if (!value || typeof value !== 'object') return []

  const hits = []

  for (const [key, child] of Object.entries(value)) {
    const next = [...trail, key]

    if (key === KEY) hits.push(next.join('.'))

    hits.push(...findKey(child, next))
  }

  return hits
}

// Monorepo templates keep the manifest under packages/<name>, and a browser
// can carry its own manifest file, so walk every folder.
function walk(dir) {
  for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
    if (SKIP_DIRS.has(entry.name)) continue

    const full = path.join(dir, entry.name)

    if (entry.isDirectory()) {
      walk(full)

      continue
    }

    if (!/^manifest.*\.json$/.test(entry.name)) continue

    manifests++
    const manifest = JSON.parse(fs.readFileSync(full, 'utf8'))

    for (const hit of findKey(manifest, [])) {
      offenders.push(`${path.relative(ROOT, full)}: ${hit}`)
    }
  }
}

walk(EXAMPLES)

// A walk that matches nothing would report every template as clean.
if (manifests < 40) {
  console.error(
    `assert-no-data-declaration: scanned only ${manifests} manifests, ` +
      'expected at least 40. The scan stopped matching.'
  )

  process.exit(1)
}

if (offenders.length) {
  console.error(
    `assert-no-data-declaration: ${offenders.length} template manifests declare ${KEY}:\n` +
      offenders.map((line) => `  ${line}`).join('\n') +
      '\nRemove the key and keep the rest of browser_specific_settings. ' +
      'Templates ship no data declaration: the owner declares it to Mozilla.'
  )

  process.exit(1)
}

console.log(
  `assert-no-data-declaration: ${manifests} manifests scanned, none declare ${KEY}`
)
