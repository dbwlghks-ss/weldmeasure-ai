import type {
  ConfidenceAssessment,
  ConfidenceBreakdown,
  ConfidenceLabel,
  ConfidenceVerdict,
  ImageQualityReport,
} from '../types/measurement'

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function confidenceLabelFromScore(
  score: number | null,
): ConfidenceLabel | null {
  if (score === null) return null
  if (score >= 85) return '신뢰 가능'
  if (score >= 70) return '참고 가능'
  return '재측정 권장'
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

function assessment(
  score: number | null,
  warnings: string[] = [],
): ConfidenceAssessment {
  return {
    score: score === null ? null : clamp(Math.round(score), 0, 100),
    label: confidenceLabelFromScore(
      score === null ? null : clamp(Math.round(score), 0, 100),
    ),
    warnings,
  }
}

/** Calibration-only confidence from reference segment + known length. */
export function computeCalibrationConfidence(input: {
  referencePx: number | null
  knownLengthMm: number
}): ConfidenceAssessment {
  const warnings: string[] = []
  const { referencePx, knownLengthMm } = input

  if (knownLengthMm <= 0) {
    warnings.push('기준 실제 길이가 입력되지 않아 스케일 변환이 불가합니다.')
    return assessment(null, warnings)
  }
  if (referencePx === null || referencePx <= 0) {
    warnings.push('기준선(A–B)이 설정되지 않았습니다.')
    return assessment(null, warnings)
  }

  let score = 86

  if (referencePx < 100) {
    score -= 22
    warnings.push('기준선이 너무 짧아 스케일 변환 신뢰도가 낮습니다.')
  } else if (referencePx < 200) {
    score -= 10
    warnings.push('기준선이 다소 짧습니다. 가능하면 200px 이상을 사용하세요.')
  } else if (referencePx >= 300) {
    score += 6
  }

  if (knownLengthMm < 1) {
    score -= 8
    warnings.push('기준 실제 길이가 매우 작아 변환 오차가 커질 수 있습니다.')
  }

  return assessment(score, warnings)
}

/** Draft weld-path measurement confidence (excludes image quality). */
export function computeMeasurementConfidence(input: {
  referencePx: number | null
  weldPx: number | null
  weldPointCount: number
  hasCalibration: boolean
}): ConfidenceAssessment {
  const warnings: string[] = []
  const { referencePx, weldPx, weldPointCount, hasCalibration } = input

  if (!hasCalibration) {
    return assessment(null, warnings)
  }
  if (weldPointCount < 2 || weldPx === null || weldPx <= 0) {
    warnings.push('용접 경로 점이 부족합니다.')
    return assessment(null, warnings)
  }

  let score = 84

  if (weldPointCount === 2) {
    score -= 8
    warnings.push('용접 경로 점이 부족합니다. 곡선이면 점을 더 추가하세요.')
  } else if (weldPointCount >= 4) {
    score += 4
  }

  if (weldPx < 40) {
    score -= 16
    warnings.push('용접 경로가 너무 짧아 측정 신뢰도가 낮습니다.')
  } else if (weldPx < 80) {
    score -= 7
  }

  if (referencePx !== null && referencePx > 0) {
    const ratio = weldPx / referencePx
    if (ratio > 20) {
      score -= 12
      warnings.push('용접 경로가 기준선 대비 매우 깁니다. 스케일을 확인하세요.')
    } else if (ratio > 10) {
      score -= 6
      warnings.push('용접 경로가 기준선 대비 깁니다.')
    } else if (ratio < 0.05) {
      score -= 12
      warnings.push('용접 경로가 기준선 대비 매우 짧습니다. 측정을 확인하세요.')
    } else if (ratio < 0.1) {
      score -= 6
      warnings.push('용접 경로가 기준선 대비 짧습니다.')
    }
  }

  return assessment(score, warnings)
}

export function computeImageQualityConfidence(
  quality: ImageQualityReport | null,
): ConfidenceAssessment {
  if (!quality) {
    return assessment(null, [])
  }
  return assessment(quality.overallImageQualityScore, [...quality.warnings])
}

/**
 * Combine image / calibration / measurement / saved-session signals
 * into a structured confidence breakdown for the UI.
 */
export function computeConfidenceBreakdown(input: {
  imageQuality: ImageQualityReport | null
  referencePx: number | null
  knownLengthMm: number
  weldPx: number | null
  weldPointCount: number
  savedAverageConfidence: number | null
}): ConfidenceBreakdown {
  const imageQuality = computeImageQualityConfidence(input.imageQuality)
  const calibration = computeCalibrationConfidence({
    referencePx: input.referencePx,
    knownLengthMm: input.knownLengthMm,
  })
  const measurement = computeMeasurementConfidence({
    referencePx: input.referencePx,
    weldPx: input.weldPx,
    weldPointCount: input.weldPointCount,
    hasCalibration: calibration.score !== null,
  })

  const warnings = uniqueWarnings([
    ...imageQuality.warnings,
    ...calibration.warnings,
    ...measurement.warnings,
  ])

  // Overall requires calibration + a measurable weld path.
  if (calibration.score === null || measurement.score === null) {
    // Still provide a partial overall hint when possible.
    if (calibration.score !== null && imageQuality.score !== null) {
      const partial = clamp(
        Math.round(imageQuality.score * 0.35 + calibration.score * 0.65),
        0,
        100,
      )
      return {
        imageQuality,
        calibration,
        measurement,
        overall: assessment(partial, warnings),
      }
    }

    return {
      imageQuality,
      calibration,
      measurement,
      overall: assessment(null, warnings),
    }
  }

  let overallScore =
    (imageQuality.score ?? 70) * 0.25 +
    calibration.score * 0.35 +
    measurement.score * 0.4

  // Mild session signal from already-saved welds.
  if (input.savedAverageConfidence !== null) {
    overallScore = overallScore * 0.9 + input.savedAverageConfidence * 0.1
  }

  return {
    imageQuality,
    calibration,
    measurement,
    overall: assessment(overallScore, warnings),
  }
}

function uniqueWarnings(items: string[]): string[] {
  return [...new Set(items)]
}
