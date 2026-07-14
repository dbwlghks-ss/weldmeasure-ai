import type {
  ImageNaturalSize,
  ImageQualityReport,
  MeasurementResult,
  WeldMeasurementResult,
  WeldSummaryStats,
} from '../types/measurement'
import { confidenceLabelFromScore } from './confidence'

function computeLocalSummary(welds: WeldMeasurementResult[]): WeldSummaryStats {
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
  return {
    count: welds.length,
    averageLengthMm: lengths.reduce((a, b) => a + b, 0) / welds.length,
    minLengthMm: Math.min(...lengths),
    maxLengthMm: Math.max(...lengths),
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
}

/** Build a human-readable Korean measurement report. */
export function buildMeasurementReport(input: MeasurementReportInput): string {
  const summary = input.summary ?? computeLocalSummary(input.welds)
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
    `기준 실제 길이: ${input.knownLengthMm > 0 ? `${input.knownLengthMm} mm` : '미입력'}`,
    `변환 비율: ${mmPerPxText}`,
    `저장된 용접부 개수: ${summary.count}개`,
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
      lines.push(
        `- ${weld.label}: ${weld.actualLengthMm.toFixed(2)} mm (${weld.pixelLength.toFixed(1)} px), 신뢰도 ${weld.confidenceScore} (${weld.confidenceLabel})`,
      )
      if (weld.warnings.length > 0) {
        lines.push(`  경고 ${weld.warnings.length}건: ${weld.warnings.join(' / ')}`)
      }
    })
    lines.push('')
    lines.push('요약 통계')
    lines.push('--------')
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

  lines.push('종합 판단')
  lines.push('--------')
  lines.push(buildSummaryNarrative(input, summary))
  lines.push('')
  lines.push(`생성 시각: ${new Date().toLocaleString('ko-KR')}`)

  return lines.join('\n')
}

function buildSummaryNarrative(
  input: MeasurementReportInput,
  summary: WeldSummaryStats,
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

  let text = `WeldMeasure AI 분석 결과, 총 ${summary.count}개의 용접부가 측정되었으며 평균 길이는 ${avgLen}mm로 계산되었습니다. 기준 치수 기반 픽셀-mm 변환을 적용하였고`

  if (input.imageQuality) {
    text += `, 이미지 품질 점수 ${input.imageQuality.overallImageQualityScore}점`
  }

  text += ` 및 기준선 길이를 반영한 평균 신뢰도는 ${avgConf}%(${confLabel})입니다.`

  if (remeasureLabels.length > 0) {
    text += ` ${remeasureLabels.join(', ')} 항목은 신뢰도가 낮아 재측정을 권장합니다.`
  } else {
    text += ' 저장된 모든 용접부가 참고 가능 이상의 신뢰도를 유지하고 있습니다.'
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
