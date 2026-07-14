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

function formatScore(value: number | null): string {
  if (value === null) return '—'
  return value.toFixed(1)
}

export function WeldResultTable({
  welds,
  summary,
  onDelete,
  onExportCsv,
}: WeldResultTableProps) {
  return (
    <div className="space-y-4 rounded-lg border border-slate-200 bg-white/90 p-4 shadow-sm backdrop-blur">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
            저장된 용접부
          </p>
          <p className="mt-1 text-sm font-semibold text-slate-900">
            {welds.length}개 저장됨
            <span className="ml-2 text-xs font-medium text-slate-500">
              Manual {summary.manualCount} · ROI OpenCV {summary.roiOpencvCount}
            </span>
          </p>
        </div>
        <button
          type="button"
          disabled={welds.length === 0}
          onClick={onExportCsv}
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-blue-600 hover:text-blue-800 disabled:cursor-not-allowed disabled:opacity-40"
        >
          CSV 내보내기
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <SummaryCard label="개수" value={`${summary.count}`} />
        <SummaryCard label="Manual" value={`${summary.manualCount}`} />
        <SummaryCard label="ROI OpenCV" value={`${summary.roiOpencvCount}`} />
        <SummaryCard label="평균 길이" value={`${formatMm(summary.averageLengthMm)} mm`} />
        <SummaryCard
          label="평균 신뢰도"
          value={formatScore(summary.averageConfidence)}
        />
        <SummaryCard
          label="재측정 권장"
          value={`${summary.remeasureCount}개`}
          highlight={summary.remeasureCount > 0}
        />
      </div>

      {welds.length === 0 ? (
        <p className="rounded-md border border-dashed border-slate-200 bg-slate-50 px-3 py-6 text-center text-xs text-slate-500">
          아직 저장된 용접부가 없습니다. 수동 경로 저장 또는 ROI 분석 결과 저장을
          사용하세요.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-md border border-slate-200">
          <table className="min-w-full text-left text-xs">
            <thead className="bg-slate-100 text-slate-600">
              <tr>
                <th className="px-2.5 py-2 font-semibold">Weld ID</th>
                <th className="px-2.5 py-2 font-semibold">방식</th>
                <th className="px-2.5 py-2 font-semibold">길이(mm)</th>
                <th className="px-2.5 py-2 font-semibold">픽셀(px)</th>
                <th className="px-2.5 py-2 font-semibold">신뢰도</th>
                <th className="px-2.5 py-2 font-semibold">판정</th>
                <th className="px-2.5 py-2 font-semibold">경고</th>
                <th className="px-2.5 py-2 font-semibold">삭제</th>
              </tr>
            </thead>
            <tbody>
              {welds.map((weld) => (
                <tr
                  key={weld.id}
                  className="border-t border-slate-200 bg-white text-slate-800"
                >
                  <td className="px-2.5 py-2 font-semibold text-blue-800">
                    {weld.label}
                  </td>
                  <td className="px-2.5 py-2">
                    <span
                      className={
                        weld.measurementMethod === 'manual'
                          ? 'rounded bg-amber-50 px-1.5 py-0.5 font-medium text-amber-800'
                          : 'rounded bg-emerald-50 px-1.5 py-0.5 font-medium text-emerald-800'
                      }
                    >
                      {measurementMethodLabel(weld.measurementMethod)}
                    </span>
                  </td>
                  <td className="px-2.5 py-2">
                    {weld.actualLengthMm !== null
                      ? weld.actualLengthMm.toFixed(2)
                      : '—'}
                  </td>
                  <td className="px-2.5 py-2">{weld.pixelLength.toFixed(1)}</td>
                  <td className="px-2.5 py-2">{weld.confidenceScore}</td>
                  <td className="px-2.5 py-2">{weld.confidenceLabel}</td>
                  <td className="px-2.5 py-2">{weld.warnings.length}</td>
                  <td className="px-2.5 py-2">
                    <button
                      type="button"
                      onClick={() => onDelete(weld.id)}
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
