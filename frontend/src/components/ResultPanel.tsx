import type {
  ConfidenceVerdict,
  ImageNaturalSize,
  MeasurementResult,
} from '../types/measurement'
import { confidenceVerdictLabel } from '../utils/geometry'

interface ResultPanelProps {
  knownLengthMm: number
  onKnownLengthChange: (value: number) => void
  imageNaturalSize: ImageNaturalSize | null
  result: MeasurementResult
  weldPointCount: number
  nextWeldLabel: string
  canSave: boolean
  onSave: () => void
}

function formatMm(value: number | null): string {
  if (value === null) return '—'
  return `${value.toFixed(2)} mm`
}

function formatPx(value: number | null): string {
  if (value === null) return '—'
  return `${value.toFixed(1)} px`
}

function formatRatio(value: number | null): string {
  if (value === null) return '—'
  return `${value.toFixed(6)} mm/px`
}

function verdictTone(verdict: ConfidenceVerdict): string {
  switch (verdict) {
    case 'reliable':
      return 'text-teal-800'
    case 'reference':
      return 'text-amber-700'
    case 'remeasure':
      return 'text-rose-700'
    default:
      return 'text-slate-500'
  }
}

function Row({
  label,
  value,
  emphasize = false,
}: {
  label: string
  value: string
  emphasize?: boolean
}) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-slate-500">{label}</dt>
      <dd
        className={
          emphasize
            ? 'font-[family-name:var(--font-display)] text-base font-semibold text-slate-900'
            : 'font-medium text-slate-800'
        }
      >
        {value}
      </dd>
    </div>
  )
}

export function ResultPanel({
  knownLengthMm,
  onKnownLengthChange,
  imageNaturalSize,
  result,
  weldPointCount,
  nextWeldLabel,
  canSave,
  onSave,
}: ResultPanelProps) {
  const resolution = imageNaturalSize
    ? `${imageNaturalSize.width} × ${imageNaturalSize.height} px`
    : '—'

  const confidenceText =
    result.confidenceScore === null ? '—' : `${result.confidenceScore}`

  return (
    <aside className="flex h-full flex-col gap-4 rounded-lg border border-slate-200 bg-white/90 p-5 shadow-sm backdrop-blur">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
          기준 치수
        </p>
        <label className="mt-2 block">
          <span className="text-sm font-medium text-slate-700">
            알려진 길이 (mm)
          </span>
          <input
            type="number"
            min={0}
            step="0.01"
            value={knownLengthMm || ''}
            placeholder="예: 50"
            onChange={(event) => {
              const next = Number(event.target.value)
              onKnownLengthChange(Number.isFinite(next) ? next : 0)
            }}
            className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none ring-blue-600/20 placeholder:text-slate-400 focus:border-blue-600 focus:ring-2"
          />
        </label>
        <p className="mt-2 text-xs leading-relaxed text-slate-500">
          CAD 도면 치수 또는 직접 측정한 기준 길이를 입력하세요. 캘리브레이션은
          여러 용접부 저장에 재사용됩니다.
        </p>
      </div>

      <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
        <p className="text-sm font-semibold text-slate-800">현재 측정 (초안)</p>
        <dl className="mt-3 space-y-2 text-sm">
          <Row label="이미지 해상도" value={resolution} />
          <Row label="기준선 픽셀 길이" value={formatPx(result.referenceLengthPx)} />
          <Row label="기준선 실제 길이" value={formatMm(result.referenceLengthMm)} />
          <Row label="변환 비율" value={formatRatio(result.mmPerPx)} />
          <Row label="용접 경로 점" value={`${weldPointCount}개`} />
          <Row label="용접 경로 픽셀 길이" value={formatPx(result.weldLengthPx)} />
          <Row
            label="용접 경로 실제 길이"
            value={formatMm(result.weldLengthMm)}
            emphasize
          />
          <Row label="다음 저장 ID" value={nextWeldLabel} />
        </dl>
      </div>

      <button
        type="button"
        disabled={!canSave}
        onClick={onSave}
        className="w-full rounded-md bg-blue-700 px-3 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
      >
        측정 결과 저장 ({nextWeldLabel})
      </button>
      {!canSave && (
        <p className="-mt-2 text-[11px] leading-relaxed text-slate-500">
          기준 캘리브레이션이 완료되고 용접 경로 점이 2개 이상일 때 저장할 수
          있습니다.
        </p>
      )}

      <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
        <p className="text-sm font-semibold text-slate-800">측정 상태</p>
        <p className="mt-2 text-sm font-semibold text-slate-900">
          {result.statusLabel}
        </p>
        {result.warnings.length > 0 && (
          <ul className="mt-3 space-y-1.5 border-t border-slate-200 pt-3">
            {result.warnings.map((warning) => (
              <li key={warning} className="text-xs leading-relaxed text-amber-800">
                ⚠ {warning}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-md border border-slate-200 bg-[linear-gradient(135deg,#f8fafc_0%,#e2e8f0_100%)] p-3">
        <p className="text-sm font-semibold text-slate-800">현재 경로 신뢰도</p>
        <div className="mt-3 flex items-end justify-between gap-3">
          <div>
            <p className="font-[family-name:var(--font-display)] text-3xl font-semibold tracking-tight text-slate-900">
              {confidenceText}
              {result.confidenceScore !== null && (
                <span className="ml-1 text-base font-medium text-slate-500">
                  / 100
                </span>
              )}
            </p>
            <p
              className={`mt-1 text-sm font-semibold ${verdictTone(result.confidenceVerdict)}`}
            >
              {confidenceVerdictLabel(result.confidenceVerdict)}
            </p>
          </div>
          <p className="max-w-[9rem] text-right text-[11px] leading-relaxed text-slate-500">
            85↑ 신뢰 가능 · 70↑ 참고 가능 · 70↓ 재측정 권장
          </p>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded bg-slate-200">
          <div
            className="h-full rounded bg-blue-600 transition-all duration-300"
            style={{
              width: `${result.confidenceScore ?? 0}%`,
            }}
          />
        </div>
      </div>
    </aside>
  )
}
