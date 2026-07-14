import type {
  ImageNaturalSize,
  ImageQualityReport,
  MeasurementResult,
  ValidationComparison,
  ValidationSummaryStats,
  WeldMeasurementResult,
  WeldSummaryStats,
} from '../types/measurement'
import { confidenceLabelFromScore } from './confidence'
import { measurementMethodLabel } from './geometry'
import { computeValidationSummary } from './validation'

function computeLocalSummary(welds: WeldMeasurementResult[]): WeldSummaryStats {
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
    averageConfidence: scores.reduce((a, b) => a + b, 0) / welds.length,
    remeasureCount: welds.filter((w) => w.confidenceScore < 70).length,
  }
}

export interface MeasurementReportInput {
  imageFileName: string | null
  imageNaturalSize: ImageNaturalSize | null
  imageQuality: ImageQualityReport | null
  knownLengthMm: number
  referenceLengthPx: number | null
  mmPerPx: number | null
  welds: WeldMeasurementResult[]
  summary?: WeldSummaryStats
  draft?: MeasurementResult | null
  validations?: ValidationComparison[]
  validationSummary?: ValidationSummaryStats
}

/** Build a human-readable Korean measurement report. */
export function buildMeasurementReport(input: MeasurementReportInput): string {
  const summary = input.summary ?? computeLocalSummary(input.welds)
  const validations = input.validations ?? []
  const validationSummary =
    input.validationSummary ?? computeValidationSummary(validations)
  const resolution = input.imageNaturalSize
    ? `${input.imageNaturalSize.width} × ${input.imageNaturalSize.height} px`
    : '미확인'
  const mmPerPxText =
    input.mmPerPx !== null ? `${input.mmPerPx.toFixed(6)} mm/px` : '미설정'
  const referencePxText =
    input.referenceLengthPx !== null
      ? `${input.referenceLengthPx.toFixed(1)} px`
      : '미설정'
  const imageQualityText =
    input.imageQuality !== null
      ? `${input.imageQuality.overallImageQualityScore}/100`
      : '미분석'

  const lines: string[] = [
    'WeldMeasure AI 측정 리포트',
    '========================',
    '',
    `프로젝트명: WeldMeasure AI`,
    `분석 이미지: ${input.imageFileName ?? '이름 없음'}`,
    `분석 이미지 해상도: ${resolution}`,
    `이미지 품질 점수: ${imageQualityText}`,
    `기준선 픽셀 길이: ${referencePxText}`,
    `기준 실제 길이: ${input.knownLengthMm > 0 ? `${input.knownLengthMm} mm` : '기준 길이 미설정'}`,
    `변환 비율: ${mmPerPxText === '미설정' ? '기준 길이 미설정' : mmPerPxText}`,
    `저장된 용접부 개수: ${summary.count}개`,
    `수동 측정: ${summary.manualCount}개`,
    `ROI OpenCV 분석: ${summary.roiOpencvCount}개`,
    `검증 비교 개수: ${validationSummary.count}개`,
    '',
  ]

  if (input.imageQuality) {
    lines.push('이미지 품질 상세')
    lines.push('----------------')
    lines.push(`- 밝기: ${input.imageQuality.brightnessScore}`)
    lines.push(`- 대비: ${input.imageQuality.contrastScore}`)
    lines.push(`- 선명도: ${input.imageQuality.sharpnessScore}`)
    if (input.imageQuality.warnings.length > 0) {
      input.imageQuality.warnings.forEach((w) => lines.push(`- 경고: ${w}`))
    }
    lines.push('')
  }

  if (input.welds.length > 0) {
    lines.push('용접부별 결과')
    lines.push('------------')
    input.welds.forEach((weld) => {
      const lengthText =
        weld.actualLengthMm !== null
          ? `${weld.actualLengthMm.toFixed(2)} mm`
          : '길이 미환산 (캘리브레이션 없음)'
      lines.push(
        `- ${weld.label} [${measurementMethodLabel(weld.measurementMethod)}]: ${lengthText} (${weld.pixelLength.toFixed(1)} px), 신뢰도 ${weld.confidenceScore} (${weld.confidenceLabel})`,
      )
      if (weld.warnings.length > 0) {
        lines.push(`  경고 ${weld.warnings.length}건: ${weld.warnings.join(' / ')}`)
      }
    })
    lines.push('')
    lines.push('요약 통계')
    lines.push('--------')
    lines.push(`- 수동 측정: ${summary.manualCount}개`)
    lines.push(`- ROI OpenCV 분석: ${summary.roiOpencvCount}개`)
    lines.push(
      `- 평균 길이: ${summary.averageLengthMm !== null ? `${summary.averageLengthMm.toFixed(2)} mm` : '—'}`,
    )
    lines.push(
      `- 최소 길이: ${summary.minLengthMm !== null ? `${summary.minLengthMm.toFixed(2)} mm` : '—'}`,
    )
    lines.push(
      `- 최대 길이: ${summary.maxLengthMm !== null ? `${summary.maxLengthMm.toFixed(2)} mm` : '—'}`,
    )
    lines.push(
      `- 평균 신뢰도: ${summary.averageConfidence !== null ? `${summary.averageConfidence.toFixed(1)}` : '—'}`,
    )
    lines.push(`- 재측정 권장: ${summary.remeasureCount}개`)
    lines.push('')
  } else {
    lines.push('저장된 용접부가 없습니다.')
    lines.push('')
  }

  if (validations.length > 0) {
    lines.push('측정 검증 (Manual vs ROI OpenCV)')
    lines.push('-------------------------------')
    validations.forEach((c, index) => {
      const refLabel =
        input.welds.find((w) => w.id === c.referenceWeldId)?.label ??
        `기준#${index + 1}`
      const tgtLabel =
        input.welds.find((w) => w.id === c.targetWeldId)?.label ??
        `비교#${index + 1}`
      lines.push(
        `- ${refLabel}(${measurementMethodLabel(c.referenceMethod)}) → ${tgtLabel}(${measurementMethodLabel(c.targetMethod)}): 오차 ${c.absoluteErrorMm.toFixed(2)} mm (${c.percentError.toFixed(2)}%), 정확도 ${c.accuracyScore.toFixed(1)}, 판정 ${c.judgment}`,
      )
    })
    lines.push('')
    lines.push('검증 요약 통계')
    lines.push('-------------')
    lines.push(`- 비교 개수: ${validationSummary.count}개`)
    lines.push(
      `- 평균 절대 오차: ${validationSummary.averageAbsoluteErrorMm !== null ? `${validationSummary.averageAbsoluteErrorMm.toFixed(2)} mm` : '—'}`,
    )
    lines.push(
      `- 평균 오차율: ${validationSummary.averagePercentError !== null ? `${validationSummary.averagePercentError.toFixed(2)}%` : '—'}`,
    )
    lines.push(
      `- 평균 정확도 점수: ${validationSummary.averageAccuracyScore !== null ? validationSummary.averageAccuracyScore.toFixed(1) : '—'}`,
    )
    lines.push(`- 양호: ${validationSummary.goodCount}개`)
    lines.push(`- 참고 가능: ${validationSummary.referenceOkCount}개`)
    lines.push(`- 재측정 필요: ${validationSummary.remeasureCount}개`)
    lines.push('')
  }

  lines.push('종합 판단')
  lines.push('--------')
  lines.push(buildSummaryNarrative(input, summary, validationSummary))
  lines.push('')
  lines.push(`생성 시각: ${new Date().toLocaleString('ko-KR')}`)

  return lines.join('\n')
}

function buildSummaryNarrative(
  input: MeasurementReportInput,
  summary: WeldSummaryStats,
  validationSummary: ValidationSummaryStats,
): string {
  if (summary.count === 0) {
    return '아직 저장된 용접부 결과가 없어 종합 판단을 작성할 수 없습니다. 용접 경로를 측정한 뒤 저장해 주세요.'
  }

  const avgLen = summary.averageLengthMm?.toFixed(1) ?? '—'
  const avgConf = summary.averageConfidence?.toFixed(0) ?? '—'
  const confLabel =
    confidenceLabelFromScore(
      summary.averageConfidence !== null
        ? Math.round(summary.averageConfidence)
        : null,
    ) ?? '판정 불가'

  const remeasureLabels = input.welds
    .filter((w) => w.confidenceScore < 70)
    .map((w) => w.label)

  let text = `WeldMeasure AI 분석 결과, 총 ${summary.count}개의 용접부가 측정되었으며 평균 길이는 ${avgLen}mm로 계산되었습니다.`

  if (summary.manualCount > 0 && summary.roiOpencvCount > 0) {
    text +=
      ' 일부 용접부는 사용자가 직접 경로를 지정한 수동 측정 방식으로 계산되었고, 일부는 ROI 기반 OpenCV 후보 추출 방식으로 계산되었습니다.'
  } else if (summary.manualCount > 0) {
    text += ' 저장된 결과는 사용자가 직접 경로를 지정한 수동 측정 방식입니다.'
  } else {
    text += ' 저장된 결과는 ROI 기반 OpenCV 후보 추출 방식입니다.'
  }

  text += ` 수동 측정 ${summary.manualCount}개, ROI OpenCV 분석 ${summary.roiOpencvCount}개입니다.`

  if (input.imageQuality) {
    text += ` 이미지 품질 점수 ${input.imageQuality.overallImageQualityScore}점`
  }

  text += ` 및 기준선 길이를 반영한 평균 신뢰도는 ${avgConf}%(${confLabel})입니다.`

  if (remeasureLabels.length > 0) {
    text += ` ${remeasureLabels.join(', ')} 항목은 신뢰도가 낮아 재측정을 권장합니다.`
  } else {
    text += ' 저장된 모든 용접부가 참고 가능 이상의 신뢰도를 유지하고 있습니다.'
  }

  if (validationSummary.count > 0) {
    const avgErr =
      validationSummary.averagePercentError !== null
        ? validationSummary.averagePercentError.toFixed(1)
        : '—'
    text += ` 수동 측정값을 기준으로 ROI OpenCV 분석 결과를 비교한 결과, 평균 오차율은 ${avgErr}%로 나타났으며, 총 ${validationSummary.count}개 비교 항목 중 ${validationSummary.goodCount}개는 양호, ${validationSummary.referenceOkCount}개는 참고 가능, ${validationSummary.remeasureCount}개는 재측정 필요로 판단되었습니다.`
  }

  return text
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    try {
      const area = document.createElement('textarea')
      area.value = text
      area.setAttribute('readonly', '')
      area.style.position = 'fixed'
      area.style.left = '-9999px'
      document.body.appendChild(area)
      area.select()
      const ok = document.execCommand('copy')
      document.body.removeChild(area)
      return ok
    } catch {
      return false
    }
  }
}

export function downloadTextReport(
  text: string,
  filename = 'weldmeasure-report.txt',
): void {
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}
