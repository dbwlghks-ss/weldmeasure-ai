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

export interface BackendRoi {
  x: number
  y: number
  width: number
  height: number
}

export type BackendConfidenceLabel =
  | '신뢰 가능'
  | '참고 가능'
  | '수동 확인 권장'
  | '재측정 권장'

export type BackendRoiAnalysisMethod =
  | 'skeleton'
  | 'pca_projection'
  | 'min_area_rect'
  | 'fallback'

export interface BackendCenterlinePoint {
  x: number
  y: number
}

/** Response from POST /analyze-weld-roi */
export interface BackendWeldRoiResponse {
  status: string
  processing_status: string
  engine?: string
  roi: BackendRoi
  mask_quality_score: number
  estimated_pixel_length: number
  estimated_length_mm: number | null
  confidence_score: number
  confidence_label: BackendConfidenceLabel
  warnings: string[]
  message: string
  overlay_image_base64: string | null
  /** Always true for OpenCV ROI estimates */
  is_estimate?: boolean
  analysis_method?: BackendRoiAnalysisMethod
  /** Full-image pixel coordinates suitable for manual weld path import */
  centerline_points?: BackendCenterlinePoint[]
  /** Extension hook for future “save as W#” flow */
  savable_preview?: {
    suggested_label?: string
    pixel_length?: number
    actual_length_mm?: number | null
    confidence_score?: number
    confidence_label?: string
    source?: string
    ready_to_save?: boolean
    note?: string
    centerline_points?: BackendCenterlinePoint[]
    analysis_method?: string
  } | null
}
