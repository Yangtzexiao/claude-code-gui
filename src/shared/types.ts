export interface ApiConfig {
  name: string
  apiKey: string
  model: string
  baseUrl: string
}

export interface Attachment {
  name: string
  path: string
  size: number
  content?: string
  error?: string
  binary?: boolean
  oversized?: boolean
  docType?: string
  docPages?: number
  mediaType?: string
}
