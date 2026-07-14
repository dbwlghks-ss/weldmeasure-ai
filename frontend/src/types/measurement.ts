/** 2D image-space coordinate in pixels */
export interface Point2D {
  x: number
  y: number
}

/** Active interaction mode on the measurement canvas */
export type MeasurementMode = 'reference' | 'weld' | 'roi' | 'labeling'

/** Axis-aligned ROI in original image pixel coordinates */
export interface ImageRoi {
  x: number
  y: number
  width: number
  height: number
}

/** Draft corner used while selecting ROI (two-click) */
export interface RoiDraftCorner {
  x: number
  y: number
}

/** Known-length reference segment for pixel→mm calibration */
export interface ReferenceSegment {
  id: string
  start: Point2D | null
  end: Point2D | null
  /** CAD or physically measured length in millimeters */
  knownLengthMm: number
}

/** Ordered polyline representing a weld path (draft / in-progress) */
export interface WeldPath {
  id: string
  points: Point2D[]
}

/** Derived scale from the reference segment */
export interface ScaleCalibration {
  /** pixels per millimeter */
  pixelsPerMm: number | null
  /** millimeters per pixel (1 / pixelsPerMm) */
  mmPerPx: number | null
  referenceSegmentId: string | null
  isValid: boolean
}

export type MeasurementStatus =
  | 'image_required'
  | 'reference_required'
  | 'length_required'
  | 'weld_required'
  | 'complete'

export type ConfidenceVerdict = 'reliable' | 'reference' | 'remeasure' | null

export type ConfidenceLabel = '신뢰 가능' | '참고 가능' | '재측정 권장'

/** Canvas-based MVP image quality metrics */
export interface ImageQualityReport {
  imageWidth: number
  imageHeight: number
  brightnessScore: number
  contrastScore: number
  sharpnessScore: number
  overallImageQualityScore: number
  warnings: string[]
}

/** Single confidence assessment with score / label / warnings */
export interface ConfidenceAssessment {
  score: number | null
  label: ConfidenceLabel | null
  warnings: string[]
}

/** Broken-down confidence for the result panel */
export interface ConfidenceBreakdown {
  imageQuality: ConfidenceAssessment
  calibration: ConfidenceAssessment
  measurement: ConfidenceAssessment
  overall: ConfidenceAssessment
}

/** Computed output for the current (unsaved) draft measurement */
export interface MeasurementResult {
  referenceLengthPx: number | null
  referenceLengthMm: number | null
  weldLengthPx: number | null
  weldLengthMm: number | null
  mmPerPx: number | null
  pixelsPerMm: number | null
  /** 0–100 overall confidence (same as confidenceBreakdown.overall.score) */
  confidenceScore: number | null
  confidenceVerdict: ConfidenceVerdict
  confidenceBreakdown: ConfidenceBreakdown
  status: MeasurementStatus
  statusLabel: string
  warnings: string[]
}

/**
 * A saved weld measurement on the current image.
 * Distinct from the in-progress draft `weldPath`.
 */
export type MeasurementMethod = 'manual' | 'roi-opencv'

export interface WeldMeasurementResult {
  id: string
  /** Auto-assigned display id, e.g. W1, W2, W3 */
  label: string
  name: string
  measurementMethod: MeasurementMethod
  /** Polyline points for manual measurements (empty for ROI-only saves) */
  points: Point2D[]
  /** ROI box for OpenCV ROI measurements */
  roi: ImageRoi | null
  pixelLength: number
  /** Null when saved without calibration */
  actualLengthMm: number | null
  confidenceScore: number
  confidenceLabel: string
  warnings: string[]
  createdAt: string
  /** Optional ROI overlay preview (base64 PNG without data-URL prefix) */
  overlayImageBase64: string | null
}

/** Aggregate stats over saved weld results */
export interface WeldSummaryStats {
  count: number
  manualCount: number
  roiOpencvCount: number
  averageLengthMm: number | null
  minLengthMm: number | null
  maxLengthMm: number | null
  averageConfidence: number | null
  remeasureCount: number
}

/** Judgment from percent error between two weld lengths */
export type ValidationJudgment = '양호' | '참고 가능' | '재측정 필요'

/**
 * Saved comparison between a reference (often Manual) and a target
 * (often ROI OpenCV) weld measurement.
 */
export interface ValidationComparison {
  id: string
  referenceWeldId: string
  targetWeldId: string
  referenceMethod: MeasurementMethod
  targetMethod: MeasurementMethod
  referenceLengthMm: number
  targetLengthMm: number
  absoluteErrorMm: number
  percentError: number
  accuracyScore: number
  judgment: ValidationJudgment
  createdAt: string
}

/** Aggregate stats over saved validation comparisons */
export interface ValidationSummaryStats {
  count: number
  averageAbsoluteErrorMm: number | null
  averagePercentError: number | null
  averageAccuracyScore: number | null
  goodCount: number
  referenceOkCount: number
  remeasureCount: number
}

/** Natural dimensions of the uploaded source image */
export interface ImageNaturalSize {
  width: number
  height: number
}

/** Display layout for contain-fit canvas rendering */
export interface CanvasDisplayLayout {
  /** CSS display width in CSS pixels */
  displayWidth: number
  /** CSS display height in CSS pixels */
  displayHeight: number
  /** Uniform scale: displayPx / imagePx */
  scale: number
  containerWidth: number
  containerHeight: number
}

/** UI status for the reference-length confirmation flow */
export type CalibrationUiStatus =
  | 'needs_points'
  | 'needs_length_input'
  | 'needs_confirm'
  | 'pending_reapply'
  | 'complete'

/** Top-level app measurement state (frontend MVP) */
export interface MeasurementState {
  imageUrl: string | null
  imageFileName: string | null
  imageNaturalSize: ImageNaturalSize | null
  mode: MeasurementMode
  /** Length currently typed in the input (not yet applied) */
  draftReferenceLengthMm: number
  /** Length confirmed via "기준 길이 설정" — drives mm/px conversion */
  confirmedReferenceLengthMm: number
  referenceSegment: ReferenceSegment
  /** Current draft weld path being measured */
  weldPath: WeldPath
  /** Semi-automatic analysis ROI (image pixels) */
  roi: ImageRoi | null
  /** Persistently saved weld measurements on this image */
  savedWelds: WeldMeasurementResult[]
  /** Next weld number to assign (W1, W2, …); only increments on save */
  nextWeldNumber: number
}

export const createEmptyReferenceSegment = (
  knownLengthMm = 0,
): ReferenceSegment => ({
  id: crypto.randomUUID(),
  start: null,
  end: null,
  knownLengthMm,
})

export const createEmptyWeldPath = (): WeldPath => ({
  id: crypto.randomUUID(),
  points: [],
})

export const createInitialMeasurementState = (): MeasurementState => ({
  imageUrl: null,
  imageFileName: null,
  imageNaturalSize: null,
  mode: 'reference',
  draftReferenceLengthMm: 0,
  confirmedReferenceLengthMm: 0,
  referenceSegment: createEmptyReferenceSegment(),
  weldPath: createEmptyWeldPath(),
  roi: null,
  savedWelds: [],
  nextWeldNumber: 1,
})
