/** 2D image-space coordinate in pixels */
export interface Point2D {
  x: number
  y: number
}

/** Active interaction mode on the measurement canvas */
export type MeasurementMode = 'reference' | 'weld'

/** Known-length reference segment for pixel→mm calibration */
export interface ReferenceSegment {
  id: string
  start: Point2D | null
  end: Point2D | null
  /** CAD or physically measured length in millimeters */
  knownLengthMm: number
}

/** Ordered polyline representing a weld path */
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

/** Computed measurement output shown in the result panel */
export interface MeasurementResult {
  referenceLengthPx: number | null
  referenceLengthMm: number | null
  weldLengthPx: number | null
  weldLengthMm: number | null
  mmPerPx: number | null
  pixelsPerMm: number | null
  /** 0–100 score for MVP heuristic */
  confidenceScore: number | null
  confidenceVerdict: ConfidenceVerdict
  status: MeasurementStatus
  statusLabel: string
  warnings: string[]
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

/** Top-level app measurement state (frontend MVP) */
export interface MeasurementState {
  imageUrl: string | null
  imageFileName: string | null
  imageNaturalSize: ImageNaturalSize | null
  mode: MeasurementMode
  knownLengthMm: number
  referenceSegment: ReferenceSegment
  weldPath: WeldPath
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
  knownLengthMm: 0,
  referenceSegment: createEmptyReferenceSegment(),
  weldPath: createEmptyWeldPath(),
})
