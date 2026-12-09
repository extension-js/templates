import {callbackResult} from './chrome-call'
import type {CollectResponse} from './types'

console.log('QR code sidebar background running')

// Named one by one so the bundler can fold each build down to a single
// branch. waterfox and librewolf are gecko, and used to fall to chromium.
const isFirefoxLike =
  import.meta.env.EXTENSION_PUBLIC_BROWSER === 'firefox' ||
  import.meta.env.EXTENSION_PUBLIC_BROWSER === 'waterfox' ||
  import.meta.env.EXTENSION_PUBLIC_BROWSER === 'librewolf' ||
  import.meta.env.EXTENSION_PUBLIC_BROWSER === 'gecko-based'

const isSafariLike =
  import.meta.env.EXTENSION_PUBLIC_BROWSER === 'safari' ||
  import.meta.env.EXTENSION_PUBLIC_BROWSER === 'webkit-based'

// Safari has no side panel surface, so the sidebar page opens in a tab.
let sidebarTabId: number | undefined

function openSidebarTab() {
  const url = chrome.runtime.getURL('sidebar/index.html')

  const openNewTab = () => {
    chrome.tabs.create({url}, (tab) => {
      sidebarTabId = tab?.id
    })
  }

  // A repeat click focuses the tab already opened instead of a new copy.
  const knownTabId = sidebarTabId

  if (knownTabId === undefined) {
    openNewTab()

    return
  }

  chrome.tabs.update(knownTabId, {active: true}, (tab) => {
    if (chrome.runtime.lastError || !tab) {
      openNewTab()

      return
    }

    // Selecting a tab in another window leaves that window behind the one the
    // user is looking at, so raise it too.
    chrome.windows?.update(tab.windowId, {focused: true})
  })
}

if (isFirefoxLike) {
  // Firefox refuses sidebarAction.open() outside a user input handler, and a
  // message listener is not one, so the toolbar click is the only route.
  browser.browserAction.onClicked.addListener(() => {
    browser.sidebarAction.open()
  })
}

if (isSafariLike) {
  // Safari never had setPanelBehavior, so the toolbar click needs a listener.
  chrome.action?.onClicked.addListener(() => {
    openSidebarTab()
  })
}

if (!isFirefoxLike && !isSafariLike) {
  // setPanelBehavior only affects FUTURE action clicks, registering it
  // inside onClicked would swallow the first toolbar click.
  chrome.sidePanel?.setPanelBehavior({openPanelOnActionClick: true})
}

function queryTabs(query: Parameters<typeof chrome.tabs.query>[0]) {
  return callbackResult<chrome.tabs.Tab[]>((done) => {
    chrome.tabs.query(query, done)
  })
}

function sendTabMessage(tabId: number, message: {type: string}) {
  return callbackResult<CollectResponse>((done) => {
    chrome.tabs.sendMessage(tabId, message, done)
  })
}

function isWebPage(url: string | undefined) {
  return !!url && (url.startsWith('https://') || url.startsWith('http://'))
}

// The sidebar is not a web page. On Chromium it is a side panel, and in the
// Playwright harness it is an extension tab, so the active tab can be the
// panel itself. The page the user is looking at is the web tab.
async function findPageTab() {
  const active = await queryTabs({active: true, lastFocusedWindow: true})
  const activePage = active.find((tab) => isWebPage(tab.url))

  if (activePage) return activePage

  const all = await queryTabs({lastFocusedWindow: true})

  return all
    .filter((tab) => isWebPage(tab.url))
    .sort((one, two) => (two.lastAccessed ?? 0) - (one.lastAccessed ?? 0))[0]
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== 'scanActiveTab') return

  void (async () => {
    try {
      const tab = await findPageTab()

      if (tab?.id === undefined) {
        sendResponse({ok: false, error: 'No page tab to read'})

        return
      }

      const collected = await sendTabMessage(tab.id, {
        type: 'collectPageImages'
      })

      sendResponse(
        collected ?? {ok: false, error: 'No images received from the page'}
      )
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error)

      sendResponse({ok: false, error: text})
    }
  })()

  return true
})
