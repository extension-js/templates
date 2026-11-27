import {prepareZXingModule, readBarcodes} from 'zxing-wasm/reader'
import type {PageImage} from '../types'

export interface DecodedCode {
  text: string
  preview: string
}

// zxing-wasm fetches its reader from a CDN unless locateFile says otherwise.
// The build copies the wasm into the package, and the sidebar reads that copy.
const wasmUrl = chrome.runtime.getURL('wasm/zxing_reader.wasm')

let moduleReady: Promise<unknown> | null = null

function ensureDecoder() {
  if (!moduleReady) {
    moduleReady = prepareZXingModule({
      overrides: {
        locateFile(file: string, prefix: string) {
          if (file.endsWith('.wasm')) return wasmUrl

          return prefix + file
        }
      },
      fireImmediately: true
    })
  }

  return moduleReady
}

function base64ToBytes(base64: string) {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }

  return bytes
}

function blobToDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()

    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () =>
      reject(reader.error ?? new Error('Could not read the image'))

    reader.readAsDataURL(blob)
  })
}

async function imageBytes(image: PageImage) {
  if (image.pngBase64) {
    return {
      bytes: base64ToBytes(image.pngBase64),
      preview: `data:image/png;base64,${image.pngBase64}`
    }
  }

  if (!/^(?:https?:|data:)/.test(image.src)) return null

  const response = await fetch(image.src)

  if (!response.ok) return null

  const bytes = new Uint8Array(await response.arrayBuffer())
  const mime =
    response.headers.get('content-type')?.split(';')[0] || 'image/png'
  const preview = await blobToDataUrl(new Blob([bytes], {type: mime}))

  return {bytes, preview}
}

export async function decodePageImages(images: PageImage[]) {
  await ensureDecoder()

  const found: DecodedCode[] = []

  for (const image of images) {
    const loaded = await imageBytes(image)

    if (!loaded) continue

    let results: Awaited<ReturnType<typeof readBarcodes>> = []

    try {
      results = await readBarcodes(loaded.bytes, {
        formats: ['QRCode'],
        tryHarder: true,
        maxNumberOfSymbols: 8
      })
    } catch {
      continue
    }

    for (const result of results) {
      const text = result.text.trim()

      if (!result.isValid || result.format !== 'QRCode' || !text) continue

      found.push({text, preview: loaded.preview})
    }
  }

  return found
}
