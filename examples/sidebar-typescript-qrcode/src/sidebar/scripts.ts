import {callbackResult} from '../chrome-call'
import type {CollectResponse} from '../types'
import {decodePageImages} from './decode'

function requireElement<T extends Element>(
  selector: string,
  type: {new (): T; prototype: T}
): T {
  const element = document.querySelector(selector)

  if (!(element instanceof type)) {
    throw new Error('Missing required UI elements')
  }

  return element
}

const rescanButton = requireElement('#rescan', HTMLButtonElement)
const status = requireElement('#status', HTMLElement)
const results = requireElement('#results', HTMLElement)

let busy = false

function setStatus(state: string, text: string) {
  status.dataset.status = state
  status.textContent = text
}

function clearResults() {
  results.replaceChildren()
}

function renderCodes(codes: Array<{text: string; preview: string}>) {
  clearResults()

  for (const code of codes) {
    const item = document.createElement('li')
    item.className = 'code'

    const preview = document.createElement('img')
    preview.className = 'preview'
    preview.alt = ''
    preview.src = code.preview
    preview.width = 72
    preview.height = 72

    const text = document.createElement('p')
    text.className = 'code-text'
    text.textContent = code.text

    item.append(preview, text)
    results.append(item)
  }
}

function readableError(error: string) {
  if (
    error.includes('Receiving end does not exist') ||
    error.includes('Could not establish connection')
  ) {
    return 'This page has no images the sidebar can read. Open a normal web page and rescan.'
  }

  if (error.includes('No page tab')) {
    return 'Open a web page, then rescan.'
  }

  return error
}

async function scan() {
  if (busy) return

  busy = true
  rescanButton.disabled = true
  setStatus('scanning', 'Looking at this page...')
  clearResults()

  try {
    const response = await callbackResult<CollectResponse>((done) => {
      chrome.runtime.sendMessage({type: 'scanActiveTab'}, done)
    })

    if (!response?.ok) {
      setStatus(
        'error',
        readableError(response?.error || 'Could not read this page.')
      )

      return
    }

    const codes = await decodePageImages(response.images ?? [])
    renderCodes(codes)

    const scannedNote = response.truncated
      ? ` Scanned ${response.images?.length ?? 0} of ${response.total ?? 0} images.`
      : ''

    if (codes.length === 0) {
      setStatus('empty', `No QR code on this page.${scannedNote}`)

      return
    }

    const label = codes.length === 1 ? '1 QR code' : `${codes.length} QR codes`

    setStatus('done', `${label}.${scannedNote}`)
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error)

    setStatus('error', readableError(text))
  } finally {
    busy = false
    rescanButton.disabled = false
  }
}

rescanButton.addEventListener('click', () => {
  void scan()
})

void scan()
