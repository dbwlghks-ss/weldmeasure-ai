import type {
  BackendConfidenceLabel,
  BackendWeldRoiResponse,
} from '../types/api'
import type { ImageRoi } from '../types/measurement'

interface WeldRoiAnalysisPanelProps {
  roi: ImageRoi | null
  hasImage: boolean
  mmPerPx: number | null
  isAnalyzing: boolean
  error: string | null
  result: BackendWeldRoiResponse | null
  nextWeldLabel: string
  canSaveResult: boolean
  canImportToManual: boolean
  onAnalyze: () => void
  onClearResult: () => void
  onImportToManual: () => void
  onSaveResult: () => void
  compact?: boolean
}

function labelTone(label: BackendConfidenceLabel): string {
  switch (label) {
    case '신뢰 가능':
      return 'text-teal-800'
    case '참고 가능':
      return 'text-teal-800'
    case '수동 확인 권장':
      return 'text-amber-700'
    case '재측정 권장':
      return 'text-rose-700'
  }
}

function barColor(score: number): string {
  if (score >= 85) return 'bg-teal-600'
  if (score >= 70) return 'bg-amber-500'
  return 'bg-rose-500'
}

export function WeldRoiAnalysisPanel({
  roi,
  hasImage,
  mmPerPx,
  isAnalyzing,
  error,
  result,
  nextWeldLabel,
  canSaveResult,
  canImportToManual,
  onAnalyze,
  onClearResult,
  onImportToManual,
  onSaveResult,
  compact = false,
}: WeldRoiAnalysisPanelProps) {
  const canAnalyze = Boolean(hasImage && roi && roi.width > 0 && roi.height > 0)
  const lowConfidence = Boolean(result && result.confidence_score < 70)
  const pointCount = result?.centerline_points?.length ?? 0

  return (
    <div
      className={
        compact
          ? 'space-y-2'
          : 'rounded-lg border border-slate-200 bg-white p-4 shadow-sm'
      }
    >
      <div className={compact ? '' : 'mb-2'}>
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-violet-600">
          ROI OpenCV 후보 분석
        </p>
        <p className="mt-1 text-xs leading-relaxed text-slate-600">
          ROI 내부에서 용접부 후보를 추출합니다. OpenCV 결과는 참고용이며,
          정확한 저장 전 수동 확인을 권장합니다.
        </p>
      </div>

      <p className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] leading-relaxed text-amber-950">
        ROI는 용접부 주변만 최대한 좁게 선택하세요. 주변 모서리, 반사광, 볼트,
        배경 선이 포함되면 길이 추정 오차가 커질 수 있습니다.
      </p>

      <dl className="mt-2 grid gap-2 text-xs text-slate-700">
        <div className="rounded border border-slate-200 bg-slate-50 px-2.5 py-2">
          <dt className="text-slate-500">ROI 좌표</dt>
          <dd className="mt-0.5 font-medium text-slate-900">
            {roi
              ? `x=${Math.round(roi.x)}, y=${Math.round(roi.y)}, ${Math.round(roi.width)}×${Math.round(roi.height)}`
              : '미지정'}
          </dd>
        </div>
        {!compact && (
          <div className="rounded border border-slate-200 bg-slate-50 px-2.5 py-2">
            <dt className="text-slate-500">mm/px</dt>
            <dd className="mt-0.5 font-medium text-slate-900">
              {mmPerPx !== null ? mmPerPx.toFixed(6) : '미캘리브레이션'}
            </dd>
          </div>
        )}
      </dl>

      <button
        type="button"
        disabled={!canAnalyze || isAnalyzing}
        onClick={onAnalyze}
        className="mt-2 w-full rounded-md bg-violet-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
      >
        {isAnalyzing ? '후보 분석 중…' : 'ROI OpenCV 후보 분석'}
      </button>

      {!canAnalyze && (
        <p className="mt-1 text-[11px] text-slate-500">
          캔버스에서 드래그 또는 두 점으로 ROI를 좁게 지정하세요.
        </p>
      )}

      {error && (
        <p
          className="mt-2 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-2 text-xs text-rose-900"
          role="alert"
        >
          {error}
        </p>
      )}

      {result && (
        <div className="mt-2 space-y-2 rounded-md border border-violet-200 bg-violet-50/40 p-2.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold text-violet-900">
                OpenCV 후보 추정값
              </p>
              <p className="text-[10px] text-violet-800/80">
                {result.message || '참고용 결과 · 수동 확인 권장'}
              </p>
            </div>
            <button
              type="button"
              onClick={onClearResult}
              className="text-[11px] font-medium text-slate-500 hover:text-slate-800"
            >
              지우기
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5 text-xs">
            <div>
              <p className="text-slate-500">예상 길이(후보 추정값)</p>
              <p className="font-semibold text-slate-900">
                {result.estimated_length_mm !== null
                  ? `${result.estimated_length_mm.toFixed(2)} mm`
                  : `${result.estimated_pixel_length.toFixed(1)} px`}
              </p>
            </div>
            <div>
              <p className="text-slate-500">신뢰도(참고)</p>
              <p className={`font-semibold ${labelTone(result.confidence_label)}`}>
                {result.confidence_score} · {result.confidence_label}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 text-[10px] text-slate-600">
            <p>
              방식:{' '}
              <span className="font-medium text-slate-800">
                {result.analysis_method ?? '—'}
              </span>
            </p>
            <p>
              중심선 점:{' '}
              <span className="font-medium text-slate-800">{pointCount}개</span>
            </p>
          </div>

          <div className="h-1.5 overflow-hidden rounded bg-slate-200">
            <div
              className={`h-full rounded ${barColor(result.confidence_score)}`}
              style={{ width: `${result.confidence_score}%` }}
            />
          </div>

          {result.warnings.length > 0 && (
            <ul className="space-y-0.5 rounded border border-amber-200 bg-amber-50 px-2 py-1.5 text-[10px] text-amber-950">
              {result.warnings.slice(0, 5).map((warning) => (
                <li key={warning}>• {warning}</li>
              ))}
            </ul>
          )}

          {result.overlay_image_base64 && (
            <div>
              <p className="text-[10px] font-medium text-slate-500">
                Overlay · 마스크 / 중심선 후보
              </p>
              <img
                src={`data:image/png;base64,${result.overlay_image_base64}`}
                alt="ROI OpenCV candidate overlay"
                className="mt-1 max-h-40 w-full rounded border border-slate-200 bg-slate-950 object-contain"
              />
            </div>
          )}

          <button
            type="button"
            disabled={!canImportToManual}
            onClick={onImportToManual}
            className="w-full rounded-md bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
          >
            ROI 후보를 수동 경로로 가져오기
          </button>

          {lowConfidence && (
            <p className="text-[10px] leading-relaxed text-rose-700">
              신뢰도 70 미만입니다. 직접 W 저장 대신 수동 경로로 가져와 보정하는
              것을 권장합니다.
            </p>
          )}

          <button
            type="button"
            disabled={!canSaveResult}
            onClick={onSaveResult}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-slate-400 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
            title={
              lowConfidence
                ? '신뢰도 70 미만에서는 직접 저장할 수 없습니다.'
                : undefined
            }
          >
            ROI 후보 결과를 W 항목으로 저장 ({nextWeldLabel})
          </button>
        </div>
      )}
    </div>
  )
}
