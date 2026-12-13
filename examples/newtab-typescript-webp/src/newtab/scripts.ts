const dropzone = document.querySelector('#dropzone')
const fileInput = document.querySelector('#fileInput')
const statusText = document.querySelector('#statusText')
const statusMeta = document.querySelector('#statusMeta')
const sizeBefore = document.querySelector('#sizeBefore')
const sizeAfter = document.querySelector('#sizeAfter')
const preview = document.querySelector('#preview')
const saveButton = document.querySelector('#saveButton')

if (
  !(dropzone instanceof HTMLLabelElement) ||
  !(fileInput instanceof HTMLInputElement) ||
  !(statusText instanceof HTMLElement) ||
  !(statusMeta instanceof HTMLElement) ||
  !(sizeBefore instanceof HTMLElement) ||
  !(sizeAfter instanceof HTMLElement) ||
  !(preview instanceof HTMLImageElement) ||
  !(saveButton instanceof HTMLButtonElement)
) {
  throw new Error('Missing required UI elements')
}

interface EncodeResult {
  id: number
  ok: true
  webp: ArrayBuffer
  width: number
  height: number
  beforeBytes: number
  afterBytes: number
  quality: number
}

interface EncodeFailure {
  id: number
  ok: false
  error: string
}

type EncodeResponse = EncodeResult | EncodeFailure

let worker: Worker | null = null
let requestId = 0
let resultUrl: string | null = null
let downloadName = 'image.webp'
let pendingFile: File | null = null

const wasmUrls = {
  simd: chrome.runtime.getURL('wasm/webp_enc_simd.wasm'),
  baseline: chrome.runtime.getURL('wasm/webp_enc.wasm')
}

const formatBytes = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`

  const kilobytes = bytes / 1024

  if (kilobytes < 1024) return `${kilobytes.toFixed(1)} KB`

  return `${(kilobytes / 1024).toFixed(1)} MB`
}

const setSize = (node: HTMLElement, bytes: number | null) => {
  if (bytes === null) {
    node.textContent = '—'
    node.dataset.bytes = ''

    return
  }

  node.textContent = formatBytes(bytes)
  node.dataset.bytes = String(bytes)
}

const setStatus = (label: string, meta: string, busy = false) => {
  statusText.textContent = label
  statusMeta.textContent = meta
  statusText.classList.toggle('is-busy', busy)
}

const mimeOf = (file: File) => {
  if (file.type === 'image/png' || file.type === 'image/jpeg') return file.type

  const name = file.name.toLowerCase()

  if (name.endsWith('.png')) return 'image/png'

  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg'

  return null
}

const webpName = (name: string) => {
  const stripped = name.replace(/\.(png|jpe?g)$/i, '')

  return `${stripped || 'image'}.webp`
}

const clearResult = () => {
  if (resultUrl) URL.revokeObjectURL(resultUrl)

  resultUrl = null
  preview.hidden = true
  preview.removeAttribute('src')
  saveButton.disabled = true
  setSize(sizeBefore, null)
  setSize(sizeAfter, null)
}

const showResult = (file: File, result: EncodeResult) => {
  if (resultUrl) URL.revokeObjectURL(resultUrl)

  const blob = new Blob([result.webp], {type: 'image/webp'})

  resultUrl = URL.createObjectURL(blob)
  downloadName = webpName(file.name)
  preview.src = resultUrl
  preview.hidden = false
  saveButton.disabled = false
  setSize(sizeBefore, result.beforeBytes)
  setSize(sizeAfter, result.afterBytes)
  setStatus(
    'Done',
    `${file.name} · ${result.width}×${result.height} · WebP quality ${result.quality}`
  )
}

const fail = (message: string) => {
  clearResult()
  setStatus('Could not encode', message)
}

const onMessage = (event: MessageEvent<EncodeResponse>) => {
  const message = event.data

  if (!message || message.id !== requestId) return

  if (!message.ok) {
    fail(message.error)

    return
  }

  if (!pendingFile) {
    fail('The image was dropped before encoding finished')

    return
  }

  showResult(pendingFile, message)
}

const onError = () => {
  fail('The encoder worker stopped')
}

const encoder = () => {
  if (worker) return worker

  const next = new Worker(new URL('./encode.worker.ts', import.meta.url))

  next.addEventListener('message', onMessage)
  next.addEventListener('error', onError)
  worker = next

  return next
}

const accept = async (file: File) => {
  const mime = mimeOf(file)

  if (!mime) {
    fail('Use a PNG or JPEG')

    return
  }

  requestId += 1
  pendingFile = file
  clearResult()
  setStatus('Encoding…', 'Web Worker · @jsquash/webp', true)

  try {
    const bytes = await file.arrayBuffer()
    const id = requestId

    encoder().postMessage(
      {
        id,
        bytes,
        mime,
        wasm: wasmUrls
      },
      [bytes]
    )
  } catch (error) {
    fail(error instanceof Error ? error.message : 'Encoding failed')
  }
}

fileInput.addEventListener('change', () => {
  const file = fileInput.files?.[0]

  fileInput.value = ''

  if (file) void accept(file)
})

dropzone.addEventListener('dragover', (event) => {
  event.preventDefault()
  dropzone.classList.add('is-over')
})

dropzone.addEventListener('dragleave', () => {
  dropzone.classList.remove('is-over')
})

dropzone.addEventListener('drop', (event) => {
  event.preventDefault()
  dropzone.classList.remove('is-over')

  const file = event.dataTransfer?.files[0]

  if (file) void accept(file)
})

saveButton.addEventListener('click', () => {
  if (!resultUrl) return

  const link = document.createElement('a')

  link.href = resultUrl
  link.download = downloadName
  document.body.appendChild(link)
  link.click()
  link.remove()
})
