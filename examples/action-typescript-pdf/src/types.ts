export interface PdfLink {
  url: string
  label: string
}

export interface CollectResponse {
  ok: boolean
  links?: PdfLink[]
  total?: number
  error?: string
}
