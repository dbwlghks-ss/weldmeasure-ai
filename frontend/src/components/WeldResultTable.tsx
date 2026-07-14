import { Fragment, useState } from 'react'
import type { WeldMeasurementResult, WeldSummaryStats } from '../types/measurement'
import { measurementMethodLabel } from '../utils/geometry'

interface WeldResultTableProps {
  welds: WeldMeasurementResult[]
  summary: WeldSummaryStats
  onDelete: (id: string) => void
  onExportCsv: () => void
}

function formatMm(value: number | null): string {
  if (value === null) return '—'
  return value.toFixed(2)
}

function SummaryStat({
  label,
  value,
  tone = 'default',
}: {
  label: string
  value: string
  tone?: 'default' | 'warn'
}) {
  return (
    <div
      className={[
        'rounded-2xl border px-4 py-3',
        tone === 'warn'
          ? 'border-rose-200 bg-rose-50'
          : 'border-[#E5E7EB] bg-slate-50/80',
      ].join(' ')}
    >
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p
        className={[
          'mt-1 text-xl font-semibold tracking-tight',
          tone === 'warn' ? 'text-rose-800' : 'text-slate-900',
        ].join(' ')}
      >
        {value}
      </p>
    </div>
  )
}

export function WeldResultTable({
  welds,
  summary,
  onDelete,
  onExportCsv,
}: WeldResultTableProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null)

  return (
    <div className="saas-card p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold text-slate-950">
            Measurement Results
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            저장된 용접부 측정 결과와 요약 통계입니다.
          </p>
        </div>
        <button
          type="button"
          disabled={welds.length === 0}
          onClick={onExportCsv}
          className="saas-btn-secondary disabled:opacity-40"
        >
          CSV 내보내기
        </button>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <SummaryStat label="저장된 용접부" value={`${summary.count}`} />
        <SummaryStat
          label="평균 길이"
          value={
            summary.averageLengthMm !== null
              ? `${summary.averageLengthMm.toFixed(2)} mm`
              : '—'
          }
        />
        <SummaryStat
          label="평균 신뢰도"
          value={
            summary.averageConfidence !== null
              ? summary.averageConfidence.toFixed(1)
              : '—'
          }
        />
        <SummaryStat
          label="재측정 권장"
          value={`${summary.remeasureCount}`}
          tone={summary.remeasureCount > 0 ? 'warn' : 'default'}
        />
      </div>

      {welds.length === 0 ? (
        <p className="mt-4 rounded-2xl border border-dashed border-[#E5E7EB] bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
          저장된 측정 결과가 없습니다. 수동 측정 또는 ROI 후보를 저장하세요.
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-2xl border border-[#E5E7EB]">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="px-3 py-2.5 font-semibold">Weld ID</th>
                <th className="px-3 py-2.5 font-semibold">Method</th>
                <th className="px-3 py-2.5 font-semibold">Length(mm)</th>
                <th className="px-3 py-2.5 font-semibold">Confidence</th>
                <th className="px-3 py-2.5 font-semibold">Judgment</th>
                <th className="px-3 py-2.5 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {welds.map((weld) => {
                const open = expandedId === weld.id
                return (
                  <Fragment key={weld.id}>
                    <tr className="border-t border-[#E5E7EB] bg-white text-slate-800">
                      <td className="px-3 py-2.5 font-semibold text-indigo-800">
                        {weld.label}
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={
                            weld.measurementMethod === 'manual'
                              ? 'rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800'
                              : 'rounded-full bg-violet-50 px-2 py-0.5 text-xs font-semibold text-violet-800'
                          }
                        >
                          {measurementMethodLabel(weld.measurementMethod)}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">{formatMm(weld.actualLengthMm)}</td>
                      <td className="px-3 py-2.5">{weld.confidenceScore}</td>
                      <td className="px-3 py-2.5">{weld.confidenceLabel}</td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedId(open ? null : weld.id)
                            }
                            className="rounded-lg border border-[#E5E7EB] px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                          >
                            {open ? '접기' : '상세'}
                          </button>
                          <button
                            type="button"
                            onClick={() => onDelete(weld.id)}
                            className="rounded-lg border border-rose-200 px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                          >
                            삭제
                          </button>
                        </div>
                      </td>
                    </tr>
                    {open && (
                      <tr className="border-t border-slate-100 bg-slate-50 text-xs text-slate-600">
                        <td colSpan={6} className="px-3 py-2.5">
                          px {weld.pixelLength.toFixed(1)} · warnings{' '}
                          {weld.warnings.length}
                          {weld.warnings.length > 0
                            ? `: ${weld.warnings.join(' / ')}`
                            : ''}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
