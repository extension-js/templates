import {
  extensionFixtures,
  resolveBuiltExtensionPath
} from '../extension-fixtures.js'
import {getDirname} from '../dirname.js'

const __dirname = getDirname(import.meta.url)
const pathToExtension = resolveBuiltExtensionPath(__dirname)
const test = extensionFixtures(pathToExtension)

const newTabUrl = (extensionId: string) =>
  `chrome-extension://${extensionId}/chrome_url_overrides/newtab.html`

const waitUntilReady = (page: import('@playwright/test').Page) =>
  page.waitForFunction(
    () => document.querySelector('#statusText')?.textContent === 'Ready',
    undefined,
    {timeout: 60000}
  )

test('should render the SQLite notes header', async ({page, extensionId}) => {
  await page.goto(newTabUrl(extensionId), {
    waitUntil: 'domcontentloaded',
    timeout: 60000
  })

  const h1 = await page.waitForSelector('h1', {
    state: 'visible',
    timeout: 60000
  })
  const textContent = await h1.textContent()
  test.expect(textContent).toMatch(/SQLite Notes/i)
})

test('should keep notes in SQLite across a reload', async ({
  page,
  extensionId
}) => {
  const remote: string[] = []
  const wasm: string[] = []

  page.on('request', (request) => {
    const url = request.url()

    if (url.startsWith('http://') || url.startsWith('https://')) {
      remote.push(url)
    }

    if (url.includes('.wasm')) wasm.push(url)
  })

  await page.goto(newTabUrl(extensionId), {
    waitUntil: 'domcontentloaded',
    timeout: 60000
  })

  await waitUntilReady(page)

  test.expect(remote).toEqual([])
  test
    .expect(wasm.some((url) => url.startsWith('chrome-extension://')))
    .toBe(true)

  test
    .expect(wasm.every((url) => url.includes('sql-wasm-browser.wasm')))
    .toBe(true)

  await test
    .expect(page.locator('#statusMeta'))
    .toContainText(/SQLite \d+\.\d+/)

  await test.expect(page.locator('#emptyState')).toHaveText('No notes yet.')

  await page.fill('#noteInput', 'Buy oat milk')
  await page.click('#addButton')

  await test.expect(page.locator('#statusText')).toHaveText('Saved')
  await test.expect(page.locator('.note__body')).toHaveText(['Buy oat milk'])

  const header = await page.evaluate(async () => {
    const stored = await chrome.storage.local.get('sqlite-notes-db')
    const encoded = stored['sqlite-notes-db']

    if (typeof encoded !== 'string') return ''

    return atob(encoded).slice(0, 15)
  })
  test.expect(header).toBe('SQLite format 3')

  await page.reload({waitUntil: 'domcontentloaded'})
  await waitUntilReady(page)

  await test.expect(page.locator('.note__body')).toHaveText(['Buy oat milk'])
  await test.expect(page.locator('#statusMeta')).toContainText('1 note')
  test.expect(remote).toEqual([])

  await page.click('.note__delete')
  await test.expect(page.locator('#statusText')).toHaveText('Saved')
  await test.expect(page.locator('#emptyState')).toHaveText('No notes yet.')

  await page.reload({waitUntil: 'domcontentloaded'})
  await waitUntilReady(page)

  await test.expect(page.locator('#emptyState')).toHaveText('No notes yet.')
  await test.expect(page.locator('.note__body')).toHaveCount(0)
  test.expect(remote).toEqual([])
})
