// chrome.* is callback-shaped on Firefox MV2 and promise-shaped on Chromium
// MV3. One callback wrapper runs on both, and the production build does not
// need the polyfill.
export function callbackResult<T>(
  invoke: (done: (result: T) => void) => void
): Promise<T> {
  return new Promise((resolve, reject) => {
    invoke((result) => {
      const message = chrome.runtime.lastError?.message

      if (message) {
        reject(new Error(message))

        return
      }

      resolve(result)
    })
  })
}
