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
  onAnalyze: () => void
  onClearResult: () => void
  onSaveResult: () => void
}

function labelTone(label: BackendConfidenceLabel): string {
  switch (label) {
    case '신뢰 가능':
      return 'text-teal-800'
    case '참고 가능':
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
  onAnalyze,
  onClearResult,
  onSaveResult,
}: WeldRoiAnalysisPanelProps) {
  const canAnalyze = Boolean(hasImage && roi && roi.width > 0 && roi.height > 0)

  return (
    <div className="rounded-lg border border-slate-200 bg-white/90 p-4 shadow-sm backdrop-blur">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
            OpenCV ROI 분석
          </p>
          <p className="mt-1 text-sm font-semibold text-slate-900">
            반자동 용접부 후보 추출
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
            ROI 분석 후 확인되면 W 테이블에 저장할 수 있습니다. 저장해도 미리보기는
            유지되며, 다음 ROI를 이어서 지정할 수 있습니다.
          </p>
        </div>
        <button
          type="button"
          disabled={!canAnalyze || isAnalyzing}
          onClick={onAnalyze}
          className="rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
        >
          {isAnalyzing ? 'ROI 분석 중…' : 'ROI 용접부 분석'}
        </button>
      </div>

      <dl className="mt-3 grid gap-2 text-xs text-slate-700 sm:grid-cols-2">
        <div className="rounded border border-slate-200 bg-slate-50 px-2.5 py-2">
          <dt className="text-slate-500">ROI</dt>
          <dd className="mt-0.5 font-medium text-slate-900">
            {roi
              ? `x=${Math.round(roi.x)}, y=${Math.round(roi.y)}, ${Math.round(roi.width)}×${Math.round(roi.height)}`
              : '미지정'}
          </dd>
        </div>
        <div className="rounded border border-slate-200 bg-slate-50 px-2.5 py-2">
          <dt className="text-slate-500">mm/px</dt>
          <dd className="mt-0.5 font-medium text-slate-900">
            {mmPerPx !== null ? mmPerPx.toFixed(6) : '미캘리브레이션'}
          </dd>
        </div>
      </dl>

      {!canAnalyze && (
        <p className="mt-2 text-xs text-slate-500">
          이미지 업로드 후 모드 「ROI 영역 선택」에서 드래그 또는 두 점으로
          사각형을 지정하세요.
        </p>
      )}

      {error && (
        <p
          className="mt-3 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900"
          role="alert"
        >
          {error}
        </p>
      )}

      {result && (
        <div className="mt-3 space-y-3 rounded-md border border-emerald-200 bg-emerald-50/50 p-3">
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-900">
              ROI 분석 미리보기
            </p>
            <button
              type="button"
              onClick={onClearResult}
              className="text-[11px] font-medium text-slate-500 hover:text-slate-800"
            >
              미리보기 지우기
            </button>
          </div>

          <dl className="space-y-1.5 text-xs text-slate-700">
            <div className="flex justify-between gap-3">
              <dt className="text-slate-500">ROI 좌표</dt>
              <dd className="font-medium">
                ({result.roi.x}, {result.roi.y}) {result.roi.width}×
                {result.roi.height}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-slate-500">예상 픽셀 길이</dt>
              <dd className="font-medium">
                {result.estimated_pixel_length.toFixed(1)} px
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-slate-500">예상 실제 길이</dt>
              <dd className="font-semibold text-slate-900">
                {result.estimated_length_mm !== null
                  ? `${result.estimated_length_mm.toFixed(2)} mm`
                  : '— (캘리브레이션 없음)'}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-slate-500">마스크 품질</dt>
              <dd className="font-medium">{result.mask_quality_score}/100</dd>
            </div>
          </dl>

          <div>
            <div className="flex items-end justify-between gap-2">
              <p className="font-[family-name:var(--font-display)] text-2xl font-semibold text-slate-900">
                {result.confidence_score}
                <span className="ml-1 text-sm font-medium text-slate-500">
                  / 100
                </span>
              </p>
              <p
                className={`text-sm font-semibold ${labelTone(result.confidence_label)}`}
              >
                {result.confidence_label}
              </p>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded bg-slate-200">
              <div
                className={`h-full rounded ${barColor(result.confidence_score)}`}
                style={{ width: `${result.confidence_score}%` }}
              />
            </div>
          </div>

          {result.warnings.length > 0 && (
            <ul className="space-y-1 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2">
              {result.warnings.map((warning) => (
                <li
                  key={warning}
                  className="text-[11px] leading-relaxed text-amber-900"
                >
                  ⚠ {warning}
                </li>
              ))}
            </ul>
          )}

          {result.overlay_image_base64 && (
            <div>
              <p className="text-[11px] font-semibold text-slate-600">
                Overlay (ROI crop)
              </p>
              <img
                src={`data:image/png;base64,${result.overlay_image_base64}`}
                alt="ROI weld candidate overlay"
                className="mt-1 max-h-56 w-full rounded border border-slate-200 object-contain bg-slate-950"
              />
            </div>
          )}

          <p className="text-[11px] text-slate-500">{result.message}</p>

          <button
            type="button"
            disabled={!canSaveResult}
            onClick={onSaveResult}
            className="w-full rounded-md bg-blue-700 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
          >
            ROI 결과를 W 항목으로 저장 ({nextWeldLabel})
          </button>
          {!canSaveResult && result && (
            <p className="text-[11px] text-slate-500">
              이미 이 미리보기를 저장했거나 저장할 수 없는 상태입니다. 새 ROI를
              분석하면 다시 저장할 수 있습니다.
            </p>
          )}
        </div>
      )}
    </div>
  )
}
