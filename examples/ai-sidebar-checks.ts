import {expect, type BrowserContext, type Page} from '@playwright/test'

// The four AI sidebars share one contract: the page reaches the provider only
// while "Include this page" is checked. The provider is stubbed, so no key is
// real and no request leaves the machine.
export async function checkPageIsOptIn({
  context,
  page,
  sidebarUrl,
  apiUrl
}: {
  context: BrowserContext
  page: Page
  sidebarUrl: string
  apiUrl: string
}) {
  const requests: string[] = []

  await context.route(apiUrl, async (route) => {
    requests.push(route.request().postData() ?? '')
    await route.fulfill({json: {choices: [], content: [], candidates: []}})
  })

  await context.route('https://page.test/**', (route) => {
    const name = new URL(route.request().url()).pathname.slice(1)

    return route.fulfill({
      contentType: 'text/html',
      body: `<title>Title ${name}</title><p>Secret ${name}</p>`
    })
  })

  await page.goto('https://page.test/one')
  await expect(page.locator('[data-extension-root]')).toBeAttached()

  // The sidebar runs in a tab here, as it does on Safari.
  const sidebar = await context.newPage()
  await sidebar.goto(sidebarUrl)
  await sidebar.locator('input[type="password"]').fill('not-a-real-key')
  await sidebar.keyboard.press('Enter')

  const toggle = sidebar.getByRole('checkbox', {name: 'Include this page'})
  const status = sidebar.getByRole('status')

  const send = async (text: string) => {
    const count = requests.length
    await sidebar.getByRole('textbox').fill(text)
    await sidebar.keyboard.press('Enter')
    await expect.poll(() => requests.length).toBe(count + 1)
    await expect(sidebar.getByRole('textbox')).toBeEnabled()
    expect(requests[count]).toContain(text)

    return requests[count]
  }

  const pageData = /page\.test|Title |Secret /

  await expect(toggle).not.toBeChecked()
  expect(await send('off at first')).not.toMatch(pageData)

  await toggle.press('Space')
  await expect(toggle).toBeChecked()
  await expect(status).toHaveText('Title one')
  const included = await send('on')
  expect(included).toContain('https://page.test/one')
  expect(included).toContain('Title one')
  expect(included).toContain('Secret one')

  // Another URL in the same tab.
  await page.goto('https://page.test/two')
  await expect(toggle).not.toBeChecked()
  await expect(status).toBeEmpty()
  expect(await send('off after a navigation')).not.toMatch(pageData)

  // Another tab.
  await toggle.press('Space')
  await expect(status).toHaveText('Title two')
  const other = await context.newPage()
  await other.goto('https://page.test/three')
  await expect(toggle).not.toBeChecked()
  expect(await send('off after a tab switch')).not.toMatch(pageData)
}
