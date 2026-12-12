import fs from 'node:fs'
import path from 'node:path'
import {createRequire} from 'node:module'

/** @type {import('extension').FileConfig} */
// Extension.js uses a fresh profile on every run.
// Prefer that default? Remove the profile config below.
const profile = (name) => `./dist/extension-profile-${name}`

const require = createRequire(import.meta.url)
const packageDir = path.dirname(require.resolve('pdfjs-dist/package.json'))

// pdf.js loads standard fonts, cmaps, and wasm by URL. Copy them into the
// extension. The worker source is imported by the popup instead, because a
// separate module worker does not start in an extension page. quickjs-eval
// backs the PDF scripting sandbox, which the popup never loads, so it stays
// out of the package.
const COPIES = [
  {from: path.join(packageDir, 'cmaps'), to: 'cmaps'},
  {from: path.join(packageDir, 'standard_fonts'), to: 'standard_fonts'},
  {
    from: path.join(packageDir, 'wasm'),
    to: 'wasm',
    skip: /^quickjs-eval\./
  }
]

function emitFile(compilation, RawSource, name, filePath) {
  if (compilation.getAsset(name)) return

  compilation.emitAsset(name, new RawSource(fs.readFileSync(filePath)))
}

function emitCopy(compilation, RawSource, from, to, skip) {
  if (!fs.existsSync(from)) {
    throw new Error(`pdfjs-dist asset is missing: ${from}`)
  }

  if (!fs.statSync(from).isDirectory()) {
    emitFile(compilation, RawSource, to, from)

    return
  }

  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
      const full = path.join(dir, entry.name)

      if (entry.isDirectory()) {
        walk(full)
        continue
      }

      const rel = path.relative(from, full).split(path.sep).join('/')

      if (skip?.test(rel)) continue

      emitFile(compilation, RawSource, `${to}/${rel}`, full)
    }
  }

  walk(from)
}

export default {
  // The popup bundle includes pdf.js and its worker (about 1.6 MB). The
  // default page budget is 1 MiB. Wasm files in this package stay under it.
  perfBudgets: {
    page: 4 * 1024 * 1024
  },
  config(config) {
    config.plugins ??= []
    config.plugins.push({
      apply(compiler) {
        compiler.hooks.thisCompilation.tap(
          'pdfjs-packaged-assets',
          (compilation) => {
            compilation.hooks.processAssets.tap(
              {
                name: 'pdfjs-packaged-assets',
                stage:
                  compiler.webpack.Compilation.PROCESS_ASSETS_STAGE_ADDITIONAL
              },
              () => {
                const {RawSource} = compiler.webpack.sources

                for (const copy of COPIES) {
                  emitCopy(
                    compilation,
                    RawSource,
                    copy.from,
                    copy.to,
                    copy.skip
                  )
                }
              }
            )
          }
        )
      }
    })

    return config
  },
  browser: {
    chrome: {profile: profile('chrome')},
    chromium: {profile: profile('chromium')},
    edge: {profile: profile('edge')},
    firefox: {profile: profile('firefox')},
    'chromium-based': {profile: profile('chromium-based')},
    'gecko-based': {profile: profile('gecko-based')}
  }
}
