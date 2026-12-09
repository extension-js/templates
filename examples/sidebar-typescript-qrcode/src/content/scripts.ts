import type {CollectResponse, PageImage} from '../types'

const MIN_EDGE = 21
const MAX_EDGE = 720
const MAX_IMAGES = 20

function absoluteSrc(img: HTMLImageElement) {
  const raw = img.currentSrc || img.src

  if (!raw) return ''

  try {
    return new URL(raw, location.href).href
  } catch {
    return ''
  }
}

function whenReady(img: HTMLImageElement) {
  if (img.complete) return Promise.resolve(img.naturalWidth > 0)

  return new Promise<boolean>((resolve) => {
    const finish = (ok: boolean) => {
      img.removeEventListener('load', onLoad)
      img.removeEventListener('error', onError)
      window.clearTimeout(timer)
      resolve(ok)
    }

    const onLoad = () => finish(img.naturalWidth > 0)
    const onError = () => finish(false)
    const timer = window.setTimeout(
      () => finish(img.complete && img.naturalWidth > 0),
      1500
    )

    img.addEventListener('load', onLoad)
    img.addEventListener('error', onError)
  })
}

// A cross-origin image taints the canvas, so the page keeps the pixels.
// The sidebar fetches that URL itself when pngBase64 is null.
function rasterize(img: HTMLImageElement) {
  const scale = Math.min(
    1,
    MAX_EDGE / Math.max(img.naturalWidth, img.naturalHeight)
  )
  const canvas = document.createElement('canvas')

  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))

  const context = canvas.getContext('2d')

  if (!context) return null

  try {
    context.drawImage(img, 0, 0, canvas.width, canvas.height)
    const url = canvas.toDataURL('image/png')
    const comma = url.indexOf(',')

    if (comma < 0) return null

    return url.slice(comma + 1)
  } catch {
    return null
  }
}

async function collectPageImages(): Promise<
  Pick<CollectResponse, 'images' | 'total' | 'truncated'>
> {
  const ready: HTMLImageElement[] = []

  for (const img of document.images) {
    const loaded = await whenReady(img)

    if (!loaded) continue

    if (img.naturalWidth < MIN_EDGE || img.naturalHeight < MIN_EDGE) continue

    ready.push(img)
  }

  const seen = new Set<string>()
  const unique = ready.filter((img) => {
    const src = absoluteSrc(img)

    if (!src || seen.has(src)) return false

    seen.add(src)

    return true
  })

  unique.sort(
    (one, two) =>
      two.naturalWidth * two.naturalHeight -
      one.naturalWidth * one.naturalHeight
  )

  const images: PageImage[] = []

  for (const img of unique.slice(0, MAX_IMAGES)) {
    const src = absoluteSrc(img)

    if (!src) continue

    images.push({
      src,
      width: img.naturalWidth,
      height: img.naturalHeight,
      pngBase64: rasterize(img)
    })
  }

  return {
    images,
    total: unique.length,
    truncated: unique.length > images.length
  }
}

function onMessage(
  message: {type?: string} | undefined,
  _sender: chrome.runtime.MessageSender,
  sendResponse: (response: CollectResponse) => void
) {
  if (message?.type !== 'collectPageImages') return

  void (async () => {
    try {
      const payload = await collectPageImages()

      sendResponse({ok: true, ...payload})
    } catch (error) {
      sendResponse({
        ok: false,
        error: error instanceof Error ? error.message : String(error)
      })
    }
  })()

  return true
}

/**
 * Extension.js content_script entrypoint. The framework calls this on
 * injection and calls the returned function on HMR/teardown to clean up.
 * Do not invoke it yourself.
 */
export default function initial() {
  document.documentElement.dataset.extensionQrSidebar = 'ready'
  chrome.runtime.onMessage.addListener(onMessage)

  return () => {
    chrome.runtime.onMessage.removeListener(onMessage)
    delete document.documentElement.dataset.extensionQrSidebar
  }
}
