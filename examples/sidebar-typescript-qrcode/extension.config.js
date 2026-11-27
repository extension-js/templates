import fs from 'node:fs'
import {createRequire} from 'node:module'

/** @type {import('extension').FileConfig} */
// Extension.js uses a fresh profile on every run.
// Prefer that default? Remove the profile config below.
const profile = (name) => `./dist/extension-profile-${name}`

const require = createRequire(import.meta.url)
// The package exports the reader wasm. Copy it to a stable name the sidebar
// fetches with chrome.runtime.getURL. zxing-wasm would otherwise load it
// from a CDN, and an Emscripten wasm must not be instantiated by the bundler.
const wasmPath = () => require.resolve('zxing-wasm/reader/zxing_reader.wasm')

export default {
  // zxing_reader.wasm is about 930 KiB, under the default 1 MiB runtime
  // budget, so this config does not raise perfBudgets. The copy below puts
  // that file at wasm/zxing_reader.wasm for the sidebar to fetch.
  config(config) {
    config.plugins ??= []
    config.plugins.push({
      apply(compiler) {
        compiler.hooks.thisCompilation.tap(
          'zxing-reader-wasm',
          (compilation) => {
            compilation.hooks.processAssets.tap(
              {
                name: 'zxing-reader-wasm',
                stage:
                  compiler.webpack.Compilation.PROCESS_ASSETS_STAGE_ADDITIONAL
              },
              () => {
                const name = 'wasm/zxing_reader.wasm'

                if (compilation.getAsset(name)) return

                const {RawSource} = compiler.webpack.sources

                compilation.emitAsset(
                  name,
                  new RawSource(fs.readFileSync(wasmPath()))
                )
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
