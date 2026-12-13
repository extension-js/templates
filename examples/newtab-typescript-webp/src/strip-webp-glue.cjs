// The codec assigns import.meta.url for Node and Cloudflare. Extension.js
// rewrites import.meta.url to a chrome.runtime.getURL() call, so that
// assignment is no longer JavaScript. A browser worker already has
// import.meta.url, and this branch never runs there.
module.exports = function stripWebpGlue(source) {
  const next = source.replace(
    'if(import.meta.url===undefined){import.meta.url="https://localhost"}',
    ''
  )

  if (next === source) {
    throw new Error(
      'strip-webp-glue: the WebP codec glue no longer assigns import.meta.url'
    )
  }

  return next
}
