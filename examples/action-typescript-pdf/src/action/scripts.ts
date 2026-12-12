import {callbackResult} from '../chrome-call'
import type {CollectResponse, PdfLink} from '../types'
import {renderFirstPage} from './render-pdf'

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

const refreshButton = requireElement('#refresh', HTMLButtonElement)
const status = requireElement('#status', HTMLElement)
const links = requireElement('#links', HTMLElement)
const preview = requireElement('#preview', HTMLElement)
const thumbnail = requireElement('#thumbnail', HTMLCanvasElement)
const caption = requireElement('#caption', HTMLElement)

const MAX_PDF_BYTES = 25_000_000
let busy = false
let generation = 0

function setStatus(state: string, text: string) {
  status.dataset.status = state
  status.textContent = text
}

function setBusy(value: boolean) {
  busy = value
  refreshButton.disabled = value

  for (const button of links.querySelectorAll('button')) {
    if (button instanceof HTMLButtonElement) button.disabled = value
  }
}

function clearPreview() {
  preview.hidden = true
  caption.textContent = ''
  delete thumbnail.dataset.page
  delete thumbnail.dataset.pages
  delete thumbnail.dataset.url
  thumbnail.width = 2
  thumbnail.height = 2
}

function isWebPage(url: string | undefined) {
  return !!url && (url.startsWith('https://') || url.startsWith('http://'))
}

function queryTabs(query: Parameters<typeof chrome.tabs.query>[0]) {
  return callbackResult<chrome.tabs.Tab[]>((done) => {
    chrome.tabs.query(query, done)
  })
}

// A toolbar popup is not a tab, so getCurrent is undefined there. In the
// harness this document is a tab. Reading lastError keeps the callback from
// rejecting when the caller is not a tab.
function currentTab() {
  return new Promise<chrome.tabs.Tab | undefined>((resolve) => {
    chrome.tabs.getCurrent((tab) => {
      void chrome.runtime.lastError

      resolve(tab)
    })
  })
}

function isSelf(tab: chrome.tabs.Tab, selfId: number | undefined) {
  if (selfId !== undefined && tab.id === selfId) return true

  const url = tab.url?.split('#')[0]

  return !!url && url === location.href.split('#')[0]
}

function mostRecent(tabs: chrome.tabs.Tab[]) {
  return tabs.sort(
    (one, two) => (two.lastAccessed ?? 0) - (one.lastAccessed ?? 0)
  )[0]
}

// The popup is not a web page. In the toolbar it is not a tab at all, and in
// the Playwright harness it is an extension tab, so the active tab can be the
// popup itself. The page the user is looking at is the other web tab.
//
// A chrome:// page or a blank tab is a real active tab. The content script
// cannot run there, so another tab's links are not this page.
async function findPageTab(): Promise<
  chrome.tabs.Tab | 'unreadable' | undefined
> {
  const self = await currentTab()
  const active = await queryTabs({active: true, currentWindow: true})
  const activeTab = active.find((tab) => !isSelf(tab, self?.id))

  if (activeTab) {
    if (isWebPage(activeTab.url) && activeTab.id !== undefined) return activeTab

    return 'unreadable'
  }

  const skipSelf = (tab: chrome.tabs.Tab) =>
    !isSelf(tab, self?.id) && isWebPage(tab.url)

  const here = await queryTabs({currentWindow: true})
  const local = mostRecent(here.filter(skipSelf))

  if (local?.id !== undefined) return local

  const focused = await queryTabs({lastFocusedWindow: true})
  const focusedPage = mostRecent(focused.filter(skipSelf))

  if (focusedPage?.id !== undefined) return focusedPage

  // The harness can open the popup in a second window. The page is still a
  // web tab, just not in the window that is focused now.
  const all = await queryTabs({})

  return mostRecent(all.filter(skipSelf))
}

function readableError(error: string) {
  if (
    error.includes('Receiving end does not exist') ||
    error.includes('Could not establish connection')
  ) {
    return 'This page has no PDF links the popup can read. Open a normal web page and refresh.'
  }

  if (error.includes('No page tab')) {
    return 'Open a web page, then refresh.'
  }

  return error
}

function isFetchablePdf(value: string) {
  try {
    const url = new URL(value)

    return (
      (url.protocol === 'https:' || url.protocol === 'http:') &&
      url.pathname.toLowerCase().endsWith('.pdf')
    )
  } catch {
    return false
  }
}

function renderLinks(found: PdfLink[]) {
  links.replaceChildren()

  for (const link of found) {
    const item = document.createElement('li')
    item.className = 'link'

    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'link-button'
    button.textContent = link.label
    button.dataset.url = link.url
    button.addEventListener('click', () => {
      void showPdf(link, item)
    })

    item.append(button)
    links.append(item)
  }
}

async function showPdf(link: PdfLink, item: HTMLLIElement) {
  if (busy) return

  if (!isFetchablePdf(link.url)) {
    setStatus('error', 'That link is not a PDF the popup can open.')

    return
  }

  const token = ++generation

  setBusy(true)
  setStatus('drawing', `Drawing the first page of ${link.label}.`)

  for (const node of links.querySelectorAll('.link')) {
    node.classList.toggle('is-selected', node === item)
  }

  try {
    const response = await fetch(link.url)

    if (!response.ok) {
      throw new Error(`The PDF could not be downloaded (${response.status}).`)
    }

    const bytes = new Uint8Array(await response.arrayBuffer())

    if (bytes.byteLength > MAX_PDF_BYTES) {
      throw new Error('That PDF is too large to preview here.')
    }

    const rendered = await renderFirstPage(thumbnail, bytes)

    if (token !== generation) return

    thumbnail.dataset.page = '1'
    thumbnail.dataset.pages = String(rendered.pageCount)
    thumbnail.dataset.url = link.url
    caption.textContent = `Page 1 of ${rendered.pageCount}`
    preview.hidden = false
    setStatus('done', `First page of ${link.label}.`)
  } catch (error) {
    if (token !== generation) return

    clearPreview()
    const text = error instanceof Error ? error.message : String(error)

    setStatus('error', readableError(text))
  } finally {
    if (token === generation) setBusy(false)
  }
}

async function collect() {
  if (busy) return

  const token = ++generation

  setBusy(true)
  clearPreview()
  links.replaceChildren()
  setStatus('loading', 'Looking for PDF links.')

  try {
    const tab = await findPageTab()

    if (token !== generation) return

    if (tab === 'unreadable') {
      setStatus('empty', 'There are no links to read.')

      return
    }

    if (tab?.id === undefined) {
      setStatus('error', readableError('No page tab to read'))

      return
    }

    const response = await callbackResult<CollectResponse>((done) => {
      chrome.tabs.sendMessage(tab.id as number, {type: 'collectPdfLinks'}, done)
    })

    if (token !== generation) return

    if (!response?.ok) {
      setStatus(
        'error',
        readableError(response?.error || 'Could not read this page.')
      )

      return
    }

    const found = response.links ?? []

    renderLinks(found)

    if (found.length === 0) {
      setStatus('empty', 'No PDF links on this page.')

      return
    }

    const shown =
      response.total !== undefined && response.total > found.length
        ? `${found.length} of ${response.total} PDFs.`
        : found.length === 1
          ? '1 PDF.'
          : `${found.length} PDFs.`

    setStatus('ready', shown)
  } catch (error) {
    if (token !== generation) return

    const text = error instanceof Error ? error.message : String(error)

    setStatus('error', readableError(text))
  } finally {
    if (token === generation) setBusy(false)
  }
}

refreshButton.addEventListener('click', () => {
  void collect()
})

void collect()
