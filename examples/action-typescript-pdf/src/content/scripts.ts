import type {CollectResponse, PdfLink} from '../types'

const MAX_LINKS = 50

function pdfUrl(anchor: HTMLAnchorElement) {
  const raw = anchor.href

  if (!raw) return ''

  let url: URL

  try {
    url = new URL(raw)
  } catch {
    return ''
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return ''

  if (!url.pathname.toLowerCase().endsWith('.pdf')) return ''

  url.hash = ''

  return url.href
}

function labelFor(anchor: HTMLAnchorElement, url: string) {
  const text = (anchor.textContent || '').replace(/\s+/g, ' ').trim()

  if (text) return text.slice(0, 160)

  try {
    const name = decodeURIComponent(
      new URL(url).pathname.split('/').pop() || ''
    )

    return name || url
  } catch {
    return url
  }
}

function collectPdfLinks(): Pick<CollectResponse, 'links' | 'total'> {
  const seen = new Set<string>()
  const links: PdfLink[] = []

  for (const node of document.querySelectorAll('a[href]')) {
    if (!(node instanceof HTMLAnchorElement)) continue

    const url = pdfUrl(node)

    if (!url || seen.has(url)) continue

    seen.add(url)
    links.push({url, label: labelFor(node, url)})
  }

  return {
    links: links.slice(0, MAX_LINKS),
    total: links.length
  }
}

function onMessage(
  message: {type?: string} | undefined,
  _sender: chrome.runtime.MessageSender,
  sendResponse: (response: CollectResponse) => void
) {
  if (message?.type !== 'collectPdfLinks') return

  try {
    sendResponse({ok: true, ...collectPdfLinks()})
  } catch (error) {
    sendResponse({
      ok: false,
      error: error instanceof Error ? error.message : String(error)
    })
  }
}

/**
 * Extension.js content_script entrypoint. The framework calls this on
 * injection and calls the returned function on HMR/teardown to clean up.
 * Do not invoke it yourself.
 */
export default function initial() {
  chrome.runtime.onMessage.addListener(onMessage)
  document.documentElement.dataset.extensionPdfPopup = 'ready'

  return () => {
    chrome.runtime.onMessage.removeListener(onMessage)
    delete document.documentElement.dataset.extensionPdfPopup
  }
}
