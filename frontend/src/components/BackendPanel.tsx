import type {
  BackendAnalyzeResponse,
  BackendConnectionStatus,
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

export function BackendPanel({
  connectionStatus,
  onRecheck,
  hasImage,
  isAnalyzing,
  onAnalyze,
  analyzeError,
  analyzeResult,
}: BackendPanelProps) {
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
          이미지를 업로드한 뒤 백엔드 stub 분석을 테스트할 수 있습니다. 수동
          측정 기능과는 독립적으로 동작합니다.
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

      {analyzeResult && (
        <div className="mt-3 space-y-3 rounded-md border border-slate-200 bg-slate-50 p-3 text-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            백엔드 응답 ({analyzeResult.processing_status})
          </p>
          <dl className="space-y-1.5 text-xs text-slate-700">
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
                {analyzeResult.file.width !== null &&
                analyzeResult.file.height !== null
                  ? `${analyzeResult.file.width} × ${analyzeResult.file.height} px`
                  : '—'}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-slate-500">포맷</dt>
              <dd className="font-medium text-slate-900">
                {analyzeResult.file.format ?? '—'}
              </dd>
            </div>
          </dl>

          <div className="border-t border-slate-200 pt-2">
            <p className="text-xs font-semibold text-slate-800">
              품질 분석 stub
            </p>
            <p className="mt-1 text-xs text-slate-600">
              status: {analyzeResult.quality.status}
            </p>
            <p className="text-xs text-slate-600">
              overall:{' '}
              {analyzeResult.quality.overall_image_quality_score ?? 'null'} ·
              brightness:{' '}
              {analyzeResult.quality.brightness_score ?? 'null'} · contrast:{' '}
              {analyzeResult.quality.contrast_score ?? 'null'} · sharpness:{' '}
              {analyzeResult.quality.sharpness_score ?? 'null'}
            </p>
            {analyzeResult.quality.warnings.length > 0 && (
              <ul className="mt-1 space-y-0.5 text-[11px] text-amber-800">
                {analyzeResult.quality.warnings.map((warning) => (
                  <li key={warning}>⚠ {warning}</li>
                ))}
              </ul>
            )}
          </div>

          <div className="border-t border-slate-200 pt-2">
            <p className="text-xs font-semibold text-slate-800">
              용접 분석 stub
            </p>
            <p className="mt-1 text-xs text-slate-600">
              status: {analyzeResult.welds.status}
            </p>
            <p className="text-xs text-slate-600">
              detected: {analyzeResult.welds.detected_welds.length}개
            </p>
            <p className="text-xs text-slate-600">{analyzeResult.welds.message}</p>
          </div>

          <p className="border-t border-slate-200 pt-2 text-[11px] text-slate-500">
            {analyzeResult.message}
          </p>
        </div>
      )}
    </div>
  )
}
