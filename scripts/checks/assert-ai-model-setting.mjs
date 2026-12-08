#!/usr/bin/env node

import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(new URL('../..', import.meta.url).pathname)
const EXAMPLES = path.join(ROOT, 'examples')

// A provider retires models, and a template that names a retired one answers
// its first message with an API error. So each AI template keeps the model in
// one named constant, tells the owner where it is, and names it when refused.
const DECLARED = /^const DEFAULT_MODEL = '([^']+)'$/m
const INLINE_MODEL = /\bmodel:\s*['"`]/
const offenders = []
const templates = fs
  .readdirSync(EXAMPLES, {withFileTypes: true})
  .filter((entry) => entry.isDirectory() && entry.name.startsWith('ai-'))
  .map((entry) => entry.name)

for (const name of templates) {
  const clientPath = path.join(EXAMPLES, name, 'src', 'lib', 'client.ts')
  const readmePath = path.join(EXAMPLES, name, 'README.md')

  if (!fs.existsSync(clientPath)) {
    offenders.push(`${name}: no src/lib/client.ts to read the model from`)

    continue
  }

  const client = fs.readFileSync(clientPath, 'utf8')
  const readme = fs.readFileSync(readmePath, 'utf8')

  if (!DECLARED.test(client)) {
    offenders.push(`${name}: src/lib/client.ts declares no DEFAULT_MODEL`)
  }

  if (INLINE_MODEL.test(client)) {
    offenders.push(
      `${name}: src/lib/client.ts names a model inline, use DEFAULT_MODEL`
    )
  }

  if (!/refused the model "\$\{DEFAULT_MODEL\}"/.test(client)) {
    offenders.push(
      `${name}: a refused model is not reported with the DEFAULT_MODEL it names`
    )
  }

  if (!readme.includes('`DEFAULT_MODEL` in `src/lib/client.ts`')) {
    offenders.push(`${name}: README.md does not say where the model is set`)
  }
}

// A walk that matches nothing would report every template as clean.
if (templates.length === 0) {
  console.error('assert-ai-model-setting: found no ai-* template to check')
  process.exit(1)
}

if (offenders.length > 0) {
  console.error(
    `assert-ai-model-setting: ${offenders.length} problem(s):\n` +
      offenders.map((line) => `  - ${line}`).join('\n')
  )

  process.exit(1)
}

console.log(
  `assert-ai-model-setting: ${templates.length} AI templates keep the model in DEFAULT_MODEL and name it when refused`
)
