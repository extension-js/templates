import path from 'path'
import {
  extensionFixtures,
  getSidebarPath,
  resolveBuiltExtensionPath
} from '../extension-fixtures.js'
import {checkPageIsOptIn} from '../ai-sidebar-checks.js'
import {getDirname} from '../dirname.js'

const __dirname = getDirname(import.meta.url)
const pathToExtension = resolveBuiltExtensionPath(__dirname)
const test = extensionFixtures(pathToExtension)

test('sidebar page renders', async ({page, extensionId}) => {
  await page.goto(getSidebarPath(extensionId))
  const root = await page.locator('body').first()
  await test.expect(root).toBeVisible()
})

test('sends the page only while the user includes it', async ({
  context,
  page,
  extensionId
}) => {
  await checkPageIsOptIn({
    context,
    page,
    sidebarUrl: getSidebarPath(extensionId),
    apiUrl: 'https://generativelanguage.googleapis.com/**'
  })
})
