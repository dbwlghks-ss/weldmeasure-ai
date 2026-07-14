import { useState } from 'react'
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
  /** Compact strip for sidebar / header */
  compact?: boolean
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

function formatBytes(size: number): string {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / (1024 * 1024)).toFixed(2)} MB`
}

export function BackendPanel({
  connectionStatus,
  onRecheck,
  hasImage,
  isAnalyzing,
  onAnalyze,
  analyzeError,
  analyzeResult,
  compact = true,
}: BackendPanelProps) {
  const [detailsOpen, setDetailsOpen] = useState(false)
  const quality = analyzeResult?.quality_result

  return (
    <div className="saas-card p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`saas-pill ${
              connectionStatus === 'connected'
                ? 'saas-pill-ready'
                : connectionStatus === 'disconnected'
                  ? 'saas-pill-warn'
                  : ''
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${connectionDot(connectionStatus)}`}
            />
            Backend {connectionLabel(connectionStatus)}
          </span>
          <button
            type="button"
            onClick={onRecheck}
            className="text-xs font-medium text-slate-500 hover:text-indigo-700"
          >
            재확인
          </button>
        </div>
        <button
          type="button"
          disabled={!hasImage || isAnalyzing}
          onClick={onAnalyze}
          className="saas-btn-secondary text-xs disabled:opacity-40"
        >
          {isAnalyzing ? '분석 중…' : 'OpenCV 품질'}
        </button>
      </div>

      {!compact && (
        <p className="mt-1 text-[10px] text-slate-400">{API_BASE_URL}</p>
      )}

      {analyzeError && (
        <p className="mt-2 text-[11px] text-rose-700" role="alert">
          {analyzeError}
        </p>
      )}

      {analyzeResult && quality && (
        <div className="mt-2 border-t border-slate-100 pt-2">
          <button
            type="button"
            onClick={() => setDetailsOpen((v) => !v)}
            className="flex w-full items-center justify-between text-left text-[11px] font-semibold text-slate-700"
          >
            <span>
              품질 {quality.quality_score}/100 ·{' '}
              <span className={labelTone(quality.quality_label)}>
                {quality.quality_label}
              </span>
            </span>
            <span className="text-slate-400">{detailsOpen ? '▾' : '▸'}</span>
          </button>
          {detailsOpen && (
            <div className="mt-2 space-y-1.5 text-[11px] text-slate-600">
              <p>
                {analyzeResult.file.width}×{analyzeResult.file.height} ·{' '}
                {formatBytes(analyzeResult.file.size_bytes)}
              </p>
              <p>
                B {quality.brightness_score ?? '—'} · C{' '}
                {quality.contrast_score ?? '—'} · S{' '}
                {quality.sharpness_score ?? '—'}
              </p>
              {quality.warnings.length > 0 && (
                <ul className="list-disc pl-4 text-amber-800">
                  {quality.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
