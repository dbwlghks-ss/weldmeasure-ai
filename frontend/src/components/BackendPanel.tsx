import type {
  BackendAnalyzeResponse,
  BackendConnectionStatus,
  BackendQualityLabel,
} from '../types/api'
import { API_BASE_URL } from '../services/api'

interface BackendPanelProps {
  connectionStatus: BackendConnectionStatus
  onRecheck: () => void
  hasImage: boolean
  isAnalyzing: boolean
  onAnalyze: () => void
  analyzeError: string | null
  analyzeResult: BackendAnalyzeResponse | null
}

function formatBytes(size: number): string {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / (1024 * 1024)).toFixed(2)} MB`
}

function connectionLabel(status: BackendConnectionStatus): string {
  switch (status) {
    case 'checking':
      return '확인 중'
    case 'connected':
      return '연결됨'
    case 'disconnected':
      return '연결 안 됨'
  }
}

function connectionTone(status: BackendConnectionStatus): string {
  switch (status) {
    case 'checking':
      return 'border-slate-200 bg-slate-50 text-slate-600'
    case 'connected':
      return 'border-teal-200 bg-teal-50 text-teal-900'
    case 'disconnected':
      return 'border-rose-200 bg-rose-50 text-rose-900'
  }
}

function connectionDot(status: BackendConnectionStatus): string {
  switch (status) {
    case 'checking':
      return 'bg-slate-400'
    case 'connected':
      return 'bg-teal-600'
    case 'disconnected':
      return 'bg-rose-600'
  }
}

function labelTone(label: BackendQualityLabel): string {
  switch (label) {
    case '양호':
      return 'text-teal-800'
    case '참고 가능':
      return 'text-amber-700'
    case '재촬영 권장':
      return 'text-rose-700'
  }
}

function barColor(score: number): string {
  if (score >= 85) return 'bg-teal-600'
  if (score >= 70) return 'bg-amber-500'
  return 'bg-rose-500'
}

function MetricBar({
  label,
  value,
  detail,
}: {
  label: string
  value: number
  detail?: string
}) {
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-slate-600">{label}</p>
        <p className="text-xs font-semibold text-slate-900">
          {value}
          {detail ? (
            <span className="ml-1 font-medium text-slate-500">{detail}</span>
          ) : null}
        </p>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded bg-slate-200">
        <div
          className={`h-full rounded ${barColor(value)}`}
          style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
        />
      </div>
    </div>
  )
}

export function BackendPanel({
  connectionStatus,
  onRecheck,
  hasImage,
  isAnalyzing,
  onAnalyze,
  analyzeError,
  analyzeResult,
}: BackendPanelProps) {
  const quality = analyzeResult?.quality_result
  const weld = analyzeResult?.weld_result

  return (
    <div className="rounded-lg border border-slate-200 bg-white/90 p-4 shadow-sm backdrop-blur">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
            FastAPI 연동
          </p>
          <p className="mt-1 text-sm font-semibold text-slate-900">
            백엔드 분석 테스트
          </p>
          <p className="mt-1 text-[11px] text-slate-500">{API_BASE_URL}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold ${connectionTone(connectionStatus)}`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-sm ${connectionDot(connectionStatus)}`}
            />
            백엔드 연결 상태: {connectionLabel(connectionStatus)}
          </span>
          <button
            type="button"
            onClick={onRecheck}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-blue-600 hover:text-blue-800"
          >
            다시 확인
          </button>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={!hasImage || isAnalyzing}
          onClick={onAnalyze}
          className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
        >
          {isAnalyzing ? '분석 요청 중…' : '백엔드 분석 테스트'}
        </button>
      </div>

      {!hasImage && (
        <p className="mt-2 text-xs text-slate-500">
          이미지를 업로드한 뒤 OpenCV 품질 분석을 테스트할 수 있습니다. 우측
          패널의 프론트엔드 자체 품질 분석과는 별도입니다.
        </p>
      )}

      {analyzeError && (
        <p
          className="mt-3 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900"
          role="alert"
        >
          {analyzeError}
        </p>
      )}

      {analyzeResult && quality && weld && (
        <div className="mt-3 space-y-3">
          <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              파일 정보 ({analyzeResult.processing_status})
            </p>
            <dl className="mt-2 space-y-1.5 text-xs text-slate-700">
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">파일명</dt>
                <dd className="font-medium text-slate-900">
                  {analyzeResult.file.filename}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">파일 크기</dt>
                <dd className="font-medium text-slate-900">
                  {formatBytes(analyzeResult.file.size_bytes)}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">이미지 해상도</dt>
                <dd className="font-medium text-slate-900">
                  {analyzeResult.file.width} × {analyzeResult.file.height} px
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Content-Type</dt>
                <dd className="font-medium text-slate-900">
                  {analyzeResult.file.content_type ?? '—'}
                </dd>
              </div>
            </dl>
          </div>

          <div className="rounded-md border border-blue-200 bg-blue-50/60 p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-blue-800">
              백엔드 OpenCV 품질 분석
            </p>
            <p className="mt-1 text-[11px] text-blue-700/80">
              engine: {quality.engine ?? 'opencv'} · 프론트엔드 로컬 품질 분석과
              별도 결과입니다.
            </p>

            <div className="mt-3 flex items-end justify-between gap-3">
              <div>
                <p className="font-[family-name:var(--font-display)] text-3xl font-semibold text-slate-900">
                  {quality.quality_score}
                  <span className="ml-1 text-base font-medium text-slate-500">
                    / 100
                  </span>
                </p>
                <p
                  className={`mt-1 text-sm font-semibold ${labelTone(quality.quality_label)}`}
                >
                  {quality.quality_label}
                </p>
              </div>
              <p className="max-w-[10rem] text-right text-[11px] leading-relaxed text-slate-500">
                85↑ 양호 · 70↑ 참고 가능 · 70↓ 재촬영 권장
              </p>
            </div>

            <div className="mt-3 h-2 overflow-hidden rounded bg-slate-200">
              <div
                className={`h-full rounded transition-all ${barColor(quality.quality_score)}`}
                style={{ width: `${quality.quality_score}%` }}
              />
            </div>

            <dl className="mt-3 grid grid-cols-3 gap-2 text-[11px]">
              <div className="rounded border border-slate-200 bg-white px-2 py-1.5">
                <dt className="text-slate-500">brightness</dt>
                <dd className="font-semibold text-slate-900">
                  {quality.brightness}
                </dd>
              </div>
              <div className="rounded border border-slate-200 bg-white px-2 py-1.5">
                <dt className="text-slate-500">contrast</dt>
                <dd className="font-semibold text-slate-900">
                  {quality.contrast}
                </dd>
              </div>
              <div className="rounded border border-slate-200 bg-white px-2 py-1.5">
                <dt className="text-slate-500">sharpness</dt>
                <dd className="font-semibold text-slate-900">
                  {quality.sharpness}
                </dd>
              </div>
            </dl>

            <div className="mt-3 space-y-2">
              <MetricBar
                label="밝기 점수"
                value={quality.brightness_score ?? 0}
                detail={`raw ${quality.brightness}`}
              />
              <MetricBar
                label="대비 점수"
                value={quality.contrast_score ?? 0}
                detail={`raw ${quality.contrast}`}
              />
              <MetricBar
                label="선명도 점수"
                value={quality.sharpness_score ?? 0}
                detail={`raw ${quality.sharpness}`}
              />
            </div>

            {quality.warnings.length > 0 ? (
              <ul className="mt-3 space-y-1 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2">
                {quality.warnings.map((warning) => (
                  <li
                    key={warning}
                    className="text-[11px] leading-relaxed text-amber-900"
                  >
                    ⚠ {warning}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-[11px] text-teal-800">
                품질 경고 없음
              </p>
            )}
          </div>

          <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
            <p className="text-xs font-semibold text-slate-800">
              용접 분석 stub
            </p>
            <p className="mt-1 text-xs text-slate-600">
              status: {weld.status} · detected: {weld.detected_welds.length}개
            </p>
            <p className="mt-1 text-xs font-medium text-slate-700">
              {weld.message}
            </p>
          </div>

          <p className="text-[11px] text-slate-500">{analyzeResult.message}</p>
        </div>
      )}
    </div>
  )
}
