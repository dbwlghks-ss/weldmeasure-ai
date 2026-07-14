import type {
  ValidationComparison,
  ValidationJudgment,
  ValidationSummaryStats,
  WeldMeasurementResult,
} from '../types/measurement'
import { measurementMethodLabel } from './geometry'

/** Live (unsaved) comparison metrics between two mm lengths. */
export interface ValidationComputeResult {
  referenceLengthMm: number
  targetLengthMm: number
  absoluteErrorMm: number
  percentError: number
  accuracyScore: number
  judgment: ValidationJudgment
}

export function judgmentFromPercentError(
  percentError: number,
): ValidationJudgment {
  if (percentError <= 5) return '양호'
  if (percentError <= 10) return '참고 가능'
  return '재측정 필요'
}

/**
 * Compare two actual lengths in mm.
 * Returns null when reference length is zero (division by zero).
 */
export function computeValidationMetrics(
  referenceLengthMm: number,
  targetLengthMm: number,
): ValidationComputeResult | null {
  if (referenceLengthMm === 0) return null

  const absoluteErrorMm = Math.abs(targetLengthMm - referenceLengthMm)
  const percentError = (absoluteErrorMm / Math.abs(referenceLengthMm)) * 100
  const accuracyScore = Math.max(0, 100 - percentError)

  return {
    referenceLengthMm,
    targetLengthMm,
    absoluteErrorMm,
    percentError,
    accuracyScore,
    judgment: judgmentFromPercentError(percentError),
  }
}

export function createValidationComparison(input: {
  reference: WeldMeasurementResult
  target: WeldMeasurementResult
  metrics: ValidationComputeResult
}): ValidationComparison {
  const { reference, target, metrics } = input
  return {
    id: crypto.randomUUID(),
    referenceWeldId: reference.id,
    targetWeldId: target.id,
    referenceMethod: reference.measurementMethod,
    targetMethod: target.measurementMethod,
    referenceLengthMm: metrics.referenceLengthMm,
    targetLengthMm: metrics.targetLengthMm,
    absoluteErrorMm: metrics.absoluteErrorMm,
    percentError: metrics.percentError,
    accuracyScore: metrics.accuracyScore,
    judgment: metrics.judgment,
    createdAt: new Date().toISOString(),
  }
}

export function computeValidationSummary(
  comparisons: ValidationComparison[],
): ValidationSummaryStats {
  if (comparisons.length === 0) {
    return {
      count: 0,
      averageAbsoluteErrorMm: null,
      averagePercentError: null,
      averageAccuracyScore: null,
      goodCount: 0,
      referenceOkCount: 0,
      remeasureCount: 0,
    }
  }

  const n = comparisons.length
  const sumAbs = comparisons.reduce((a, c) => a + c.absoluteErrorMm, 0)
  const sumPct = comparisons.reduce((a, c) => a + c.percentError, 0)
  const sumScore = comparisons.reduce((a, c) => a + c.accuracyScore, 0)

  return {
    count: n,
    averageAbsoluteErrorMm: sumAbs / n,
    averagePercentError: sumPct / n,
    averageAccuracyScore: sumScore / n,
    goodCount: comparisons.filter((c) => c.judgment === '양호').length,
    referenceOkCount: comparisons.filter((c) => c.judgment === '참고 가능')
      .length,
    remeasureCount: comparisons.filter((c) => c.judgment === '재측정 필요')
      .length,
  }
}

function escapeCsvCell(value: string | number): string {
  const text = String(value)
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`
  }
  return text
}

function weldLabelById(
  welds: WeldMeasurementResult[],
  id: string,
): string {
  return welds.find((w) => w.id === id)?.label ?? id.slice(0, 8)
}

export function buildValidationCsv(
  comparisons: ValidationComparison[],
  welds: WeldMeasurementResult[],
): string {
  const header = [
    'Reference Weld ID',
    'Target Weld ID',
    'Reference Method',
    'Target Method',
    'Reference Length(mm)',
    'Target Length(mm)',
    'Absolute Error(mm)',
    'Percent Error(%)',
    'Accuracy Score',
    'Judgment',
  ].join(',')

  const rows = comparisons.map((c) =>
    [
      escapeCsvCell(weldLabelById(welds, c.referenceWeldId)),
      escapeCsvCell(weldLabelById(welds, c.targetWeldId)),
      escapeCsvCell(measurementMethodLabel(c.referenceMethod)),
      escapeCsvCell(measurementMethodLabel(c.targetMethod)),
      escapeCsvCell(c.referenceLengthMm.toFixed(4)),
      escapeCsvCell(c.targetLengthMm.toFixed(4)),
      escapeCsvCell(c.absoluteErrorMm.toFixed(4)),
      escapeCsvCell(c.percentError.toFixed(4)),
      escapeCsvCell(c.accuracyScore.toFixed(2)),
      escapeCsvCell(c.judgment),
    ].join(','),
  )

  return [header, ...rows].join('\n')
}

export function downloadValidationCsv(
  comparisons: ValidationComparison[],
  welds: WeldMeasurementResult[],
  filename = 'weldmeasure-validation-results.csv',
): void {
  const csv = buildValidationCsv(comparisons, welds)
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

export function judgmentToneClass(judgment: ValidationJudgment): string {
  if (judgment === '양호') return 'bg-emerald-50 text-emerald-800'
  if (judgment === '참고 가능') return 'bg-amber-50 text-amber-800'
  return 'bg-rose-50 text-rose-800'
}
