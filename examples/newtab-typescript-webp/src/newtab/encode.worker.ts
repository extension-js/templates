import encode, {init} from '@jsquash/webp/encode'
import {simd} from 'wasm-feature-detect'

const QUALITY = 75

interface WasmUrls {
  simd: string
  baseline: string
}

interface EncodeJob {
  id: number
  bytes: ArrayBuffer
  mime: string
  wasm: WasmUrls
}

interface WebpProof {
  codec: '@jsquash/webp'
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

const scope = globalThis as typeof globalThis & {
  __webpProof?: WebpProof
}

let codecReady: Promise<string> | null = null

const ascii = (bytes: Uint8Array, start: number, length: number) =>
  String.fromCharCode(...bytes.subarray(start, start + length))

const loadCodec = (wasm: WasmUrls) => {
  if (codecReady) return codecReady

  codecReady = (async () => {
    try {
      const useSimd = await simd()
      const wasmUrl = useSimd ? wasm.simd : wasm.baseline
      const response = await fetch(wasmUrl)

      if (!response.ok) {
        throw new Error(`Could not load the WebP codec at ${wasmUrl}`)
      }

      const compiled = await WebAssembly.compile(await response.arrayBuffer())

      await init(compiled)

      return wasmUrl
    } catch (error) {
      codecReady = null

      throw error
    }
  })()

  return codecReady
}

const raster = async (bytes: ArrayBuffer, mime: string) => {
  const bitmap = await createImageBitmap(new Blob([bytes], {type: mime}))
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
  const context = canvas.getContext('2d', {willReadFrequently: true})

  if (!context) {
    bitmap.close()

    throw new Error('OffscreenCanvas is unavailable in the worker')
  }

  context.drawImage(bitmap, 0, 0)

  const image = context.getImageData(0, 0, bitmap.width, bitmap.height)

  bitmap.close()

  return image
}

const headerOf = (bytes: Uint8Array) => {
  if (bytes.byteLength < 16) {
    throw new Error('Encoder did not return a WebP')
  }

  return {
    magic: ascii(bytes, 0, 4),
    format: ascii(bytes, 8, 4),
    chunk: ascii(bytes, 12, 4)
  }
}

const encodeJob = async (job: EncodeJob) => {
  if (job.mime !== 'image/png' && job.mime !== 'image/jpeg') {
    throw new Error('Only PNG and JPEG files can be encoded')
  }

  const wasmUrl = await loadCodec(job.wasm)
  const image = await raster(job.bytes, job.mime)
  const webp = new Uint8Array(await encode(image, {quality: QUALITY}))
  const header = headerOf(webp)

  if (header.magic !== 'RIFF' || header.format !== 'WEBP') {
    throw new Error('Encoder did not return a WebP')
  }

  scope.__webpProof = {
    codec: '@jsquash/webp',
    wasmUrl,
    mime: job.mime,
    width: image.width,
    height: image.height,
    beforeBytes: job.bytes.byteLength,
    afterBytes: webp.byteLength,
    magic: header.magic,
    format: header.format,
    chunk: header.chunk
  }

  const copy = webp.buffer.slice(
    webp.byteOffset,
    webp.byteOffset + webp.byteLength
  )

  self.postMessage(
    {
      id: job.id,
      ok: true as const,
      webp: copy,
      width: image.width,
      height: image.height,
      beforeBytes: job.bytes.byteLength,
      afterBytes: webp.byteLength,
      quality: QUALITY
    },
    {transfer: [copy]}
  )
}

let chain = Promise.resolve()

self.onmessage = (event: MessageEvent<EncodeJob>) => {
  const job = event.data

  chain = chain
    .then(() => encodeJob(job))
    .catch((error: unknown) => {
      const message = error instanceof Error ? error.message : 'Encoding failed'

      self.postMessage({
        id: job.id,
        ok: false as const,
        error: message
      })
    })
}
