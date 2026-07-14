import type {
  CanvasDisplayLayout,
  ImageNaturalSize,
  ImageQualityReport,
  ImageRoi,
  MeasurementResult,
  MeasurementStatus,
  Point2D,
  ReferenceSegment,
  ScaleCalibration,
  WeldMeasurementResult,
  WeldPath,
  WeldSummaryStats,
} from '../types/measurement'
import {
  computeConfidenceBreakdown,
  confidenceVerdictFromScore,
} from './confidence'

export { confidenceVerdictFromScore, confidenceVerdictLabel } from './confidence'

/** Euclidean distance between two points (pixels). */
export function distance(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y)
}

/** Total length of an ordered polyline (pixels). */
export function pathLength(points: Point2D[]): number {
  if (points.length < 2) return 0

  let total = 0
  for (let i = 1; i < points.length; i += 1) {
    total += distance(points[i - 1], points[i])
  }
  return total
}

/** Pixel length of a completed reference segment, or null if incomplete. */
export function referenceLengthPx(segment: ReferenceSegment): number | null {
  if (!segment.start || !segment.end) return null
  return distance(segment.start, segment.end)
}

/**
 * pixels-per-mm from a known physical length.
 * Returns null when inputs are invalid.
 */
export function computePixelsPerMm(
  lengthPx: number,
  knownLengthMm: number,
): number | null {
  if (lengthPx <= 0 || knownLengthMm <= 0) return null
  return lengthPx / knownLengthMm
}

export function pxToMm(lengthPx: number, pixelsPerMm: number): number {
  return lengthPx / pixelsPerMm
}

export function mmToPx(lengthMm: number, pixelsPerMm: number): number {
  return lengthMm * pixelsPerMm
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/**
 * Fit an image into a container using object-fit: contain semantics.
 * Returns a uniform scale so aspect ratio is preserved.
 */
export function computeContainLayout(
  image: ImageNaturalSize,
  containerWidth: number,
  containerHeight: number,
): CanvasDisplayLayout {
  const safeW = Math.max(containerWidth, 1)
  const safeH = Math.max(containerHeight, 1)
  const scale = Math.min(safeW / image.width, safeH / image.height)

  return {
    scale,
    displayWidth: image.width * scale,
    displayHeight: image.height * scale,
    containerWidth: safeW,
    containerHeight: safeH,
  }
}

/** CSS pixels per image pixel for Fit / 100% / Zoom controls. */
export const MIN_VIEW_SCALE = 0.25
export const MAX_VIEW_SCALE = 4

export function clampViewScale(scale: number): number {
  return clamp(scale, MIN_VIEW_SCALE, MAX_VIEW_SCALE)
}

/** Contain-fit scale (image px → CSS px). */
export function computeFitScale(
  image: ImageNaturalSize,
  containerWidth: number,
  containerHeight: number,
): number {
  return computeContainLayout(image, containerWidth, containerHeight).scale
}

/** Centered pan so the scaled image sits in the middle of the container. */
export function computeCenteredPan(
  image: ImageNaturalSize,
  scale: number,
  containerWidth: number,
  containerHeight: number,
): Point2D {
  return {
    x: (containerWidth - image.width * scale) / 2,
    y: (containerHeight - image.height * scale) / 2,
  }
}

export interface CanvasViewTransform {
  /** CSS pixels per image pixel */
  scale: number
  /** Canvas top-left offset inside the container (CSS px) */
  panX: number
  panY: number
}

/**
 * Map a screen/client pointer to original image pixel coordinates,
 * respecting zoom (scale) and pan.
 */
export function screenToImagePoint(
  clientX: number,
  clientY: number,
  container: DOMRect | { left: number; top: number },
  view: CanvasViewTransform,
  image: ImageNaturalSize,
  options?: { allowOutside?: boolean },
): Point2D | null {
  if (view.scale <= 0) return null
  const x = (clientX - container.left - view.panX) / view.scale
  const y = (clientY - container.top - view.panY) / view.scale

  if (!options?.allowOutside) {
    if (x < 0 || y < 0 || x > image.width || y > image.height) return null
  }

  return {
    x: clamp(x, 0, image.width),
    y: clamp(y, 0, image.height),
  }
}

/** Map image pixel → container-local CSS coordinates. */
export function imageToScreenPoint(
  point: Point2D,
  view: CanvasViewTransform,
): Point2D {
  return {
    x: point.x * view.scale + view.panX,
    y: point.y * view.scale + view.panY,
  }
}

/**
 * Zoom toward a container-local point (CSS px), keeping that image
 * location under the pointer.
 */
export function zoomAtContainerPoint(
  view: CanvasViewTransform,
  nextScale: number,
  containerX: number,
  containerY: number,
): CanvasViewTransform {
  const scale = clampViewScale(nextScale)
  if (scale === view.scale) return view
  const imgX = (containerX - view.panX) / view.scale
  const imgY = (containerY - view.panY) / view.scale
  return {
    scale,
    panX: containerX - imgX * scale,
    panY: containerY - imgY * scale,
  }
}

/**
 * Map a pointer event on the canvas element to image-pixel coordinates.
 * Assumes the canvas buffer size equals the natural image size and CSS
 * size equals the contain-fit display size (uniform scale, no letterbox
 * inside the canvas element itself).
 * Prefer screenToImagePoint when an explicit pan/zoom view is used.
 */
export function canvasEventToImagePoint(
  event: { clientX: number; clientY: number },
  canvas: HTMLCanvasElement,
): Point2D | null {
  const rect = canvas.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return null
  if (canvas.width <= 0 || canvas.height <= 0) return null

  const x = ((event.clientX - rect.left) / rect.width) * canvas.width
  const y = ((event.clientY - rect.top) / rect.height) * canvas.height

  if (
    event.clientX < rect.left ||
    event.clientX > rect.right ||
    event.clientY < rect.top ||
    event.clientY > rect.bottom
  ) {
    return null
  }

  return {
    x: clamp(x, 0, canvas.width),
    y: clamp(y, 0, canvas.height),
  }
}

/** Build calibration from the current reference segment + known length. */
export function buildCalibration(
  segment: ReferenceSegment,
  knownLengthMm: number,
): ScaleCalibration {
  const lengthPx = referenceLengthPx(segment)
  const pixelsPerMm =
    lengthPx === null ? null : computePixelsPerMm(lengthPx, knownLengthMm)
  const mmPerPx =
    pixelsPerMm !== null && pixelsPerMm > 0 ? 1 / pixelsPerMm : null

  return {
    pixelsPerMm,
    mmPerPx,
    referenceSegmentId: pixelsPerMm === null ? null : segment.id,
    isValid: pixelsPerMm !== null,
  }
}

export function resolveMeasurementStatus(input: {
  hasImage: boolean
  hasReference: boolean
  hasKnownLength: boolean
  hasWeldPath: boolean
  hasWeldLengthMm: boolean
}): { status: MeasurementStatus; label: string } {
  if (!input.hasImage) {
    return { status: 'image_required', label: '이미지 업로드 필요' }
  }
  if (!input.hasReference) {
    return { status: 'reference_required', label: '기준 설정 필요' }
  }
  if (!input.hasKnownLength) {
    return { status: 'length_required', label: '기준 길이 입력 필요' }
  }
  if (!input.hasWeldPath) {
    return { status: 'weld_required', label: '용접 경로 선택 필요' }
  }
  if (!input.hasWeldLengthMm) {
    return { status: 'weld_required', label: '용접 경로 선택 필요' }
  }
  return { status: 'complete', label: '측정 완료' }
}

/**
 * Derive displayable measurement results for the result panel / overlays.
 */
export function computeMeasurementResult(
  segment: ReferenceSegment,
  weldPath: WeldPath,
  knownLengthMm: number,
  hasImage: boolean,
  options: {
    imageQuality?: ImageQualityReport | null
    savedAverageConfidence?: number | null
  } = {},
): MeasurementResult {
  const referencePx = referenceLengthPx(segment)
  const hasReference = referencePx !== null
  const hasKnownLength = knownLengthMm > 0
  const weldPxRaw = pathLength(weldPath.points)
  const hasWeldPath = weldPath.points.length >= 2 && weldPxRaw > 0
  const weldPx = hasWeldPath ? weldPxRaw : null

  const calibration = buildCalibration(segment, knownLengthMm)

  const weldLengthMm =
    weldPx !== null && calibration.pixelsPerMm !== null
      ? pxToMm(weldPx, calibration.pixelsPerMm)
      : null

  const confidenceBreakdown = computeConfidenceBreakdown({
    imageQuality: options.imageQuality ?? null,
    referencePx,
    knownLengthMm,
    weldPx,
    weldPointCount: weldPath.points.length,
    savedAverageConfidence: options.savedAverageConfidence ?? null,
  })

  const score = confidenceBreakdown.overall.score
  const warnings = confidenceBreakdown.overall.warnings

  const { status, label } = resolveMeasurementStatus({
    hasImage,
    hasReference,
    hasKnownLength,
    hasWeldPath,
    hasWeldLengthMm: weldLengthMm !== null,
  })

  return {
    referenceLengthPx: referencePx,
    referenceLengthMm: hasKnownLength && hasReference ? knownLengthMm : null,
    weldLengthPx: weldPx,
    weldLengthMm,
    mmPerPx: calibration.mmPerPx,
    pixelsPerMm: calibration.pixelsPerMm,
    confidenceScore: score,
    confidenceVerdict: confidenceVerdictFromScore(score),
    confidenceBreakdown,
    status,
    statusLabel: label,
    warnings,
  }
}

/**
 * Snapshot the current draft path into a saved weld result.
 * Returns null when calibration or path is incomplete.
 */
export function createSavedWeldResult(input: {
  weldPath: WeldPath
  draft: MeasurementResult
  weldNumber: number
}): WeldMeasurementResult | null {
  const { weldPath, draft, weldNumber } = input

  if (
    weldPath.points.length < 2 ||
    draft.weldLengthPx === null ||
    draft.weldLengthMm === null ||
    draft.confidenceBreakdown.measurement.score === null ||
    draft.confidenceBreakdown.overall.score === null ||
    draft.confidenceBreakdown.overall.label === null
  ) {
    return null
  }

  const label = `W${weldNumber}`
  const score = draft.confidenceBreakdown.overall.score

  return {
    id: crypto.randomUUID(),
    label,
    name: label,
    measurementMethod: 'manual',
    points: weldPath.points.map((p) => ({ ...p })),
    roi: null,
    pixelLength: draft.weldLengthPx,
    actualLengthMm: draft.weldLengthMm,
    confidenceScore: score,
    confidenceLabel: draft.confidenceBreakdown.overall.label,
    warnings: [...draft.warnings],
    createdAt: new Date().toISOString(),
    overlayImageBase64: null,
  }
}

/**
 * Snapshot an OpenCV ROI analysis preview into a saved weld result.
 * actualLengthMm may be null when calibration was missing.
 */
export function createSavedRoiWeldResult(input: {
  analysis: {
    roi: ImageRoi
    estimated_pixel_length: number
    estimated_length_mm: number | null
    confidence_score: number
    confidence_label: string
    warnings: string[]
    overlay_image_base64: string | null
  }
  weldNumber: number
}): WeldMeasurementResult {
  const { analysis, weldNumber } = input
  const label = `W${weldNumber}`
  const warnings = [...analysis.warnings]
  if (
    !warnings.some(
      (w) => w.includes('OpenCV 후보') || w.includes('수동 확인'),
    )
  ) {
    warnings.unshift('OpenCV 후보 추정값 · 수동 확인 권장')
  }
  if (analysis.estimated_length_mm === null) {
    if (!warnings.some((w) => w.includes('캘리브레이션'))) {
      warnings.push('캘리브레이션 없음')
    }
  }

  const { x, y, width, height } = analysis.roi

  return {
    id: crypto.randomUUID(),
    label,
    name: label,
    measurementMethod: 'roi-opencv',
    points: [],
    roi: { x, y, width, height },
    pixelLength: analysis.estimated_pixel_length,
    actualLengthMm: analysis.estimated_length_mm,
    confidenceScore: analysis.confidence_score,
    confidenceLabel: analysis.confidence_label,
    warnings,
    createdAt: new Date().toISOString(),
    overlayImageBase64: analysis.overlay_image_base64,
  }
}

export function measurementMethodLabel(
  method: WeldMeasurementResult['measurementMethod'],
): string {
  return method === 'manual' ? 'Manual' : 'ROI OpenCV'
}

export function computeWeldSummaryStats(
  welds: WeldMeasurementResult[],
): WeldSummaryStats {
  if (welds.length === 0) {
    return {
      count: 0,
      manualCount: 0,
      roiOpencvCount: 0,
      averageLengthMm: null,
      minLengthMm: null,
      maxLengthMm: null,
      averageConfidence: null,
      remeasureCount: 0,
    }
  }

  const lengths = welds
    .map((w) => w.actualLengthMm)
    .filter((v): v is number => v !== null)
  const scores = welds.map((w) => w.confidenceScore)
  const sumScore = scores.reduce((a, b) => a + b, 0)

  return {
    count: welds.length,
    manualCount: welds.filter((w) => w.measurementMethod === 'manual').length,
    roiOpencvCount: welds.filter((w) => w.measurementMethod === 'roi-opencv')
      .length,
    averageLengthMm:
      lengths.length > 0
        ? lengths.reduce((a, b) => a + b, 0) / lengths.length
        : null,
    minLengthMm: lengths.length > 0 ? Math.min(...lengths) : null,
    maxLengthMm: lengths.length > 0 ? Math.max(...lengths) : null,
    averageConfidence: sumScore / welds.length,
    remeasureCount: welds.filter((w) => w.confidenceScore < 70).length,
  }
}

function escapeCsvCell(value: string | number): string {
  const text = String(value)
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`
  }
  return text
}

/** Build CSV text for saved weld results. */
export function buildWeldsCsv(welds: WeldMeasurementResult[]): string {
  const header = [
    'Weld ID',
    'Method',
    'Length(mm)',
    'Pixel Length(px)',
    'Confidence Score',
    'Confidence Label',
    'Warnings',
  ].join(',')

  const rows = welds.map((weld) =>
    [
      escapeCsvCell(weld.label),
      escapeCsvCell(measurementMethodLabel(weld.measurementMethod)),
      escapeCsvCell(
        weld.actualLengthMm !== null ? weld.actualLengthMm.toFixed(4) : '',
      ),
      escapeCsvCell(weld.pixelLength.toFixed(2)),
      escapeCsvCell(weld.confidenceScore),
      escapeCsvCell(weld.confidenceLabel),
      escapeCsvCell(weld.warnings.join(' | ')),
    ].join(','),
  )

  return [header, ...rows].join('\n')
}

/** Trigger a browser download of the CSV file. */
export function downloadWeldsCsv(
  welds: WeldMeasurementResult[],
  filename = 'weldmeasure-results.csv',
): void {
  const csv = buildWeldsCsv(welds)
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}
