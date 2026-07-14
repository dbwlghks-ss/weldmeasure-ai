import { useEffect, useMemo, useState } from 'react'
import type {
  ValidationComparison,
  ValidationSummaryStats,
  WeldMeasurementResult,
} from '../types/measurement'
import { measurementMethodLabel } from '../utils/geometry'
import {
  computeValidationMetrics,
  createValidationComparison,
  judgmentToneClass,
} from '../utils/validation'

interface ValidationPanelProps {
  welds: WeldMeasurementResult[]
  comparisons: ValidationComparison[]
  summary: ValidationSummaryStats
  /** False when reference length has not been confirmed */
  calibrationReady?: boolean
  onSave: (comparison: ValidationComparison) => void
  onDelete: (id: string) => void
  onExportCsv: () => void
}

function formatMm(value: number | null): string {
  if (value === null) return '—'
  return value.toFixed(2)
}

function formatPct(value: number | null): string {
  if (value === null) return '—'
  return value.toFixed(2)
}

function weldOptionLabel(weld: WeldMeasurementResult): string {
  const mm =
    weld.actualLengthMm !== null
      ? `${weld.actualLengthMm.toFixed(2)} mm`
      : '길이 없음'
  return `${weld.label} · ${measurementMethodLabel(weld.measurementMethod)} · ${mm}`
}

function labelForWeldId(
  welds: WeldMeasurementResult[],
  id: string,
): string {
  return welds.find((w) => w.id === id)?.label ?? '삭제됨'
}

export function ValidationPanel({
  welds,
  comparisons,
  summary,
  calibrationReady = true,
  onSave,
  onDelete,
  onExportCsv,
}: ValidationPanelProps) {
  const [open, setOpen] = useState(false)
  const [referenceId, setReferenceId] = useState('')
  const [targetId, setTargetId] = useState('')

  useEffect(() => {
    const ids = new Set(welds.map((w) => w.id))
    if (referenceId && !ids.has(referenceId)) setReferenceId('')
    if (targetId && !ids.has(targetId)) setTargetId('')
  }, [welds, referenceId, targetId])

  useEffect(() => {
    if (welds.length === 0) return
    if (!referenceId) {
      const preferred =
        welds.find(
          (w) =>
            w.measurementMethod === 'manual' && w.actualLengthMm !== null,
        ) ??
        welds.find((w) => w.actualLengthMm !== null) ??
        welds[0]
      if (preferred) setReferenceId(preferred.id)
    }
    if (!targetId) {
      const preferred =
        welds.find(
          (w) =>
            w.measurementMethod === 'roi-opencv' &&
            w.actualLengthMm !== null &&
            w.id !== referenceId,
        ) ??
        welds.find(
          (w) => w.actualLengthMm !== null && w.id !== referenceId,
        ) ??
        welds.find((w) => w.id !== referenceId)
      if (preferred) setTargetId(preferred.id)
    }
    // Only seed defaults when ids are empty; avoid fighting user selection
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [welds])

  const reference = welds.find((w) => w.id === referenceId) ?? null
  const target = welds.find((w) => w.id === targetId) ?? null

  const missingLength =
    Boolean(reference && reference.actualLengthMm === null) ||
    Boolean(target && target.actualLengthMm === null)

  const sameWeld =
    Boolean(referenceId) && Boolean(targetId) && referenceId === targetId

  const preview = useMemo(() => {
    if (
      !reference ||
      !target ||
      reference.actualLengthMm === null ||
      target.actualLengthMm === null ||
      sameWeld
    ) {
      return null
    }
    return computeValidationMetrics(
      reference.actualLengthMm,
      target.actualLengthMm,
    )
  }, [reference, target, sameWeld])

  const canSave =
    calibrationReady &&
    Boolean(reference) &&
    Boolean(target) &&
    !sameWeld &&
    !missingLength &&
    preview !== null

  const handleSave = () => {
    if (!calibrationReady) return
    if (!reference || !target || !preview || !canSave) return
    onSave(
      createValidationComparison({
        reference,
        target,
        metrics: preview,
      }),
    )
  }

  return (
    <div className="saas-card space-y-4 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="text-left"
        >
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
            측정 검증 · 비교 {open ? '▾' : '▸'}
          </p>
          <p className="mt-1 text-sm font-semibold text-slate-900">
            Manual / ROI 길이 오차율 검증
          </p>
        </button>
        <button
          type="button"
          disabled={comparisons.length === 0}
          onClick={onExportCsv}
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-blue-600 hover:text-blue-800 disabled:cursor-not-allowed disabled:opacity-40"
        >
          검증 CSV 내보내기
        </button>
      </div>

      {!open ? (
        <p className="text-xs text-slate-500">
          저장된 비교 {summary.count}건 · 평균 오차율{' '}
          {formatPct(summary.averagePercentError)}%
        </p>
      ) : (
        <>
          {!calibrationReady && (
            <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
              캘리브레이션이 완료되지 않았습니다. 기준 길이를 설정한 뒤 Manual /
              ROI mm 비교를 사용하세요.
            </p>
          )}

          <p className="text-xs leading-relaxed text-slate-600">
            기준값(보통 Manual)과 비교값(보통 ROI OpenCV)을 선택해 오차율과
            정확도 점수를 계산합니다. Manual끼리·ROI끼리 비교도 가능합니다.
          </p>

          {welds.length < 2 ? (
            <p className="rounded-md border border-dashed border-slate-200 bg-slate-50 px-3 py-4 text-center text-xs text-slate-500">
              비교하려면 저장된 용접부가 2개 이상 필요합니다.
            </p>
          ) : (
            <div className={`space-y-3 ${!calibrationReady ? 'opacity-50 pointer-events-none' : ''}`}>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs">
                  <span className="font-semibold text-slate-700">기준값</span>
                  <select
                    value={referenceId}
                    onChange={(e) => setReferenceId(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                  >
                    <option value="">선택…</option>
                    {welds.map((w) => (
                      <option key={w.id} value={w.id}>
                        {weldOptionLabel(w)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs">
                  <span className="font-semibold text-slate-700">비교값</span>
                  <select
                    value={targetId}
                    onChange={(e) => setTargetId(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                  >
                    <option value="">선택…</option>
                    {welds.map((w) => (
                      <option key={w.id} value={w.id}>
                        {weldOptionLabel(w)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {sameWeld && (
                <p className="text-xs text-rose-700" role="status">
                  기준값과 비교값이 같은 W 항목입니다. 다른 항목을 선택하세요.
                </p>
              )}
              {missingLength && !sameWeld && (
                <p className="text-xs text-amber-800" role="status">
                  실제 길이 값이 없어 비교할 수 없습니다. 캘리브레이션 후
                  저장된 결과만 비교하세요.
                </p>
              )}

              {preview && (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <MetricCard
                    label="기준 길이"
                    value={`${preview.referenceLengthMm.toFixed(2)} mm`}
                  />
                  <MetricCard
                    label="비교 길이"
                    value={`${preview.targetLengthMm.toFixed(2)} mm`}
                  />
                  <MetricCard
                    label="절대 오차"
                    value={`${preview.absoluteErrorMm.toFixed(2)} mm`}
                  />
                  <MetricCard
                    label="오차율"
                    value={`${preview.percentError.toFixed(2)} %`}
                  />
                  <MetricCard
                    label="정확도 점수"
                    value={preview.accuracyScore.toFixed(1)}
                  />
                  <MetricCard
                    label="판정"
                    value={preview.judgment}
                    tone={preview.judgment}
                  />
                </div>
              )}

              <button
                type="button"
                disabled={!canSave}
                onClick={handleSave}
                className="rounded-md bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
              >
                비교 결과 저장
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <SummaryCard label="비교 개수" value={`${summary.count}`} />
            <SummaryCard
              label="평균 절대 오차"
              value={`${formatMm(summary.averageAbsoluteErrorMm)} mm`}
            />
            <SummaryCard
              label="평균 오차율"
              value={`${formatPct(summary.averagePercentError)} %`}
            />
            <SummaryCard
              label="평균 정확도"
              value={formatPct(summary.averageAccuracyScore)}
            />
            <SummaryCard label="양호" value={`${summary.goodCount}개`} />
            <SummaryCard
              label="재측정 필요"
              value={`${summary.remeasureCount}개`}
              highlight={summary.remeasureCount > 0}
            />
          </div>

          {comparisons.length === 0 ? (
            <p className="rounded-md border border-dashed border-slate-200 bg-slate-50 px-3 py-4 text-center text-xs text-slate-500">
              아직 저장된 비교 결과가 없습니다.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-md border border-slate-200">
              <table className="min-w-full text-left text-xs">
                <thead className="bg-slate-100 text-slate-600">
                  <tr>
                    <th className="px-2.5 py-2 font-semibold">기준 W</th>
                    <th className="px-2.5 py-2 font-semibold">비교 W</th>
                    <th className="px-2.5 py-2 font-semibold">기준 방식</th>
                    <th className="px-2.5 py-2 font-semibold">비교 방식</th>
                    <th className="px-2.5 py-2 font-semibold">기준 길이</th>
                    <th className="px-2.5 py-2 font-semibold">비교 길이</th>
                    <th className="px-2.5 py-2 font-semibold">절대 오차</th>
                    <th className="px-2.5 py-2 font-semibold">오차율</th>
                    <th className="px-2.5 py-2 font-semibold">정확도</th>
                    <th className="px-2.5 py-2 font-semibold">판정</th>
                    <th className="px-2.5 py-2 font-semibold">삭제</th>
                  </tr>
                </thead>
                <tbody>
                  {comparisons.map((c) => (
                    <tr
                      key={c.id}
                      className="border-t border-slate-200 bg-white text-slate-800"
                    >
                      <td className="px-2.5 py-2 font-semibold text-blue-800">
                        {labelForWeldId(welds, c.referenceWeldId)}
                      </td>
                      <td className="px-2.5 py-2 font-semibold text-blue-800">
                        {labelForWeldId(welds, c.targetWeldId)}
                      </td>
                      <td className="px-2.5 py-2">
                        {measurementMethodLabel(c.referenceMethod)}
                      </td>
                      <td className="px-2.5 py-2">
                        {measurementMethodLabel(c.targetMethod)}
                      </td>
                      <td className="px-2.5 py-2">
                        {c.referenceLengthMm.toFixed(2)}
                      </td>
                      <td className="px-2.5 py-2">
                        {c.targetLengthMm.toFixed(2)}
                      </td>
                      <td className="px-2.5 py-2">
                        {c.absoluteErrorMm.toFixed(2)}
                      </td>
                      <td className="px-2.5 py-2">
                        {c.percentError.toFixed(2)}%
                      </td>
                      <td className="px-2.5 py-2">
                        {c.accuracyScore.toFixed(1)}
                      </td>
                      <td className="px-2.5 py-2">
                        <span
                          className={`rounded px-1.5 py-0.5 font-medium ${judgmentToneClass(c.judgment)}`}
                        >
                          {c.judgment}
                        </span>
                      </td>
                      <td className="px-2.5 py-2">
                        <button
                          type="button"
                          onClick={() => onDelete(c.id)}
                          className="rounded border border-rose-200 px-2 py-0.5 text-[11px] font-medium text-rose-700 hover:bg-rose-50"
                        >
                          삭제
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  )
}

function MetricCard({
  label,
  value,
  tone,
}: {
  label: string
  value: string
  tone?: string
}) {
  const toneClass =
    tone === '양호'
      ? 'border-emerald-200 bg-emerald-50'
      : tone === '참고 가능'
        ? 'border-amber-200 bg-amber-50'
        : tone === '재측정 필요'
          ? 'border-rose-200 bg-rose-50'
          : 'border-slate-200 bg-slate-50'

  return (
    <div className={`rounded-md border px-2.5 py-2 ${toneClass}`}>
      <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
        {label}
      </p>
      <p className="mt-0.5 text-sm font-semibold text-slate-900">{value}</p>
    </div>
  )
}

function SummaryCard({
  label,
  value,
  highlight = false,
}: {
  label: string
  value: string
  highlight?: boolean
}) {
  return (
    <div
      className={[
        'rounded-md border px-2.5 py-2',
        highlight
          ? 'border-rose-200 bg-rose-50'
          : 'border-slate-200 bg-slate-50',
      ].join(' ')}
    >
      <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
        {label}
      </p>
      <p
        className={[
          'mt-0.5 text-sm font-semibold',
          highlight ? 'text-rose-800' : 'text-slate-900',
        ].join(' ')}
      >
        {value}
      </p>
    </div>
  )
}
