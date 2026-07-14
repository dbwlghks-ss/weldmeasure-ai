import { useMemo, useState } from 'react'
import type {
  ImageNaturalSize,
  ImageQualityReport,
  MeasurementResult,
  ValidationComparison,
  ValidationSummaryStats,
  WeldMeasurementResult,
  WeldSummaryStats,
} from '../types/measurement'
import {
  buildMeasurementReport,
  copyTextToClipboard,
  downloadTextReport,
} from '../utils/report'

interface ReportPanelProps {
  imageFileName: string | null
  imageNaturalSize: ImageNaturalSize | null
  imageQuality: ImageQualityReport | null
  knownLengthMm: number
  referenceLengthPx: number | null
  mmPerPx: number | null
  welds: WeldMeasurementResult[]
  summary: WeldSummaryStats
  draft: MeasurementResult
  validations?: ValidationComparison[]
  validationSummary?: ValidationSummaryStats
  onStatus?: (message: string) => void
}

export function ReportPanel({
  imageFileName,
  imageNaturalSize,
  imageQuality,
  knownLengthMm,
  referenceLengthPx,
  mmPerPx,
  welds,
  summary,
  draft,
  validations = [],
  validationSummary,
  onStatus,
}: ReportPanelProps) {
  const [open, setOpen] = useState(true)
  const [reportText, setReportText] = useState<string | null>(null)

  const canGenerate = welds.length > 0

  const preview = useMemo(() => {
    if (!reportText) return null
    return reportText
  }, [reportText])

  const handleGenerate = () => {
    if (!canGenerate) {
      onStatus?.('저장된 용접부가 있어야 리포트를 생성할 수 있습니다.')
      return
    }
    const text = buildMeasurementReport({
      imageFileName,
      imageNaturalSize,
      imageQuality,
      knownLengthMm,
      referenceLengthPx,
      mmPerPx,
      welds,
      summary,
      draft,
      validations,
      validationSummary,
    })
    setReportText(text)
    setOpen(true)
    onStatus?.('측정 리포트가 생성되었습니다.')
  }

  const handleCopy = async () => {
    if (!reportText) return
    const ok = await copyTextToClipboard(reportText)
    onStatus?.(ok ? '리포트가 클립보드에 복사되었습니다.' : '리포트 복사에 실패했습니다.')
  }

  const handleDownload = () => {
    if (!reportText) return
    downloadTextReport(reportText)
    onStatus?.('weldmeasure-report.txt 다운로드를 시작했습니다.')
  }

  return (
    <div className="rounded-lg border border-slate-200 bg-white/90 p-4 shadow-sm backdrop-blur">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 text-left"
      >
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
            측정 리포트
          </p>
          <p className="mt-1 text-sm font-semibold text-slate-900">
            텍스트 종합 분석 리포트
          </p>
        </div>
        <span className="text-xs font-medium text-slate-500">
          {open ? '접기' : '펼치기'}
        </span>
      </button>

      {open && (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!canGenerate}
              onClick={handleGenerate}
              className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
            >
              측정 리포트 생성
            </button>
            <button
              type="button"
              disabled={!reportText}
              onClick={() => void handleCopy()}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-blue-600 hover:text-blue-800 disabled:cursor-not-allowed disabled:opacity-40"
            >
              리포트 복사
            </button>
            <button
              type="button"
              disabled={!reportText}
              onClick={handleDownload}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-blue-600 hover:text-blue-800 disabled:cursor-not-allowed disabled:opacity-40"
            >
              리포트 TXT 다운로드
            </button>
          </div>

          {!canGenerate && (
            <p className="text-xs text-slate-500">
              용접부를 저장하면 리포트를 생성할 수 있습니다.
            </p>
          )}

          {preview ? (
            <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-md border border-slate-200 bg-slate-50 p-3 text-[11px] leading-relaxed text-slate-700">
              {preview}
            </pre>
          ) : (
            <p className="rounded-md border border-dashed border-slate-200 bg-slate-50 px-3 py-5 text-center text-xs text-slate-500">
              「측정 리포트 생성」을 누르면 종합 판단 문장이 포함된 텍스트
              리포트가 표시됩니다.
            </p>
          )}
        </div>
      )}
    </div>
  )
}
