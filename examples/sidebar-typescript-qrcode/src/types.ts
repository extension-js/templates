export interface PageImage {
  src: string
  width: number
  height: number
  pngBase64: string | null
}

export interface CollectResponse {
  ok: boolean
  images?: PageImage[]
  total?: number
  truncated?: boolean
  error?: string
}
