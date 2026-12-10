import {fileURLToPath} from 'node:url'

/** @type {import('extension').FileConfig} */
// Extension.js uses a fresh profile on every run.
// Prefer that default? Remove the profile config below.
const profile = (name) => `./dist/extension-profile-${name}`

const glueLoader = fileURLToPath(
  new URL('./src/strip-webp-glue.cjs', import.meta.url)
)

export default {
  // The codec glue names its wasm with new URL(). Treat those files as
  // assets, under stable wasm/ names, so the worker can fetch the one that
  // matches the browser. They are Emscripten binaries, so the bundler must
  // not instantiate them. Eager dynamic imports keep the glue inside the
  // worker chunk instead of asking the worker to load another file.
  config(config) {
    config.module ??= {}
    config.module.rules ??= []
    config.module.rules.unshift(
      {
        test: /[/\\]webp_enc(?:_simd)?\.js$/,
        enforce: 'pre',
        use: [glueLoader]
      },
      {
        test: /\.wasm$/,
        type: 'asset/resource',
        generator: {
          filename: 'wasm/[name][ext]'
        }
      }
    )

    config.module.parser ??= {}
    config.module.parser.javascript ??= {}
    config.module.parser.javascript.dynamicImportMode = 'eager'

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
