import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  extensionFixtures,
  resolveBuiltExtensionPath
} from '../extension-fixtures.js'
import {getDirname} from '../dirname.js'

const __dirname = getDirname(import.meta.url)
const pathToExtension = resolveBuiltExtensionPath(__dirname)
const test = extensionFixtures(pathToExtension)
const fixtures = path.join(__dirname, 'fixtures')
const pngPath = path.join(fixtures, 'solid-red.png')
const jpegPath = path.join(fixtures, 'solid-green.jpg')

const newTabUrl = (extensionId: string) =>
  `chrome-extension://${extensionId}/chrome_url_overrides/newtab.html`

const formatBytes = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`

  const kilobytes = bytes / 1024

  if (kilobytes < 1024) return `${kilobytes.toFixed(1)} KB`

  return `${(kilobytes / 1024).toFixed(1)} MB`
}

interface WebpProof {
  codec: string
  wasmUrl: string
  mime: string
  width: number
  height: number
  beforeBytes: number
  afterBytes: number
  magic: string
  format: string
  chunk: string
}

interface Sample {
  width: number
  height: number
  pixel: number[]
}

const readProof = () => {
  const proof = (globalThis as {__webpProof?: WebpProof}).__webpProof

  return {
    isWorker:
      Object.prototype.toString.call(self) ===
      '[object DedicatedWorkerGlobalScope]',
    hasDocument: typeof document !== 'undefined',
    href: self.location.href,
    proof
  }
}

const samplePreview = (img: HTMLImageElement): Sample | null => {
  const canvas = document.createElement('canvas')

  canvas.width = img.naturalWidth
  canvas.height = img.naturalHeight

  const context = canvas.getContext('2d')

  if (!context || img.naturalWidth === 0) return null

  context.drawImage(img, 0, 0)

  const pixel = context.getImageData(
    Math.floor(img.naturalWidth / 2),
    Math.floor(img.naturalHeight / 2),
    1,
    1
  ).data

  return {
    width: img.naturalWidth,
    height: img.naturalHeight,
    pixel: [pixel[0], pixel[1], pixel[2], pixel[3]]
  }
}

test('encodes a real PNG and JPEG to WebP in a worker', async ({
  page,
  extensionId
}) => {
  test.setTimeout(90_000)

  const remote: string[] = []

  page.on('request', (request) => {
    const url = request.url()

    if (url.startsWith('http://') || url.startsWith('https://'))
      {remote.push(url)}
  })

  await page.goto(newTabUrl(extensionId), {
    waitUntil: 'domcontentloaded',
    timeout: 60000
  })

  await test.expect(page.locator('h1')).toHaveText('WebP Converter')
  await test.expect(page.locator('#sizeBefore')).toHaveText('—')
  await test.expect(page.locator('#sizeAfter')).toHaveText('—')
  await test.expect(page.locator('#saveButton')).toBeDisabled()
  await test.expect(page.locator('#preview')).toBeHidden()

  const workerPromise = page.waitForEvent('worker')

  await page.locator('#fileInput').setInputFiles(pngPath)

  const worker = await workerPromise

  await test.expect(page.locator('#statusText')).toHaveText('Done', {
    timeout: 60000
  })

  const pngFacts = await worker.evaluate(readProof)
  const pngBytes = fs.statSync(pngPath).size

  test.expect(pngFacts.isWorker).toBe(true)
  test.expect(pngFacts.hasDocument).toBe(false)
  test.expect(pngFacts.href).toContain(`chrome-extension://${extensionId}`)
  test.expect(pngFacts.href).not.toBe(page.url())
  test.expect(worker.url()).not.toBe(page.url())
  test.expect(pngFacts.proof?.codec).toBe('@jsquash/webp')
  test.expect(pngFacts.proof?.mime).toBe('image/png')
  test.expect(pngFacts.proof?.magic).toBe('RIFF')
  test.expect(pngFacts.proof?.format).toBe('WEBP')
  test.expect(pngFacts.proof?.chunk).toMatch(/^VP8/)
  test.expect(pngFacts.proof?.width).toBe(48)
  test.expect(pngFacts.proof?.height).toBe(32)
  test.expect(pngFacts.proof?.beforeBytes).toBe(pngBytes)
  test.expect(pngFacts.proof?.afterBytes).toBeGreaterThan(16)
  test
    .expect(pngFacts.proof?.wasmUrl)
    .toContain(`chrome-extension://${extensionId}/`)

  test.expect(pngFacts.proof?.wasmUrl).toMatch(/webp_enc(_simd)?\.wasm$/)

  const leaked = await page.evaluate(
    () => (globalThis as {__webpProof?: unknown}).__webpProof
  )

  test.expect(leaked).toBeUndefined()
  test.expect(remote).toEqual([])

  await test
    .expect(page.locator('#sizeBefore'))
    .toHaveText(formatBytes(pngBytes))

  await test
    .expect(page.locator('#sizeBefore'))
    .toHaveAttribute('data-bytes', String(pngBytes))

  await test
    .expect(page.locator('#sizeAfter'))
    .toHaveAttribute('data-bytes', String(pngFacts.proof?.afterBytes))

  await test.expect(page.locator('#statusMeta')).toContainText('48×32')
  await test.expect(page.locator('#statusMeta')).toContainText('solid-red.png')
  await test.expect(page.locator('#saveButton')).toBeEnabled()

  const pngSample = await page.locator('#preview').evaluate(samplePreview)

  test.expect(pngSample?.width).toBe(48)
  test.expect(pngSample?.height).toBe(32)
  test.expect(pngSample?.pixel[0]).toBeGreaterThan(240)
  test.expect(pngSample?.pixel[1]).toBeLessThan(20)
  test.expect(pngSample?.pixel[2]).toBeLessThan(20)
  test.expect(pngSample?.pixel[3]).toBe(255)

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#saveButton').click()
  ])
  const savedPath = path.join(os.tmpdir(), `webp-spec-${process.pid}.webp`)

  await download.saveAs(savedPath)

  try {
    const saved = fs.readFileSync(savedPath)

    test.expect(download.suggestedFilename()).toBe('solid-red.webp')
    test.expect(saved.subarray(0, 4).toString('ascii')).toBe('RIFF')
    test.expect(saved.subarray(8, 12).toString('ascii')).toBe('WEBP')
    test.expect(saved.byteLength).toBe(pngFacts.proof?.afterBytes)
  } finally {
    fs.rmSync(savedPath, {force: true})
  }

  await page.locator('#fileInput').setInputFiles(jpegPath)
  await test.expect(page.locator('#statusText')).toHaveText('Done', {
    timeout: 60000
  })

  const jpegFacts = await worker.evaluate(readProof)
  const jpegBytes = fs.statSync(jpegPath).size

  test.expect(jpegFacts.isWorker).toBe(true)
  test.expect(jpegFacts.proof?.codec).toBe('@jsquash/webp')
  test.expect(jpegFacts.proof?.mime).toBe('image/jpeg')
  test.expect(jpegFacts.proof?.magic).toBe('RIFF')
  test.expect(jpegFacts.proof?.format).toBe('WEBP')
  test.expect(jpegFacts.proof?.width).toBe(48)
  test.expect(jpegFacts.proof?.height).toBe(32)
  test.expect(jpegFacts.proof?.beforeBytes).toBe(jpegBytes)
  test.expect(jpegFacts.proof?.wasmUrl).toBe(pngFacts.proof?.wasmUrl)
  test.expect(remote).toEqual([])

  await test
    .expect(page.locator('#sizeBefore'))
    .toHaveAttribute('data-bytes', String(jpegBytes))

  await test
    .expect(page.locator('#sizeBefore'))
    .toHaveText(formatBytes(jpegBytes))

  await test
    .expect(page.locator('#statusMeta'))
    .toContainText('solid-green.jpg')

  const jpegSample = await page.locator('#preview').evaluate(samplePreview)

  test.expect(jpegSample?.width).toBe(48)
  test.expect(jpegSample?.height).toBe(32)
  test.expect(jpegSample?.pixel[1]).toBeGreaterThan(180)
  test.expect(jpegSample?.pixel[1]).toBeGreaterThan(jpegSample?.pixel[0] ?? 255)
  test.expect(jpegSample?.pixel[1]).toBeGreaterThan(jpegSample?.pixel[2] ?? 255)
  test.expect(jpegSample?.pixel[3]).toBe(255)
})
