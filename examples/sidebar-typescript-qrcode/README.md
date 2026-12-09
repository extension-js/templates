[powered-image]: https://img.shields.io/badge/Powered%20by-Extension.js-0971fe
[powered-url]: https://extension.js.org

![Powered by Extension.js][powered-image]

# QR Code Sidebar Example

> Reads the QR codes on the page you are looking at and lists what each one says.

![screenshot](./screenshot.png)

**What you'll see**: A side panel listing each QR code on the page, with a small preview and the text the code contains.

**How it works**: The manifest registers a side panel (`chromium:side_panel` / `firefox:sidebar_action`) that loads a TypeScript page bundled from `src/sidebar/`. A content script on the page collects its images and hands them to the sidebar when the panel asks. The sidebar decodes each image and lists the text next to a preview.

Decodes with [zxing-wasm](https://www.npmjs.com/package/zxing-wasm) (ZXing C++ compiled to WebAssembly). The reader wasm is bundled into the extension, so a scan does not download a codec. Choose Rescan after the page changes.

## Try it locally

```bash
npx extension@latest create my-sidebar-typescript-qrcode --template sidebar-typescript-qrcode
cd my-sidebar-typescript-qrcode
npm install
npm run dev
```

A fresh browser window opens with the extension already loaded.

## Project layout

```
src/
├── content/
│   └── scripts.ts
├── images/
│   ├── icon-128.png
│   ├── icon-16.png
│   ├── icon-32.png
│   ├── icon-48.png
│   ├── icon-64.png
│   └── icon.png
├── sidebar/
│   ├── decode.ts
│   ├── index.html
│   ├── scripts.ts
│   └── styles.css
├── background.ts
├── chrome-call.ts
├── manifest.json
└── types.ts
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
