import type { BackendWeldRoiResponse } from '../types/api'
import type {
  CalibrationUiStatus,
  ImageRoi,
  MeasurementMode,
  MeasurementResult,
} from '../types/measurement'
import {
  calibrationUiStatusLabel,
  isCalibrationConfirmed,
} from '../utils/calibration'
import { WeldRoiAnalysisPanel } from './WeldRoiAnalysisPanel'

interface WorkPanelProps {
  mode: MeasurementMode
  disabled: boolean
  draftReferenceLengthMm: number
  confirmedReferenceLengthMm: number
  calibrationStatus: CalibrationUiStatus
  onDraftReferenceLengthChange: (value: number) => void
  onConfirmReferenceLength: () => void
  canConfirmReferenceLength: boolean
  result: MeasurementResult
  weldPointCount: number
  nextWeldLabel: string
  canSave: boolean
  onSaveWeld: () => void
  onResetReference: () => void
  onResetWeld: () => void
  onUndo: () => void
  canUndo: boolean
  roi: ImageRoi | null
  hasImageFile: boolean
  isRoiAnalyzing: boolean
  roiError: string | null
  roiResult: BackendWeldRoiResponse | null
  canSaveRoi: boolean
  canImportRoiToManual: boolean
  onRoiAnalyze: () => void
  onClearRoiResult: () => void
  onImportRoiToManual: () => void
  onSaveRoi: () => void
  onResetRoi: () => void
  labelDraftCount: number
  labelCount: number
  onFinalizeLabel: () => void
  onClearLabelDraft: () => void
  canFinalizeLabel: boolean
  onExportYoloTxt: () => void
  onExportJson: () => void
  onExportSampleZip: () => void
  canExportLabels: boolean
  isExportingZip: boolean
  hint: string | null
  onResetAll: () => void
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-[#E5E7EB] bg-slate-50/80 px-3 py-2.5">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="mt-1 text-sm font-semibold text-slate-900">{value}</p>
    </div>
  )
}

function formatMm(v: number | null): string {
  return v === null ? '—' : `${v.toFixed(2)} mm`
}

function formatPx(v: number | null): string {
  return v === null ? '—' : `${v.toFixed(1)} px`
}

function formatRatio(v: number | null): string {
  return v === null ? '—' : `${v.toFixed(6)} mm/px`
}

export function WorkPanel(props: WorkPanelProps) {
  const {
    mode,
    disabled,
    draftReferenceLengthMm,
    confirmedReferenceLengthMm,
    calibrationStatus,
    onDraftReferenceLengthChange,
    onConfirmReferenceLength,
    canConfirmReferenceLength,
    result,
    weldPointCount,
    nextWeldLabel,
    canSave,
    onSaveWeld,
    onResetReference,
    onResetWeld,
    onUndo,
    canUndo,
    roi,
    hasImageFile,
    isRoiAnalyzing,
    roiError,
    roiResult,
    canSaveRoi,
    canImportRoiToManual,
    onRoiAnalyze,
    onClearRoiResult,
    onImportRoiToManual,
    onSaveRoi,
    onResetRoi,
    labelDraftCount,
    labelCount,
    onFinalizeLabel,
    onClearLabelDraft,
    canFinalizeLabel,
    onExportYoloTxt,
    onExportJson,
    onExportSampleZip,
    canExportLabels,
    isExportingZip,
    hint,
    onResetAll,
  } = props

  const calibrated = isCalibrationConfirmed(calibrationStatus)
  const statusTone =
    calibrationStatus === 'complete'
      ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
      : calibrationStatus === 'pending_reapply'
        ? 'border-amber-200 bg-amber-50 text-amber-950'
        : 'border-slate-200 bg-slate-50 text-slate-800'

  return (
    <div className="flex flex-col gap-3">
      <section className={`rounded-2xl border px-3 py-2.5 ${statusTone}`}>
        <p className="text-xs font-semibold uppercase tracking-[0.12em] opacity-70">
          기준 설정 상태
        </p>
        <p className="mt-1 text-sm font-semibold">
          {calibrationUiStatusLabel(calibrationStatus)}
        </p>
        {calibrationStatus === 'pending_reapply' && (
          <p className="mt-1.5 text-xs leading-relaxed opacity-90">
            현재 확정값: {confirmedReferenceLengthMm} mm · 입력 중:{' '}
            {draftReferenceLengthMm || '—'} mm. 다시 「기준 길이 설정」을 눌러
            적용하세요.
          </p>
        )}
      </section>

      {mode === 'reference' && (
        <section className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-400">
            기준 설정
          </p>
          <label className="block text-sm">
            <span className="font-semibold text-slate-700">
              기준 실제 길이 (mm)
            </span>
            <input
              type="number"
              min={0}
              step="any"
              value={draftReferenceLengthMm || ''}
              disabled={disabled}
              onChange={(e) =>
                onDraftReferenceLengthChange(
                  e.target.value === '' ? 0 : Number(e.target.value),
                )
              }
              placeholder="예: 100"
              className="mt-1.5 w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
            />
          </label>
          <button
            type="button"
            disabled={disabled || !canConfirmReferenceLength}
            onClick={onConfirmReferenceLength}
            className="saas-btn-primary w-full disabled:opacity-100"
          >
            기준 길이 설정
          </button>
          <div className="grid grid-cols-1 gap-2">
            <Metric
              label="기준선 픽셀"
              value={formatPx(result.referenceLengthPx)}
            />
            {calibrated ? (
              <>
                <Metric
                  label="확정 기준 길이"
                  value={`${confirmedReferenceLengthMm} mm`}
                />
                <Metric
                  label="변환 비율"
                  value={formatRatio(result.mmPerPx)}
                />
                <Metric
                  label="캘리브레이션 신뢰도"
                  value={
                    result.confidenceBreakdown.calibration.score !== null
                      ? `${result.confidenceBreakdown.calibration.score} · ${result.confidenceBreakdown.calibration.label ?? ''}`
                      : '—'
                  }
                />
              </>
            ) : (
              <Metric
                label="변환 비율"
                value="기준 길이 설정 후 계산됩니다"
              />
            )}
          </div>
          <button
            type="button"
            disabled={disabled}
            onClick={onResetReference}
            className="saas-btn-secondary w-full disabled:opacity-40"
          >
            기준점 초기화
          </button>
        </section>
      )}

      {mode === 'weld' && (
        <section className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-400">
            수동 측정
          </p>
          {!calibrated && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
              캘리브레이션이 완료되지 않았습니다. 픽셀 길이는 미리볼 수 있지만
              mm 저장은 기준 길이 설정 후 가능합니다.
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Metric label="경로 점" value={`${weldPointCount}점`} />
            <Metric
              label="현재 길이"
              value={
                result.weldLengthMm !== null
                  ? formatMm(result.weldLengthMm)
                  : formatPx(result.weldLengthPx)
              }
            />
          </div>
          <Metric
            label="신뢰도"
            value={
              result.confidenceScore !== null
                ? `${result.confidenceScore} · ${result.confidenceBreakdown.overall.label ?? ''}`
                : '—'
            }
          />
          <button
            type="button"
            disabled={!canSave}
            onClick={onSaveWeld}
            className="saas-btn-primary w-full disabled:opacity-100"
          >
            측정 결과 저장 ({nextWeldLabel})
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={disabled || !canUndo}
              onClick={onUndo}
              className="saas-btn-secondary disabled:opacity-40"
            >
              되돌리기
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={onResetWeld}
              className="saas-btn-secondary disabled:opacity-40"
            >
              경로 초기화
            </button>
          </div>
        </section>
      )}

      {mode === 'roi' && (
        <section className="space-y-3">
          {!calibrated && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
              ROI mm 변환·W 저장은 기준 길이 설정 후에 사용할 수 있습니다. 픽셀
              분석과 수동 경로 가져오기는 가능합니다.
            </p>
          )}
          <WeldRoiAnalysisPanel
            compact
            roi={roi}
            hasImage={hasImageFile}
            mmPerPx={result.mmPerPx}
            isAnalyzing={isRoiAnalyzing}
            error={roiError}
            result={roiResult}
            nextWeldLabel={nextWeldLabel}
            canSaveResult={canSaveRoi}
            canImportToManual={canImportRoiToManual}
            onAnalyze={onRoiAnalyze}
            onClearResult={onClearRoiResult}
            onImportToManual={onImportRoiToManual}
            onSaveResult={onSaveRoi}
          />
          <button
            type="button"
            disabled={disabled || !roi}
            onClick={onResetRoi}
            className="saas-btn-secondary w-full disabled:opacity-40"
          >
            ROI 초기화
          </button>
        </section>
      )}

      {mode === 'labeling' && (
        <section className="space-y-3 rounded-2xl border border-dashed border-emerald-300 bg-emerald-50/50 p-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-emerald-700">
              Advanced · AI 라벨링
            </p>
            <p className="mt-1 text-sm text-emerald-900/70">
              메인 측정 흐름과 분리된 YOLO 데이터 준비 도구입니다.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Metric label="초안 점" value={`${labelDraftCount}점`} />
            <Metric label="저장 라벨" value={`${labelCount}개`} />
          </div>
          <button
            type="button"
            disabled={!canFinalizeLabel}
            onClick={onFinalizeLabel}
            className="w-full rounded-xl bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:bg-slate-300 disabled:text-slate-500"
          >
            polygon 완료 (L{labelCount + 1})
          </button>
          <button
            type="button"
            disabled={labelDraftCount === 0}
            onClick={onClearLabelDraft}
            className="saas-btn-secondary w-full disabled:opacity-40"
          >
            초안 취소
          </button>
          <div className="flex flex-col gap-2 border-t border-emerald-200/80 pt-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
              YOLO export
            </p>
            <button
              type="button"
              disabled={!canExportLabels}
              onClick={onExportYoloTxt}
              className="rounded-xl border border-emerald-600 bg-white px-3 py-2 text-sm font-medium text-emerald-900 disabled:opacity-40"
            >
              YOLO TXT
            </button>
            <button
              type="button"
              disabled={!canExportLabels}
              onClick={onExportJson}
              className="rounded-xl border border-emerald-600 bg-white px-3 py-2 text-sm font-medium text-emerald-900 disabled:opacity-40"
            >
              JSON
            </button>
            <button
              type="button"
              disabled={!canExportLabels || isExportingZip}
              onClick={onExportSampleZip}
              className="rounded-xl bg-emerald-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-40"
            >
              {isExportingZip ? 'ZIP 생성 중…' : '샘플 ZIP'}
            </button>
          </div>
        </section>
      )}

      {hint && (
        <p
          className="rounded-2xl border border-indigo-100 bg-indigo-50 px-3 py-2.5 text-sm text-indigo-950"
          role="status"
        >
          {hint}
        </p>
      )}

      <button
        type="button"
        disabled={disabled}
        onClick={onResetAll}
        className="w-full rounded-xl border border-rose-200 bg-white px-3 py-2 text-sm font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-40"
      >
        전체 초기화
      </button>
    </div>
  )
}
