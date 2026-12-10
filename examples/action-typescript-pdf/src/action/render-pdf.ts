import {WorkerMessageHandler} from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs'
import {getDocument, GlobalWorkerOptions} from 'pdfjs-dist/legacy/build/pdf.mjs'

const THUMB_EDGE = 220

let workerReady = false

function packagedDir(path: string) {
  const url = chrome.runtime.getURL(path)

  return url.endsWith('/') ? url : `${url}/`
}

function ensureWorker() {
  if (workerReady) return

  // pdf.js treats a worker URL on another origin as a CDN script and wraps it
  // in a blob. Extension pages also refuse that module worker, and the load
  // never finishes. The handler is already in this bundle, so parsing runs on
  // the popup thread. The legacy build polyfills Map.getOrInsertComputed,
  // which the current Chrome and Firefox builds do not ship. Fonts, cmaps,
  // and wasm still come from packaged URLs.
  const scope = globalThis as typeof globalThis & {
    pdfjsWorker?: {WorkerMessageHandler: typeof WorkerMessageHandler}
  }

  scope.pdfjsWorker = {WorkerMessageHandler}
  GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('action/index.js')
  workerReady = true
}

export interface RenderedPage {
  pageCount: number
  width: number
  height: number
}

export async function renderFirstPage(
  canvas: HTMLCanvasElement,
  bytes: Uint8Array
): Promise<RenderedPage> {
  ensureWorker()

  const task = getDocument({
    data: bytes,
    cMapUrl: packagedDir('cmaps'),
    cMapPacked: true,
    standardFontDataUrl: packagedDir('standard_fonts'),
    wasmUrl: packagedDir('wasm'),
    useSystemFonts: false,
    useWorkerFetch: false,
    verbosity: 0
  })
  const pdf = await task.promise

  try {
    const page = await pdf.getPage(1)
    const base = page.getViewport({scale: 1})
    const scale = Math.min(1, THUMB_EDGE / Math.max(base.width, base.height))
    const viewport = page.getViewport({scale})
    const width = Math.max(1, Math.floor(viewport.width))
    const height = Math.max(1, Math.floor(viewport.height))

    canvas.width = width
    canvas.height = height

    await page.render({canvas, viewport, background: '#ffffff'}).promise

    return {pageCount: pdf.numPages, width, height}
  } finally {
    // pdf.js 6 destroys the document from the loading task, not the proxy.
    await task.destroy()
  }
}
