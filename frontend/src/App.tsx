import { useCallback, useEffect, useMemo, useState } from 'react'
import { BackendPanel } from './components/BackendPanel'
import { DatasetBuilderPanel } from './components/DatasetBuilderPanel'
import { ImageUploader } from './components/ImageUploader'
import { MeasurementCanvas } from './components/MeasurementCanvas'
import { ModeSelector } from './components/ModeSelector'
import { ReportPanel } from './components/ReportPanel'
import { ResultPanel } from './components/ResultPanel'
import { ValidationPanel } from './components/ValidationPanel'
import { WeldResultTable } from './components/WeldResultTable'
import { WeldRoiAnalysisPanel } from './components/WeldRoiAnalysisPanel'
import {
  analyzeImageWithBackend,
  analyzeWeldRoiWithBackend,
  checkBackendHealth,
} from './services/api'
import type {
  BackendAnalyzeResponse,
  BackendConnectionStatus,
  BackendWeldRoiResponse,
} from './types/api'
import type { DatasetLabel, PolygonPoint } from './types/dataset'
import {
  createEmptyReferenceSegment,
  createEmptyWeldPath,
  createInitialMeasurementState,
  type ImageNaturalSize,
  type ImageQualityReport,
  type ImageRoi,
  type MeasurementMode,
  type Point2D,
  type ValidationComparison,
} from './types/measurement'
import {
  createDatasetLabel,
  deriveSampleNameFromFilename,
  downloadDataYaml,
  downloadJsonFile,
  downloadTextFile,
  downloadYoloFlatSampleZip,
  downloadYoloLabels,
  downloadYoloSampleZip,
  generateDatasetJson,
  generateYoloTxt,
  pointsAreClose,
  sanitizeSampleName,
} from './utils/datasetExport'
import {
  computeMeasurementResult,
  computeWeldSummaryStats,
  createSavedRoiWeldResult,
  createSavedWeldResult,
  downloadWeldsCsv,
} from './utils/geometry'
import { analyzeImageQuality } from './utils/imageQuality'
import {
  computeValidationSummary,
  downloadValidationCsv,
} from './utils/validation'

function App() {
  const [state, setState] = useState(createInitialMeasurementState)
  const [hint, setHint] = useState<string | null>(null)
  const [imageQuality, setImageQuality] = useState<ImageQualityReport | null>(
    null,
  )
  const [uploadedFile, setUploadedFile] = useState<File | null>(null)
  const [backendStatus, setBackendStatus] =
    useState<BackendConnectionStatus>('checking')
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [analyzeError, setAnalyzeError] = useState<string | null>(null)
  const [analyzeResult, setAnalyzeResult] =
    useState<BackendAnalyzeResponse | null>(null)
  const [isRoiAnalyzing, setIsRoiAnalyzing] = useState(false)
  const [roiAnalyzeError, setRoiAnalyzeError] = useState<string | null>(null)
  const [roiAnalyzeResult, setRoiAnalyzeResult] =
    useState<BackendWeldRoiResponse | null>(null)
  const [roiResultSaved, setRoiResultSaved] = useState(false)
  const [validations, setValidations] = useState<ValidationComparison[]>([])
  const [datasetLabels, setDatasetLabels] = useState<DatasetLabel[]>([])
  const [labelDraftPoints, setLabelDraftPoints] = useState<PolygonPoint[]>([])
  const [sampleName, setSampleName] = useState('weld_sample')
  const [isExportingZip, setIsExportingZip] = useState(false)

  useEffect(() => {
    return () => {
      if (state.imageUrl) URL.revokeObjectURL(state.imageUrl)
    }
  }, [state.imageUrl])

  useEffect(() => {
    if (!hint) return
    const timer = window.setTimeout(() => setHint(null), 3200)
    return () => window.clearTimeout(timer)
  }, [hint])

  const refreshBackendHealth = useCallback(async () => {
    setBackendStatus('checking')
    const result = await checkBackendHealth()
    setBackendStatus(result.ok ? 'connected' : 'disconnected')
  }, [])

  useEffect(() => {
    void refreshBackendHealth()
  }, [refreshBackendHealth])

  useEffect(() => {
    if (!state.imageUrl) {
      setImageQuality(null)
      return
    }

    let cancelled = false
    setImageQuality(null)
    void analyzeImageQuality(state.imageUrl)
      .then((report) => {
        if (!cancelled) setImageQuality(report)
      })
      .catch(() => {
        if (!cancelled) setImageQuality(null)
      })

    return () => {
      cancelled = true
    }
  }, [state.imageUrl])

  const summary = useMemo(
    () => computeWeldSummaryStats(state.savedWelds),
    [state.savedWelds],
  )

  const validationSummary = useMemo(
    () => computeValidationSummary(validations),
    [validations],
  )

  const result = useMemo(
    () =>
      computeMeasurementResult(
        state.referenceSegment,
        state.weldPath,
        state.knownLengthMm,
        Boolean(state.imageUrl),
        {
          imageQuality,
          savedAverageConfidence: summary.averageConfidence,
        },
      ),
    [
      state.referenceSegment,
      state.weldPath,
      state.knownLengthMm,
      state.imageUrl,
      imageQuality,
      summary.averageConfidence,
    ],
  )

  const nextWeldLabel = `W${state.nextWeldNumber}`
  const canSave =
    result.mmPerPx !== null &&
    result.weldLengthMm !== null &&
    result.confidenceBreakdown.measurement.score !== null &&
    state.weldPath.points.length >= 2

  const referenceCount =
    Number(Boolean(state.referenceSegment.start)) +
    Number(Boolean(state.referenceSegment.end))

  const canUndo =
    state.mode === 'reference'
      ? referenceCount > 0
      : state.mode === 'weld'
        ? state.weldPath.points.length > 0
        : state.mode === 'labeling'
          ? labelDraftPoints.length > 0
          : Boolean(state.roi)

  const handleUpload = (file: File) => {
    setState((prev) => {
      if (prev.imageUrl) URL.revokeObjectURL(prev.imageUrl)
      return {
        ...createInitialMeasurementState(),
        imageUrl: URL.createObjectURL(file),
        imageFileName: file.name,
        knownLengthMm: prev.knownLengthMm,
      }
    })
    setUploadedFile(file)
    setSampleName(deriveSampleNameFromFilename(file.name))
    setAnalyzeResult(null)
    setAnalyzeError(null)
    setRoiAnalyzeResult(null)
    setRoiAnalyzeError(null)
    setRoiResultSaved(false)
    setValidations([])
    setDatasetLabels([])
    setLabelDraftPoints([])
    setHint('이미지가 업로드되었습니다. 기준 구간 A–B를 선택하세요.')
  }

  const handleClearImage = () => {
    setState((prev) => {
      if (prev.imageUrl) URL.revokeObjectURL(prev.imageUrl)
      return createInitialMeasurementState()
    })
    setUploadedFile(null)
    setImageQuality(null)
    setAnalyzeResult(null)
    setAnalyzeError(null)
    setRoiAnalyzeResult(null)
    setRoiAnalyzeError(null)
    setRoiResultSaved(false)
    setValidations([])
    setDatasetLabels([])
    setLabelDraftPoints([])
    setSampleName('weld_sample')
    setHint(null)
  }

  const handleBackendAnalyze = async () => {
    if (!uploadedFile) {
      setAnalyzeError('먼저 이미지를 업로드해주세요.')
      return
    }

    setIsAnalyzing(true)
    setAnalyzeError(null)
    const response = await analyzeImageWithBackend(uploadedFile)
    setIsAnalyzing(false)

    if (!response.ok || !response.data) {
      setAnalyzeResult(null)
      setAnalyzeError(
        response.error ?? '백엔드 서버가 실행 중인지 확인해주세요',
      )
      setBackendStatus('disconnected')
      return
    }

    setAnalyzeResult(response.data)
    setBackendStatus('connected')
    setHint('백엔드 OpenCV 품질 분석 응답을 수신했습니다.')
  }

  const handleRoiAnalyze = async () => {
    if (!uploadedFile) {
      setRoiAnalyzeError('먼저 이미지를 업로드해주세요.')
      return
    }
    if (!state.roi) {
      setRoiAnalyzeError('ROI 영역을 먼저 지정해주세요.')
      return
    }

    setIsRoiAnalyzing(true)
    setRoiAnalyzeError(null)
    const response = await analyzeWeldRoiWithBackend({
      file: uploadedFile,
      roi: state.roi,
      mmPerPx: result.mmPerPx,
    })
    setIsRoiAnalyzing(false)

    if (!response.ok || !response.data) {
      setRoiAnalyzeResult(null)
      setRoiAnalyzeError(
        response.error ?? '백엔드 서버가 실행 중인지 확인해주세요',
      )
      if (response.error?.includes('백엔드 서버')) {
        setBackendStatus('disconnected')
      }
      return
    }

    setRoiAnalyzeResult(response.data)
    setRoiResultSaved(false)
    setBackendStatus('connected')
    setHint(
      `ROI 분석 완료 · ${response.data.estimated_pixel_length.toFixed(1)} px` +
        (response.data.estimated_length_mm !== null
          ? ` / ${response.data.estimated_length_mm.toFixed(2)} mm`
          : ''),
    )
  }

  const handleModeChange = (mode: MeasurementMode) => {
    setState((prev) => ({ ...prev, mode }))
    setHint(
      mode === 'reference'
        ? '기준 구간 모드: A, B 두 점을 클릭하세요.'
        : mode === 'weld'
          ? '용접 경로 모드: 경로를 따라 점을 찍은 뒤 저장하세요.'
          : mode === 'roi'
            ? 'ROI 모드: 드래그하거나 두 점을 클릭해 사각형을 지정하세요.'
            : 'AI 라벨링 모드: 클릭으로 polygon 점을 추가하고, 더블클릭 또는 완료로 확정하세요.',
    )
  }

  const handleKnownLengthChange = (knownLengthMm: number) => {
    setState((prev) => ({
      ...prev,
      knownLengthMm,
      referenceSegment: {
        ...prev.referenceSegment,
        knownLengthMm,
      },
    }))
  }

  const handleImageLoad = useCallback((size: ImageNaturalSize) => {
    setState((prev) => ({ ...prev, imageNaturalSize: size }))
  }, [])

  const handleRoiChange = (roi: ImageRoi | null) => {
    setState((prev) => ({ ...prev, roi }))
    setRoiAnalyzeResult(null)
    setRoiAnalyzeError(null)
    setRoiResultSaved(false)
    if (roi) {
      setHint(
        `ROI 지정됨 (${Math.round(roi.width)}×${Math.round(roi.height)} px)`,
      )
    }
  }

  const handlePoint = (point: Point2D) => {
    if (state.mode === 'roi') return

    if (state.mode === 'labeling') {
      setLabelDraftPoints((prev) => [...prev, { x: point.x, y: point.y }])
      setHint(`라벨 초안 점 V${labelDraftPoints.length + 1} 추가됨`)
      return
    }

    if (state.mode === 'reference') {
      const segment = state.referenceSegment

      if (!segment.start) {
        setState((prev) => ({
          ...prev,
          referenceSegment: { ...prev.referenceSegment, start: point },
        }))
        setHint('기준점 A가 지정되었습니다. B 점을 선택하세요.')
        return
      }

      if (!segment.end) {
        setState((prev) => ({
          ...prev,
          referenceSegment: { ...prev.referenceSegment, end: point },
        }))
        setHint('기준점 B가 지정되었습니다. 실제 길이를 mm로 입력하세요.')
        return
      }

      setState((prev) => ({
        ...prev,
        referenceSegment: {
          ...createEmptyReferenceSegment(prev.knownLengthMm),
          start: point,
        },
      }))
      setHint('기존 기준선을 초기화하고 새 기준점 A부터 다시 지정합니다.')
      return
    }

    const nextIndex = state.weldPath.points.length + 1
    setState((prev) => ({
      ...prev,
      weldPath: {
        ...prev.weldPath,
        points: [...prev.weldPath.points, point],
      },
    }))
    setHint(`현재 경로 점 P${nextIndex} 추가됨`)
  }

  const finalizeLabelDraft = (fromDoubleClick = false) => {
    if (!state.imageNaturalSize) {
      setHint('이미지 크기를 확인할 수 없어 라벨을 저장할 수 없습니다.')
      return
    }

    let points = [...labelDraftPoints]
    if (
      fromDoubleClick &&
      points.length >= 2 &&
      pointsAreClose(points[points.length - 1], points[points.length - 2])
    ) {
      points = points.slice(0, -1)
    }

    if (points.length < 3) {
      setHint('polygon은 최소 3점이 필요합니다.')
      return
    }

    const saved = createDatasetLabel({
      points,
      sourceImageName: state.imageFileName,
      imageWidth: state.imageNaturalSize.width,
      imageHeight: state.imageNaturalSize.height,
    })
    setDatasetLabels((prev) => [...prev, saved])
    setLabelDraftPoints([])
    setHint(`L${datasetLabels.length + 1} 라벨 저장 완료 (${saved.points.length}점).`)
  }

  const handleSaveWeld = () => {
    const saved = createSavedWeldResult({
      weldPath: state.weldPath,
      draft: result,
      weldNumber: state.nextWeldNumber,
    })

    if (!saved) {
      setHint('저장할 수 없습니다. 기준 설정과 용접 경로를 확인하세요.')
      return
    }

    setState((prev) => ({
      ...prev,
      savedWelds: [...prev.savedWelds, saved],
      nextWeldNumber: prev.nextWeldNumber + 1,
      weldPath: createEmptyWeldPath(),
      mode: 'weld',
    }))
    setHint(
      `${saved.label} 저장 완료 (${saved.actualLengthMm !== null ? `${saved.actualLengthMm.toFixed(2)} mm` : 'px only'}). 다음 용접부를 측정하세요.`,
    )
  }

  const handleSaveRoiResult = () => {
    if (!roiAnalyzeResult) {
      setHint('저장할 ROI 분석 결과가 없습니다.')
      return
    }

    const saved = createSavedRoiWeldResult({
      analysis: {
        roi: {
          x: roiAnalyzeResult.roi.x,
          y: roiAnalyzeResult.roi.y,
          width: roiAnalyzeResult.roi.width,
          height: roiAnalyzeResult.roi.height,
        },
        estimated_pixel_length: roiAnalyzeResult.estimated_pixel_length,
        estimated_length_mm: roiAnalyzeResult.estimated_length_mm,
        confidence_score: roiAnalyzeResult.confidence_score,
        confidence_label: roiAnalyzeResult.confidence_label,
        warnings: roiAnalyzeResult.warnings,
        overlay_image_base64: roiAnalyzeResult.overlay_image_base64,
      },
      weldNumber: state.nextWeldNumber,
    })

    setState((prev) => ({
      ...prev,
      savedWelds: [...prev.savedWelds, saved],
      nextWeldNumber: prev.nextWeldNumber + 1,
      mode: 'roi',
    }))
    setRoiResultSaved(true)
    setHint(
      `${saved.label} ROI OpenCV 결과 저장 완료` +
        (saved.actualLengthMm !== null
          ? ` (${saved.actualLengthMm.toFixed(2)} mm).`
          : ' (캘리브레이션 없음).') +
        ' 다음 ROI를 선택하거나 다시 분석하세요.',
    )
  }

  const handleDeleteWeld = (id: string) => {
    setState((prev) => ({
      ...prev,
      savedWelds: prev.savedWelds.filter((w) => w.id !== id),
    }))
    setValidations((prev) =>
      prev.filter((c) => c.referenceWeldId !== id && c.targetWeldId !== id),
    )
    setHint('저장된 용접부가 삭제되었습니다.')
  }

  const handleSaveValidation = (comparison: ValidationComparison) => {
    setValidations((prev) => [...prev, comparison])
    setHint('비교 결과가 저장되었습니다.')
  }

  const handleDeleteValidation = (id: string) => {
    setValidations((prev) => prev.filter((c) => c.id !== id))
    setHint('비교 결과가 삭제되었습니다.')
  }

  const handleExportValidationCsv = () => {
    if (validations.length === 0) return
    downloadValidationCsv(validations, state.savedWelds)
    setHint('weldmeasure-validation-results.csv 다운로드를 시작했습니다.')
  }

  const handleExportCsv = () => {
    if (state.savedWelds.length === 0) return
    downloadWeldsCsv(state.savedWelds)
    setHint('weldmeasure-results.csv 다운로드를 시작했습니다.')
  }

  const handleResetReference = () => {
    setState((prev) => ({
      ...prev,
      referenceSegment: createEmptyReferenceSegment(prev.knownLengthMm),
    }))
    setHint('기준점이 초기화되었습니다. (저장된 용접부는 유지)')
  }

  const handleResetWeld = () => {
    setState((prev) => ({
      ...prev,
      weldPath: createEmptyWeldPath(),
    }))
    setHint('현재 용접 경로(초안)가 초기화되었습니다.')
  }

  const handleResetRoi = () => {
    setState((prev) => ({ ...prev, roi: null }))
    setRoiAnalyzeResult(null)
    setRoiAnalyzeError(null)
    setRoiResultSaved(false)
    setHint('ROI가 초기화되었습니다.')
  }

  const handleUndoLastPoint = () => {
    if (state.mode === 'roi') {
      if (!state.roi) return
      handleResetRoi()
      return
    }

    if (state.mode === 'labeling') {
      if (labelDraftPoints.length === 0) return
      setLabelDraftPoints((prev) => prev.slice(0, -1))
      setHint('마지막 라벨 점을 되돌렸습니다.')
      return
    }

    if (state.mode === 'reference') {
      if (state.referenceSegment.end) {
        setState((prev) => ({
          ...prev,
          referenceSegment: { ...prev.referenceSegment, end: null },
        }))
        setHint('기준점 B를 되돌렸습니다.')
        return
      }
      if (state.referenceSegment.start) {
        setState((prev) => ({
          ...prev,
          referenceSegment: { ...prev.referenceSegment, start: null },
        }))
        setHint('기준점 A를 되돌렸습니다.')
      }
      return
    }

    if (state.weldPath.points.length === 0) return
    setState((prev) => ({
      ...prev,
      weldPath: {
        ...prev.weldPath,
        points: prev.weldPath.points.slice(0, -1),
      },
    }))
    setHint('마지막 경로 점을 되돌렸습니다.')
  }

  const handleResetAll = () => {
    setState((prev) => ({
      ...prev,
      mode: 'reference',
      knownLengthMm: 0,
      referenceSegment: createEmptyReferenceSegment(0),
      weldPath: createEmptyWeldPath(),
      roi: null,
      savedWelds: [],
      nextWeldNumber: 1,
    }))
    setRoiAnalyzeResult(null)
    setRoiAnalyzeError(null)
    setRoiResultSaved(false)
    setValidations([])
    setDatasetLabels([])
    setLabelDraftPoints([])
    setHint(
      '전체 초기화: 기준·경로·ROI·용접부·검증·라벨 결과가 모두 지워졌습니다.',
    )
  }

  const controlsDisabled = !state.imageUrl

  return (
    <div className="app-shell min-h-svh text-slate-800">
      <div className="mx-auto flex min-h-svh max-w-7xl flex-col px-4 py-6 sm:px-6 lg:px-8">
        <header className="mb-6 flex flex-col gap-4 border-b border-slate-200/80 pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-blue-800">
              Vision Measurement Assistant
            </p>
            <h1 className="mt-1 font-[family-name:var(--font-display)] text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
              WeldMeasure AI
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base">
              CAD 기준 치수 기반 용접 길이 측정 · ROI 반자동 후보 추출
            </p>
          </div>
          <div className="inline-flex items-center gap-2 self-start rounded-md border border-blue-800/20 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-900 sm:self-auto">
            <span className="h-1.5 w-1.5 rounded-sm bg-blue-600" />
            Manual + OpenCV ROI MVP
          </div>
        </header>

        <div className="mb-5 rounded-lg border border-slate-200 bg-white/80 p-4 shadow-sm backdrop-blur">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
            사용 순서
          </p>
          <ol className="mt-3 grid gap-2 text-sm text-slate-700 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <li className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
              <span className="font-semibold text-blue-700">1.</span> 제품 사진
              업로드
            </li>
            <li className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
              <span className="font-semibold text-blue-700">2.</span> 기준 A–B +
              mm 입력
            </li>
            <li className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
              <span className="font-semibold text-blue-700">3.</span> 수동 경로
              또는 ROI 지정
            </li>
            <li className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
              <span className="font-semibold text-blue-700">4.</span> ROI 용접
              후보 분석
            </li>
            <li className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
              <span className="font-semibold text-blue-700">5.</span> W1/W2 수동
              저장
            </li>
            <li className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
              <span className="font-semibold text-blue-700">6.</span> CSV /
              리포트 · AI 라벨 export
            </li>
          </ol>
        </div>

        <main className="grid flex-1 gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(300px,0.95fr)]">
          <section className="flex min-w-0 flex-col gap-4">
            <div className="rounded-lg border border-slate-200 bg-white/80 p-4 shadow-sm backdrop-blur">
              <ImageUploader
                fileName={state.imageFileName}
                onUpload={handleUpload}
                onClear={handleClearImage}
              />
            </div>

            <BackendPanel
              connectionStatus={backendStatus}
              onRecheck={() => {
                void refreshBackendHealth()
              }}
              hasImage={Boolean(uploadedFile)}
              isAnalyzing={isAnalyzing}
              onAnalyze={() => {
                void handleBackendAnalyze()
              }}
              analyzeError={analyzeError}
              analyzeResult={analyzeResult}
            />

            <WeldRoiAnalysisPanel
              roi={state.roi}
              hasImage={Boolean(uploadedFile)}
              mmPerPx={result.mmPerPx}
              isAnalyzing={isRoiAnalyzing}
              error={roiAnalyzeError}
              result={roiAnalyzeResult}
              nextWeldLabel={nextWeldLabel}
              canSaveResult={Boolean(roiAnalyzeResult) && !roiResultSaved}
              onAnalyze={() => {
                void handleRoiAnalyze()
              }}
              onClearResult={() => {
                setRoiAnalyzeResult(null)
                setRoiAnalyzeError(null)
                setRoiResultSaved(false)
              }}
              onSaveResult={handleSaveRoiResult}
            />

            <div className="rounded-lg border border-slate-200 bg-white/80 p-3 shadow-sm backdrop-blur">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!canSave}
                  onClick={handleSaveWeld}
                  className="rounded-md bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
                >
                  측정 결과 저장 ({nextWeldLabel})
                </button>
                <button
                  type="button"
                  disabled={controlsDisabled}
                  onClick={handleResetReference}
                  className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-blue-600 hover:text-blue-800 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  기준점 초기화
                </button>
                <button
                  type="button"
                  disabled={controlsDisabled}
                  onClick={handleResetWeld}
                  className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-blue-600 hover:text-blue-800 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  용접 경로 초기화
                </button>
                <button
                  type="button"
                  disabled={controlsDisabled || !state.roi}
                  onClick={handleResetRoi}
                  className="rounded-md border border-emerald-300 bg-white px-3 py-1.5 text-xs font-medium text-emerald-800 hover:border-emerald-600 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  ROI 초기화
                </button>
                <button
                  type="button"
                  disabled={controlsDisabled || !canUndo}
                  onClick={handleUndoLastPoint}
                  className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-blue-600 hover:text-blue-800 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  마지막 점 되돌리기
                </button>
                <button
                  type="button"
                  disabled={controlsDisabled}
                  onClick={handleResetAll}
                  title="기준·현재 경로·ROI·저장된 용접부를 모두 초기화합니다"
                  className="rounded-md border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  전체 초기화
                </button>
              </div>
              <p className="mt-2 text-[11px] text-slate-500">
                ROI 분석 결과는 미리보기이며, 수동 W1/W2 저장 테이블과는
                분리됩니다.
              </p>
              {hint && (
                <p className="mt-2 text-xs text-blue-800" role="status">
                  {hint}
                </p>
              )}
            </div>

            <div className="rounded-lg border border-slate-200 bg-white/80 p-4 shadow-sm backdrop-blur lg:hidden">
              <ModeSelector
                mode={state.mode}
                onChange={handleModeChange}
                disabled={!state.imageUrl}
                referenceCount={referenceCount}
                weldPointCount={state.weldPath.points.length}
                hasRoi={Boolean(state.roi)}
                labelingPointCount={labelDraftPoints.length}
                labelCount={datasetLabels.length}
              />
            </div>

            <MeasurementCanvas
              imageUrl={state.imageUrl}
              imageNaturalSize={state.imageNaturalSize}
              mode={state.mode}
              referenceSegment={state.referenceSegment}
              weldPath={state.weldPath}
              savedWelds={state.savedWelds}
              roi={state.roi}
              datasetLabels={datasetLabels}
              labelDraftPoints={labelDraftPoints}
              weldLengthMm={result.weldLengthMm}
              weldLengthPx={result.weldLengthPx}
              onImageLoad={handleImageLoad}
              onPoint={handlePoint}
              onRoiChange={handleRoiChange}
              onFinalizeLabelDraft={() => finalizeLabelDraft(true)}
            />

            <WeldResultTable
              welds={state.savedWelds}
              summary={summary}
              onDelete={handleDeleteWeld}
              onExportCsv={handleExportCsv}
            />

            <ValidationPanel
              welds={state.savedWelds}
              comparisons={validations}
              summary={validationSummary}
              onSave={handleSaveValidation}
              onDelete={handleDeleteValidation}
              onExportCsv={handleExportValidationCsv}
            />

            <DatasetBuilderPanel
              hasImage={Boolean(state.imageUrl)}
              labels={datasetLabels}
              draftPoints={labelDraftPoints}
              sampleName={sampleName}
              onSampleNameChange={setSampleName}
              onFinalizeDraft={() => finalizeLabelDraft(false)}
              onClearDraft={() => {
                setLabelDraftPoints([])
                setHint('라벨 초안이 취소되었습니다.')
              }}
              onDeleteLabel={(id) => {
                setDatasetLabels((prev) => prev.filter((l) => l.id !== id))
                setHint('라벨이 삭제되었습니다.')
              }}
              onClearAllLabels={() => {
                setDatasetLabels([])
                setLabelDraftPoints([])
                setHint('전체 라벨이 초기화되었습니다.')
              }}
              onExportYoloTxt={() => {
                if (datasetLabels.length === 0) return
                const name = sanitizeSampleName(sampleName)
                downloadTextFile(generateYoloTxt(datasetLabels), `${name}.txt`)
                setHint(`${name}.txt 다운로드를 시작했습니다.`)
              }}
              onExportLegacyYoloTxt={() => {
                if (datasetLabels.length === 0) return
                downloadYoloLabels(datasetLabels, 'yolo-labels.txt')
                setHint('yolo-labels.txt 다운로드를 시작했습니다.')
              }}
              onExportJson={() => {
                if (datasetLabels.length === 0) return
                const name = sanitizeSampleName(sampleName)
                downloadJsonFile(
                  generateDatasetJson({
                    labels: datasetLabels,
                    sampleName: name,
                    sourceImageName: state.imageFileName,
                  }),
                  `${name}.json`,
                )
                setHint(`${name}.json 다운로드를 시작했습니다.`)
              }}
              onExportDataYaml={() => {
                downloadDataYaml('data.yaml')
                setHint('data.yaml 다운로드를 시작했습니다.')
              }}
              isExportingZip={isExportingZip}
              onExportSampleZip={() => {
                if (datasetLabels.length === 0) return
                setIsExportingZip(true)
                void downloadYoloSampleZip({
                  sampleName,
                  labels: datasetLabels,
                  imageFile: uploadedFile,
                })
                  .then(() => {
                    setHint(
                      `${sanitizeSampleName(sampleName)}.zip 다운로드를 시작했습니다.`,
                    )
                  })
                  .catch(() => {
                    setHint('YOLO 샘플 ZIP 생성에 실패했습니다.')
                  })
                  .finally(() => setIsExportingZip(false))
              }}
              onExportFlatPackage={() => {
                if (datasetLabels.length === 0) return
                setIsExportingZip(true)
                void downloadYoloFlatSampleZip({
                  sampleName,
                  labels: datasetLabels,
                  imageFile: uploadedFile,
                })
                  .then(() => {
                    setHint(
                      `${sanitizeSampleName(sampleName)}-package.zip 다운로드를 시작했습니다.`,
                    )
                  })
                  .catch(() => {
                    setHint('단일 샘플 패키지 ZIP 생성에 실패했습니다.')
                  })
                  .finally(() => setIsExportingZip(false))
              }}
            />

            <ReportPanel
              imageFileName={state.imageFileName}
              imageNaturalSize={state.imageNaturalSize}
              imageQuality={imageQuality}
              knownLengthMm={state.knownLengthMm}
              referenceLengthPx={result.referenceLengthPx}
              mmPerPx={result.mmPerPx}
              welds={state.savedWelds}
              summary={summary}
              draft={result}
              validations={validations}
              validationSummary={validationSummary}
              onStatus={setHint}
            />
          </section>

          <section className="flex min-w-0 flex-col gap-4">
            <div className="hidden rounded-lg border border-slate-200 bg-white/80 p-4 shadow-sm backdrop-blur lg:block">
              <ModeSelector
                mode={state.mode}
                onChange={handleModeChange}
                disabled={!state.imageUrl}
                referenceCount={referenceCount}
                weldPointCount={state.weldPath.points.length}
                hasRoi={Boolean(state.roi)}
                labelingPointCount={labelDraftPoints.length}
                labelCount={datasetLabels.length}
              />
            </div>

            <ResultPanel
              knownLengthMm={state.knownLengthMm}
              onKnownLengthChange={handleKnownLengthChange}
              imageNaturalSize={state.imageNaturalSize}
              imageQuality={imageQuality}
              result={result}
              weldPointCount={state.weldPath.points.length}
              nextWeldLabel={nextWeldLabel}
              canSave={canSave}
              onSave={handleSaveWeld}
            />
          </section>
        </main>

        <footer className="mt-6 flex flex-col gap-2 border-t border-slate-200/80 pt-4 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <p>
            현재 개발 단계: Manual + OpenCV ROI + Dataset Builder · YOLO/SAM
            미연동
          </p>
          <p className="font-medium text-slate-600">
            /health · /analyze-image · /analyze-weld-roi
          </p>
        </footer>
      </div>
    </div>
  )
}

export default App
