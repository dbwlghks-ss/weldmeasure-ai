import type {
  CanvasDisplayLayout,
  ConfidenceVerdict,
  ImageNaturalSize,
  MeasurementResult,
  MeasurementStatus,
  Point2D,
  ReferenceSegment,
  ScaleCalibration,
  WeldMeasurementResult,
  WeldPath,
  WeldSummaryStats,
} from '../types/measurement'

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

/**
 * Map a pointer event on the canvas element to image-pixel coordinates.
 * Assumes the canvas buffer size equals the natural image size and CSS
 * size equals the contain-fit display size (uniform scale, no letterbox
 * inside the canvas element itself).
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

export function confidenceVerdictFromScore(
  score: number | null,
): ConfidenceVerdict {
  if (score === null) return null
  if (score >= 85) return 'reliable'
  if (score >= 70) return 'reference'
  return 'remeasure'
}

export function confidenceVerdictLabel(verdict: ConfidenceVerdict): string {
  switch (verdict) {
    case 'reliable':
      return '신뢰 가능'
    case 'reference':
      return '참고 가능'
    case 'remeasure':
      return '재측정 권장'
    default:
      return '—'
  }
}

/**
 * MVP confidence heuristic (0–100).
 * Returns null when measurement is not yet possible.
 */
export function computeConfidenceScore(input: {
  imageSize: ImageNaturalSize | null
  referencePx: number | null
  knownLengthMm: number
  weldPx: number | null
  weldPointCount: number
}): { score: number | null; warnings: string[] } {
  const warnings: string[] = []
  const { imageSize, referencePx, knownLengthMm, weldPx, weldPointCount } =
    input

  if (knownLengthMm <= 0) {
    return { score: null, warnings }
  }
  if (referencePx === null || referencePx <= 0) {
    return { score: null, warnings }
  }
  if (weldPointCount < 2 || weldPx === null || weldPx <= 0) {
    return { score: null, warnings }
  }

  let score = 88

  // Reference length quality
  if (referencePx < 100) {
    score -= 18
    warnings.push('기준선이 100px 미만입니다. 더 긴 기준 구간을 권장합니다.')
  } else if (referencePx < 200) {
    score -= 8
    warnings.push('기준선이 다소 짧습니다. 가능하면 200px 이상을 사용하세요.')
  } else if (referencePx >= 300) {
    score += 4
  }

  // Image resolution
  if (imageSize) {
    const minSide = Math.min(imageSize.width, imageSize.height)
    const maxSide = Math.max(imageSize.width, imageSize.height)
    if (minSide < 480 || maxSide < 640) {
      score -= 15
      warnings.push('이미지 해상도가 낮아 측정 정밀도에 불리합니다.')
    } else if (minSide < 720) {
      score -= 6
      warnings.push('이미지 해상도가 다소 낮습니다.')
    }
  }

  // Weld path length quality
  if (weldPx < 40) {
    score -= 14
    warnings.push('용접 경로가 너무 짧습니다.')
  } else if (weldPx < 80) {
    score -= 6
  }

  // Path detail
  if (weldPointCount >= 4) {
    score += 3
  } else if (weldPointCount === 2) {
    score -= 4
    warnings.push('용접 경로 점이 2개뿐입니다. 곡선이면 점을 더 추가하세요.')
  }

  // Relative length sanity vs reference
  const ratio = weldPx / referencePx
  if (ratio > 20) {
    score -= 10
    warnings.push('용접 경로가 기준선 대비 매우 깁니다. 스케일을 확인하세요.')
  } else if (ratio > 10) {
    score -= 5
    warnings.push('용접 경로가 기준선 대비 깁니다.')
  } else if (ratio < 0.05) {
    score -= 10
    warnings.push('용접 경로가 기준선 대비 매우 짧습니다. 측정을 확인하세요.')
  } else if (ratio < 0.1) {
    score -= 5
    warnings.push('용접 경로가 기준선 대비 짧습니다.')
  }

  return {
    score: clamp(Math.round(score), 0, 100),
    warnings,
  }
}

/**
 * Derive displayable measurement results for the result panel / overlays.
 */
export function computeMeasurementResult(
  segment: ReferenceSegment,
  weldPath: WeldPath,
  knownLengthMm: number,
  imageSize: ImageNaturalSize | null,
  hasImage: boolean,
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

  const { score, warnings } = computeConfidenceScore({
    imageSize,
    referencePx,
    knownLengthMm,
    weldPx,
    weldPointCount: weldPath.points.length,
  })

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
    draft.confidenceScore === null ||
    draft.confidenceVerdict === null
  ) {
    return null
  }

  const label = `W${weldNumber}`

  return {
    id: crypto.randomUUID(),
    label,
    name: label,
    points: weldPath.points.map((p) => ({ ...p })),
    pixelLength: draft.weldLengthPx,
    actualLengthMm: draft.weldLengthMm,
    confidenceScore: draft.confidenceScore,
    confidenceLabel: confidenceVerdictLabel(draft.confidenceVerdict),
    warnings: [...draft.warnings],
    createdAt: new Date().toISOString(),
  }
}

export function computeWeldSummaryStats(
  welds: WeldMeasurementResult[],
): WeldSummaryStats {
  if (welds.length === 0) {
    return {
      count: 0,
      averageLengthMm: null,
      minLengthMm: null,
      maxLengthMm: null,
      averageConfidence: null,
      remeasureCount: 0,
    }
  }

  const lengths = welds.map((w) => w.actualLengthMm)
  const scores = welds.map((w) => w.confidenceScore)
  const sumLength = lengths.reduce((a, b) => a + b, 0)
  const sumScore = scores.reduce((a, b) => a + b, 0)

  return {
    count: welds.length,
    averageLengthMm: sumLength / welds.length,
    minLengthMm: Math.min(...lengths),
    maxLengthMm: Math.max(...lengths),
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
    'Length(mm)',
    'Pixel Length(px)',
    'Confidence Score',
    'Confidence Label',
    'Warnings',
  ].join(',')

  const rows = welds.map((weld) =>
    [
      escapeCsvCell(weld.label),
      escapeCsvCell(weld.actualLengthMm.toFixed(4)),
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
