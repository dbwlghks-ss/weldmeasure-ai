import type {
  ConfidenceAssessment,
  ConfidenceBreakdown,
  ImageNaturalSize,
  ImageQualityReport,
  MeasurementResult,
} from '../types/measurement'

interface ResultPanelProps {
  knownLengthMm: number
  onKnownLengthChange: (value: number) => void
  imageNaturalSize: ImageNaturalSize | null
  imageQuality: ImageQualityReport | null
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

function barColor(score: number | null): string {
  if (score === null) return 'bg-slate-300'
  if (score >= 85) return 'bg-teal-600'
  if (score >= 70) return 'bg-amber-500'
  return 'bg-rose-500'
}

function ScoreMeter({
  label,
  assessment,
  emphasize = false,
}: {
  label: string
  assessment: ConfidenceAssessment
  emphasize?: boolean
}) {
  const score = assessment.score
  return (
    <div className={emphasize ? 'rounded-md border border-blue-200 bg-blue-50/70 p-2.5' : ''}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-slate-600">{label}</p>
        <p className="text-xs font-semibold text-slate-900">
          {score === null ? '—' : `${score}`}
          {assessment.label ? (
            <span className="ml-1 font-medium text-slate-500">
              · {assessment.label}
            </span>
          ) : null}
        </p>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded bg-slate-200">
        <div
          className={`h-full rounded transition-all duration-300 ${barColor(score)}`}
          style={{ width: `${score ?? 0}%` }}
        />
      </div>
    </div>
  )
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
  imageQuality,
  result,
  weldPointCount,
  nextWeldLabel,
  canSave,
  onSave,
}: ResultPanelProps) {
  const resolution = imageNaturalSize
    ? `${imageNaturalSize.width} × ${imageNaturalSize.height} px`
    : '—'

  const breakdown: ConfidenceBreakdown = result.confidenceBreakdown
  const allWarnings = result.warnings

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
          <Row
            label="이미지 품질"
            value={
              imageQuality
                ? `${imageQuality.overallImageQualityScore}/100`
                : '분석 중…'
            }
          />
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
      </div>

      <div className="rounded-md border border-slate-200 bg-[linear-gradient(135deg,#f8fafc_0%,#e2e8f0_100%)] p-3">
        <p className="text-sm font-semibold text-slate-800">신뢰도 상세</p>
        <div className="mt-3 space-y-3">
          <ScoreMeter label="이미지 품질 점수" assessment={breakdown.imageQuality} />
          <ScoreMeter label="캘리브레이션 신뢰도" assessment={breakdown.calibration} />
          <ScoreMeter label="현재 측정 신뢰도" assessment={breakdown.measurement} />
          <ScoreMeter
            label="종합 신뢰도"
            assessment={breakdown.overall}
            emphasize
          />
        </div>
        {imageQuality && (
          <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-200 pt-3 text-[11px]">
            <div>
              <dt className="text-slate-500">밝기</dt>
              <dd className="font-semibold text-slate-800">
                {imageQuality.brightnessScore}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">대비</dt>
              <dd className="font-semibold text-slate-800">
                {imageQuality.contrastScore}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">선명도</dt>
              <dd className="font-semibold text-slate-800">
                {imageQuality.sharpnessScore}
              </dd>
            </div>
          </dl>
        )}
      </div>

      {allWarnings.length > 0 && (
        <div className="rounded-md border border-amber-300 bg-amber-50 p-3">
          <p className="text-sm font-semibold text-amber-950">경고 메시지</p>
          <ul className="mt-2 space-y-1.5">
            {allWarnings.map((warning) => (
              <li
                key={warning}
                className="text-xs leading-relaxed text-amber-900"
              >
                ⚠ {warning}
              </li>
            ))}
          </ul>
        </div>
      )}
    </aside>
  )
}
