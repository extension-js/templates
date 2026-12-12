[powered-image]: https://img.shields.io/badge/Powered%20by-Extension.js-0065e6
[powered-url]: https://extension.js.org

![Powered by Extension.js][powered-image]

# PDF Links Popup

> Lists the PDF links on the page you are looking at and shows a thumbnail of the first page.

![screenshot](./screenshot.png)

**What you'll see**: A toolbar popup listing each PDF linked from the page, and a thumbnail of the first page of the one you pick.

**How it works**: The manifest registers a toolbar popup (`chromium:action` / `firefox:browser_action`) that loads a TypeScript page bundled from `src/action/`. A content script on the page collects its PDF links and hands them to the popup when the popup asks. The popup draws the first page of the link you pick.

Draws the page with [pdfjs-dist](https://www.npmjs.com/package/pdfjs-dist). The library and its worker ship inside the extension, so opening a thumbnail does not fetch code from a CDN. Choose Refresh after the page changes.

## Try it locally

```bash
npx extension@latest create my-action-typescript-pdf --template action-typescript-pdf
cd my-action-typescript-pdf
npm install
npm run dev
```

A fresh browser window opens with the extension already loaded.

## Project layout

```
src/
├── action/
│   ├── index.html
│   ├── pdf-worker.d.ts
│   ├── render-pdf.ts
│   ├── scripts.ts
│   └── styles.css
├── content/
│   └── scripts.ts
├── images/
│   ├── icon-128.png
│   ├── icon-16.png
│   ├── icon-32.png
│   ├── icon-48.png
│   ├── icon-64.png
│   └── icon.png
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
