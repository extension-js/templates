[powered-image]: https://img.shields.io/badge/Powered%20by-Extension.js-0065e6
[powered-url]: https://extension.js.org

![Powered by Extension.js][powered-image]

# WebP Converter New Tab

> Replaces your new tab page with a converter that turns a PNG or JPEG into WebP.

![screenshot](./screenshot.png)

**What you'll see**: A new tab page where you drop a PNG or JPEG, see its size before and after, and save the WebP.

**How it works**: The manifest overrides the new-tab page and loads a TypeScript entry bundled from `src/newtab/`.

Encodes a PNG or JPEG with [@jsquash/webp](https://www.npmjs.com/package/@jsquash/webp) (libwebp compiled to WebAssembly) inside a Web Worker, so the new tab stays responsive. The page shows the size before and after and lets you save the WebP. The codec is bundled into the extension.

## Try it locally

```bash
npx extension@latest create my-newtab-typescript-webp --template newtab-typescript-webp
cd my-newtab-typescript-webp
npm install
npm run dev
```

A fresh browser window opens with the extension already loaded.

## Project layout

```
src/
├── images/
│   └── icon.png
├── newtab/
│   ├── encode.worker.ts
│   ├── index.html
│   ├── scripts.ts
│   └── styles.css
├── background.js
├── manifest.json
└── strip-webp-glue.cjs
```

## Commands

Cloned this repo instead? The examples ship without npm scripts, so run Extension.js directly from the example directory. Run `npm install` first when the example declares dependencies.

### dev

Run the extension in development mode. Target a browser with `--browser`:

```bash
npx extension@latest dev .                  # Chromium (default)
npx extension@latest dev . --browser=chrome
npx extension@latest dev . --browser=edge
npx extension@latest dev . --browser=firefox
```

### build

Build for production:

```bash
npx extension@latest build .                # Chromium (default)
npx extension@latest build . --browser=firefox
npx extension@latest build . --browser=edge
```

### preview

Preview the production build with the bundled browser:

```bash
npx extension@latest preview .
```

## Tests

This template ships an end-to-end check (`template.spec.ts`) validated by the examples-repo CI on every commit.

## Learn more

- [Extension.js docs](https://extension.js.org)
- [Templates index](https://extension.js.org/docs/getting-started/templates)
- [GitHub: extension-js/extension.js](https://github.com/extension-js/extension.js)
