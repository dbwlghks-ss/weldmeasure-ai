/** Backend API response contracts (FastAPI skeleton). */

export type BackendConnectionStatus = 'checking' | 'connected' | 'disconnected'

export interface BackendHealthResponse {
  status: string
  service?: string
  stage?: string
}

export interface BackendAnalyzeFileInfo {
  filename: string
  size_bytes: number
  width: number | null
  height: number | null
  format: string | null
}

export interface BackendQualityStub {
  status: string
  image_width: number | null
  image_height: number | null
  brightness_score: number | null
  contrast_score: number | null
  sharpness_score: number | null
  overall_image_quality_score: number | null
  warnings: string[]
}

export interface BackendWeldsStub {
  status: string
  detected_welds: unknown[]
  message: string
}

export interface BackendAnalyzeResponse {
  status: string
  processing_status: string
  file: BackendAnalyzeFileInfo
  quality: BackendQualityStub
  welds: BackendWeldsStub
  message: string
}

export interface BackendRequestResult<T> {
  ok: boolean
  data?: T
  error?: string
}
