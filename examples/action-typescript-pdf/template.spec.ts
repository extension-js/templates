import fs from 'fs'
import path from 'path'
import type {Page} from '@playwright/test'
import {
  extensionFixtures,
  resolveBuiltExtensionPath
} from '../extension-fixtures.js'
import {getDirname} from '../dirname.js'

const __dirname = getDirname(import.meta.url)
const pathToExtension = resolveBuiltExtensionPath(__dirname)
const test = extensionFixtures(pathToExtension)

// The colors live only in the PDF bytes. Page 1 of fixtures/crimson.pdf paints
// rgb(220, 20, 60). Page 2 paints rgb(40, 180, 70). fixtures/blue.pdf paints
// rgb(30, 90, 220) on its only page. The HTML does not contain those values,
// so the popup can show them only by rendering the file the link points at.
const CRIMSON = [220, 20, 60]
const GREEN = [40, 180, 70]
const BLUE = [30, 90, 220]

const PAGE_HTML = `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>Reports on this page</title></head>
  <body>
    <h1>Reports on this page</h1>
    <p>Two files and a note.</p>
    <ul>
      <li><a id="crimson" href="/reports/crimson.pdf">Crimson square</a></li>
      <li><a id="blue" href="/reports/blue.pdf">Blue square</a></li>
      <li><a id="note" href="/reports/notes.txt">Field notes</a></li>
    </ul>
  </body>
</html>`

function maxDelta(actual: number[], expected: number[]) {
  return Math.max(
    Math.abs(actual[0] - expected[0]),
    Math.abs(actual[1] - expected[1]),
    Math.abs(actual[2] - expected[2])
  )
}

async function sample(popup: Page) {
  return popup.locator('#thumbnail').evaluate((canvas: HTMLCanvasElement) => {
    const context = canvas.getContext('2d')

    if (!context) return null

    const read = (x: number, y: number) => {
      const pixel = context.getImageData(x, y, 1, 1).data

      return [pixel[0], pixel[1], pixel[2], pixel[3]]
    }

    return {
      width: canvas.width,
      height: canvas.height,
      page: canvas.dataset.page ?? '',
      pages: canvas.dataset.pages ?? '',
      url: canvas.dataset.url ?? '',
      center: read(Math.floor(canvas.width / 2), Math.floor(canvas.height / 2)),
      corner: read(1, 1)
    }
  })
}

function allowedRequest(url: string) {
  if (url.startsWith('blob:') || url.startsWith('data:')) return true
  if (url.startsWith('chrome-extension:')) return true

  try {
    return new URL(url).hostname === 'example.com'
  } catch {
    return false
  }
}

const NO_LINKS = 'There are no links to read.'

// Clicking the refresh button would focus the popup tab and make it the
// active tab. The harness is allowed to read another web tab in that case.
// Evaluating the click leaves the chrome:// page or blank tab active.
async function refreshWithoutFocus(popup: Page) {
  const result = await popup.evaluate(() => {
    const button = document.querySelector('#refresh')

    if (!(button instanceof HTMLButtonElement)) return 'missing'

    // button.click() focuses this tab and makes it the active tab.
    button.dispatchEvent(
      new MouseEvent('click', {bubbles: true, cancelable: true})
    )

    return 'clicked'
  })

  test.expect(result).toBe('clicked')
}

async function activeTabUrl(popup: Page) {
  return popup.evaluate(
    () =>
      new Promise<string>((resolve) => {
        chrome.tabs.query({active: true, currentWindow: true}, (tabs) => {
          resolve(tabs[0]?.url ?? '')
        })
      })
  )
}

async function popupListing(popup: Page) {
  const state =
    (await popup.locator('#status').getAttribute('data-status')) ?? ''
  const text = ((await popup.locator('#status').textContent()) ?? '').trim()
  const count = await popup.locator('#links button').count()
  const previewHidden = await popup.locator('#preview').isHidden()

  return `${state}|${text}|${count}|${previewHidden ? 'hidden' : 'shown'}`
}

test.setTimeout(90_000)

test('renders the first page of a linked PDF through the popup', async ({
  page,
  context,
  extensionId
}) => {
  const crimsonPdf = fs.readFileSync(
    path.join(__dirname, 'fixtures/crimson.pdf')
  )
  const bluePdf = fs.readFileSync(path.join(__dirname, 'fixtures/blue.pdf'))
  const requests: string[] = []
  const errors: string[] = []

  await context.route('https://example.com/**', async (route) => {
    const url = new URL(route.request().url())

    if (url.pathname === '/reports/crimson.pdf') {
      await route.fulfill({
        status: 200,
        contentType: 'application/pdf',
        body: crimsonPdf
      })

      return
    }

    if (url.pathname === '/reports/blue.pdf') {
      await route.fulfill({
        status: 200,
        contentType: 'application/pdf',
        body: bluePdf
      })

      return
    }

    if (url.pathname === '/reports/notes.txt') {
      await route.fulfill({
        status: 200,
        contentType: 'text/plain; charset=utf-8',
        body: 'A note, not a PDF.'
      })

      return
    }

    if (url.pathname === '/reports') {
      await route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: PAGE_HTML
      })

      return
    }

    await route.fulfill({status: 404, body: 'not found'})
  })

  await page.goto('https://example.com/reports', {waitUntil: 'load'})
  await test
    .expect(page.locator('html'))
    .toHaveAttribute('data-extension-pdf-popup', 'ready')

  await test.expect(page.locator('body')).not.toContainText('220')
  await test.expect(page.locator('#crimson')).toBeVisible()

  const popupJs = fs.readFileSync(
    path.join(pathToExtension, 'action/index.js'),
    'utf8'
  )

  test.expect(popupJs).toContain('WorkerMessageHandler')
  test.expect(popupJs.length).toBeGreaterThan(500_000)
  test.expect(popupJs).not.toContain('unpkg.com')
  test.expect(popupJs).not.toContain('cdnjs.cloudflare.com')

  for (const asset of [
    'wasm/openjpeg.wasm',
    'cmaps/78-EUC-H.bcmap',
    'standard_fonts/LiberationSans-Regular.ttf'
  ]) {
    test
      .expect(fs.existsSync(path.join(pathToExtension, asset)), asset)
      .toBe(true)
  }

  const popup = await context.newPage()

  popup.on('request', (request) => {
    requests.push(request.url())
  })

  popup.on('pageerror', (error) => {
    errors.push(error.message)
  })

  popup.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })

  await popup.goto(`chrome-extension://${extensionId}/action/index.html`, {
    waitUntil: 'domcontentloaded'
  })

  const crimson = popup.getByRole('button', {name: 'Crimson square'})
  const blue = popup.getByRole('button', {name: 'Blue square'})
  const failure = () => errors.join('\n') || 'no popup error'

  await test.expect(crimson, failure()).toBeVisible({timeout: 15000})
  await test.expect(blue).toBeVisible()
  await test
    .expect(popup.getByRole('button', {name: 'Field notes'}))
    .toHaveCount(0)

  await test
    .expect(popup.locator('#status'))
    .toHaveAttribute('data-status', 'ready')

  await test.expect(popup.locator('#preview')).toBeHidden()

  await crimson.click()
  await test.expect
    .poll(
      async () => {
        const state = await popup.locator('#status').getAttribute('data-status')
        const text = (await popup.locator('#status').textContent()) ?? ''

        return `${state}: ${text} :: ${errors.join(' | ')}`
      },
      {timeout: 20000}
    )
    .toMatch(/^done:/)

  await test.expect(popup.locator('#preview')).toBeVisible()

  const first = await sample(popup)

  test.expect(first, failure()).not.toBeNull()
  test.expect(first!.width).toBeGreaterThan(50)
  test.expect(first!.height).toBeGreaterThan(50)
  test.expect(first!.page).toBe('1')
  test.expect(first!.pages).toBe('2')
  test.expect(first!.url).toContain('/reports/crimson.pdf')
  test.expect(first!.center[3]).toBeGreaterThan(250)
  test
    .expect(maxDelta(first!.center, CRIMSON), first!.center.join(','))
    .toBeLessThanOrEqual(12)

  test
    .expect(maxDelta(first!.corner, CRIMSON), first!.corner.join(','))
    .toBeGreaterThan(40)

  test
    .expect(maxDelta(first!.center, GREEN), first!.center.join(','))
    .toBeGreaterThan(40)

  await test.expect(popup.locator('#caption')).toHaveText('Page 1 of 2')
  await test
    .expect(popup.locator('#status'))
    .toHaveText('First page of Crimson square.')

  await blue.click()
  await test.expect
    .poll(async () => (await sample(popup))?.pages, {
      timeout: 20000,
      message: failure()
    })
    .toBe('1')

  const second = await sample(popup)

  test.expect(second, failure()).not.toBeNull()
  test.expect(second!.page).toBe('1')
  test.expect(second!.url).toContain('/reports/blue.pdf')
  test.expect(second!.center[3]).toBeGreaterThan(250)
  test
    .expect(maxDelta(second!.center, BLUE), second!.center.join(','))
    .toBeLessThanOrEqual(12)

  test
    .expect(maxDelta(second!.center, CRIMSON), second!.center.join(','))
    .toBeGreaterThan(40)

  await test.expect(popup.locator('#caption')).toHaveText('Page 1 of 1')

  const blocked = requests.filter((url) => !allowedRequest(url))

  test.expect(blocked, blocked.join('\n')).toEqual([])
  test
    .expect(requests.some((url) => url.includes('/reports/crimson.pdf')))
    .toBe(true)

  test
    .expect(requests.some((url) => url.includes('/reports/blue.pdf')))
    .toBe(true)

  // The reports tab still has both PDFs. The active tab is one the content
  // script cannot run on, so the popup must not keep listing that other tab.
  await test.expect(page.locator('#crimson')).toBeVisible()

  const chromePage = await context.newPage()

  await chromePage.goto('chrome://version', {waitUntil: 'domcontentloaded'})
  await test.expect.poll(() => activeTabUrl(popup)).toMatch(/^chrome:\/\//)
  await refreshWithoutFocus(popup)
  await test.expect.poll(() => activeTabUrl(popup)).toMatch(/^chrome:\/\//)
  await test.expect
    .poll(() => popupListing(popup), {timeout: 15000})
    .toBe(`empty|${NO_LINKS}|0|hidden`)

  const blank = await context.newPage()

  await test.expect(blank).toHaveURL('about:blank')
  await test.expect.poll(() => activeTabUrl(popup)).toBe('about:blank')
  await refreshWithoutFocus(popup)
  await test.expect.poll(() => activeTabUrl(popup)).toBe('about:blank')
  await test.expect
    .poll(() => popupListing(popup), {timeout: 15000})
    .toBe(`empty|${NO_LINKS}|0|hidden`)

  await page.bringToFront()
  await test.expect
    .poll(() => activeTabUrl(popup))
    .toMatch(/^https:\/\/example\.com\/reports/)

  await refreshWithoutFocus(popup)
  await test
    .expect(popup.getByRole('button', {name: 'Crimson square'}))
    .toBeVisible()

  await test.expect(popup.locator('#links button')).toHaveCount(2)
  await test
    .expect(popup.locator('#status'))
    .toHaveAttribute('data-status', 'ready')

  await test.expect(popup.locator('#preview')).toBeHidden()
})
