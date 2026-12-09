import fs from 'fs'
import path from 'path'
import {
  extensionFixtures,
  getSidebarPath,
  resolveBuiltExtensionPath
} from '../extension-fixtures.js'
import {getDirname} from '../dirname.js'

const __dirname = getDirname(import.meta.url)
const pathToExtension = resolveBuiltExtensionPath(__dirname)
const test = extensionFixtures(pathToExtension)

// The string lives only inside fixtures/qr.png. The page HTML does not
// contain it, so the sidebar can show it only by decoding that image.
const QR_TEXT = 'extension.js sidebar read this code'

const PAGE_HTML = `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>Codes on this page</title></head>
  <body>
    <h1>Page with a code</h1>
    <img id="qr" alt="" src="/qr-sidebar.png" width="280" height="280" />
    <img id="decoy" alt="" src="/qr-sidebar-decoy.png" width="240" height="160" />
  </body>
</html>`

test('reads a QR code on the page through the sidebar', async ({
  page,
  context,
  extensionId
}) => {
  const qr = fs.readFileSync(path.join(__dirname, 'fixtures/qr.png'))
  const decoy = fs.readFileSync(path.join(__dirname, 'fixtures/decoy.png'))

  await page.route('https://example.com/**', async (route) => {
    const url = new URL(route.request().url())

    if (url.pathname === '/qr-sidebar.png') {
      await route.fulfill({
        status: 200,
        contentType: 'image/png',
        body: qr
      })

      return
    }

    if (url.pathname === '/qr-sidebar-decoy.png') {
      await route.fulfill({
        status: 200,
        contentType: 'image/png',
        body: decoy
      })

      return
    }

    if (url.pathname === '/qr-sidebar') {
      await route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: PAGE_HTML
      })

      return
    }

    await route.continue()
  })

  await page.goto('https://example.com/qr-sidebar', {waitUntil: 'load'})
  await test
    .expect(page.locator('html'))
    .toHaveAttribute('data-extension-qr-sidebar', 'ready')

  const width = await page
    .locator('#qr')
    .evaluate((img: HTMLImageElement) => img.naturalWidth)

  test.expect(width).toBeGreaterThan(20)
  await test.expect(page.locator('body')).not.toContainText(QR_TEXT)

  const sidebar = await context.newPage()

  await sidebar.goto(getSidebarPath(extensionId))
  await test.expect(sidebar.locator('h1')).toHaveText('QR codes')

  const rescan = sidebar.getByRole('button', {name: 'Rescan'})
  const codeText = sidebar.locator('.code-text')

  await test.expect(codeText).toHaveText(QR_TEXT, {timeout: 20000})
  await test.expect(rescan).toBeEnabled()
  await rescan.click()
  await test.expect(rescan).toBeEnabled()
  await test.expect(codeText).toHaveText(QR_TEXT)

  const preview = sidebar.locator('.code .preview')

  await test.expect(preview).toHaveCount(1)
  await test.expect(preview).toBeVisible()
  await test.expect(preview).toHaveAttribute('src', /^data:image\//)
})
