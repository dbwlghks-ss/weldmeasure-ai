/** Backend API response contracts (FastAPI + OpenCV quality). */

export type BackendConnectionStatus = 'checking' | 'connected' | 'disconnected'

export type BackendQualityLabel = '양호' | '참고 가능' | '재촬영 권장'

export interface BackendHealthResponse {
  status: string
  service?: string
  stage?: string
}

export interface BackendAnalyzeFileInfo {
  filename: string
  content_type?: string | null
  size_bytes: number
  width: number
  height: number
  channels?: number
  format: string | null
}

/** OpenCV quality analysis payload from POST /analyze-image */
export interface BackendQualityResult {
  status: string
  engine?: string
  width: number
  height: number
  /** Grayscale mean (0–255) */
  brightness: number
  /** Grayscale std deviation */
  contrast: number
  /** Laplacian variance */
  sharpness: number
  brightness_score?: number
  contrast_score?: number
  sharpness_score?: number
  resolution_score?: number
  quality_score: number
  quality_label: BackendQualityLabel
  warnings: string[]
}

export interface BackendWeldResult {
  status: string
  detected_welds: unknown[]
  count?: number
  message: string
}

export interface BackendAnalyzeResponse {
  status: string
  processing_status: string
  file: BackendAnalyzeFileInfo
  quality_result: BackendQualityResult
  weld_result: BackendWeldResult
  message: string
}

export interface BackendRequestResult<T> {
  ok: boolean
  data?: T
  error?: string
}
