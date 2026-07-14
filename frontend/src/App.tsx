import { useCallback, useEffect, useMemo, useState } from 'react'
import { BackendPanel } from './components/BackendPanel'
import { CompactStepper } from './components/CompactStepper'
import { DatasetBuilderPanel } from './components/DatasetBuilderPanel'
import { ImageUploader } from './components/ImageUploader'
import { MeasurementCanvas } from './components/MeasurementCanvas'
import { ModeTabs } from './components/ModeTabs'
import { ReportPanel } from './components/ReportPanel'
import { ValidationPanel } from './components/ValidationPanel'
import { WeldResultTable } from './components/WeldResultTable'
import { WorkPanel } from './components/WorkPanel'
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
  getCalibrationUiStatus,
  isCalibrationConfirmed,
} from './utils/calibration'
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
        state.confirmedReferenceLengthMm,
        Boolean(state.imageUrl),
        {
          imageQuality,
          savedAverageConfidence: summary.averageConfidence,
        },
      ),
    [
      state.referenceSegment,
      state.weldPath,
      state.confirmedReferenceLengthMm,
      state.imageUrl,
      imageQuality,
      summary.averageConfidence,
    ],
  )

  const calibrationStatus = useMemo(
    () =>
      getCalibrationUiStatus({
        segment: state.referenceSegment,
        draftReferenceLengthMm: state.draftReferenceLengthMm,
        confirmedReferenceLengthMm: state.confirmedReferenceLengthMm,
      }),
    [
      state.referenceSegment,
      state.draftReferenceLengthMm,
      state.confirmedReferenceLengthMm,
    ],
  )

  const calibrationReady = isCalibrationConfirmed(calibrationStatus)

  const nextWeldLabel = `W${state.nextWeldNumber}`
  const canSave =
    calibrationReady &&
    result.mmPerPx !== null &&
    result.weldLengthMm !== null &&
    result.confidenceBreakdown.measurement.score !== null &&
    state.weldPath.points.length >= 2

  const canConfirmReferenceLength =
    Boolean(state.referenceSegment.start) &&
    Boolean(state.referenceSegment.end) &&
    state.draftReferenceLengthMm > 0

  const canSaveRoi =
    calibrationReady &&
    Boolean(roiAnalyzeResult) &&
    !roiResultSaved &&
    result.mmPerPx !== null &&
    (roiAnalyzeResult?.confidence_score ?? 0) >= 70

  const canImportRoiToManual = Boolean(
    roiAnalyzeResult &&
      (roiAnalyzeResult.centerline_points?.length ?? 0) >= 2,
  )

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
        draftReferenceLengthMm: prev.draftReferenceLengthMm,
        confirmedReferenceLengthMm: 0,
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
      `ROI 후보 분석 완료 · ${response.data.estimated_pixel_length.toFixed(1)} px` +
        (response.data.estimated_length_mm !== null
          ? ` / ${response.data.estimated_length_mm.toFixed(2)} mm`
          : '') +
        ` · ${response.data.analysis_method ?? 'estimate'}` +
        ` · 중심선 ${(response.data.centerline_points?.length ?? 0)}점` +
        ' (참고용 · 수동 경로로 가져와 확인하세요)',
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

  const handleDraftReferenceLengthChange = (draftReferenceLengthMm: number) => {
    setState((prev) => ({
      ...prev,
      draftReferenceLengthMm,
    }))
  }

  const handleConfirmReferenceLength = () => {
    if (
      !state.referenceSegment.start ||
      !state.referenceSegment.end ||
      !(state.draftReferenceLengthMm > 0)
    ) {
      setHint('기준점 A–B와 0보다 큰 기준 길이가 필요합니다.')
      return
    }

    const lengthMm = state.draftReferenceLengthMm
    setState((prev) => ({
      ...prev,
      confirmedReferenceLengthMm: lengthMm,
      referenceSegment: {
        ...prev.referenceSegment,
        knownLengthMm: lengthMm,
      },
    }))
    setHint('기준 길이가 설정되었습니다.')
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
          confirmedReferenceLengthMm: 0,
          referenceSegment: {
            ...prev.referenceSegment,
            start: point,
            end: null,
            knownLengthMm: 0,
          },
        }))
        setHint('기준점 A가 지정되었습니다. B 점을 선택하세요.')
        return
      }

      if (!segment.end) {
        setState((prev) => ({
          ...prev,
          confirmedReferenceLengthMm: 0,
          referenceSegment: {
            ...prev.referenceSegment,
            end: point,
            knownLengthMm: 0,
          },
        }))
        setHint(
          '기준점 B가 지정되었습니다. 실제 길이를 mm로 입력한 뒤 「기준 길이 설정」을 누르세요.',
        )
        return
      }

      setState((prev) => ({
        ...prev,
        confirmedReferenceLengthMm: 0,
        referenceSegment: {
          ...createEmptyReferenceSegment(0),
          start: point,
        },
      }))
      setHint(
        '기존 기준선과 캘리브레이션을 초기화하고 새 기준점 A부터 다시 지정합니다.',
      )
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
    if (!calibrationReady) {
      setHint('측정 결과 저장 전에 「기준 길이 설정」으로 캘리브레이션을 완료하세요.')
      return
    }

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

  const handleImportRoiToManual = () => {
    const points = roiAnalyzeResult?.centerline_points
    if (!points || points.length < 2) {
      setHint('가져올 ROI 후보 중심선이 없습니다. 먼저 분석을 실행하세요.')
      return
    }

    setState((prev) => ({
      ...prev,
      mode: 'weld',
      weldPath: {
        id: crypto.randomUUID(),
        points: points.map((p) => ({ x: p.x, y: p.y })),
      },
    }))
    setHint(
      `ROI 후보 중심선 ${points.length}점을 수동 경로로 가져왔습니다. 점을 보정한 뒤 「측정 결과 저장」으로 확정하세요.`,
    )
  }

  const handleSaveRoiResult = () => {
    if (!calibrationReady) {
      setHint('ROI 결과 저장 전에 「기준 길이 설정」으로 캘리브레이션을 완료하세요.')
      return
    }
    if (!roiAnalyzeResult) {
      setHint('저장할 ROI 분석 결과가 없습니다.')
      return
    }
    if (roiAnalyzeResult.confidence_score < 70) {
      setHint(
        '신뢰도 70 미만입니다. 「ROI 후보를 수동 경로로 가져오기」로 보정 후 저장하세요.',
      )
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
      `${saved.label} ROI 후보 결과 저장 완료` +
        (saved.actualLengthMm !== null
          ? ` (${saved.actualLengthMm.toFixed(2)} mm).`
          : ' (캘리브레이션 없음).') +
        ' 참고용 추정값입니다. 다음 ROI를 선택하거나 확인하세요.',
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
      confirmedReferenceLengthMm: 0,
      referenceSegment: createEmptyReferenceSegment(0),
    }))
    setHint(
      '기준점이 초기화되었고 캘리브레이션이 무효화되었습니다. (저장된 용접부는 유지)',
    )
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
          confirmedReferenceLengthMm: 0,
          referenceSegment: {
            ...prev.referenceSegment,
            end: null,
            knownLengthMm: 0,
          },
        }))
        setHint('기준점 B를 되돌렸습니다. 캘리브레이션이 무효화되었습니다.')
        return
      }
      if (state.referenceSegment.start) {
        setState((prev) => ({
          ...prev,
          confirmedReferenceLengthMm: 0,
          referenceSegment: {
            ...prev.referenceSegment,
            start: null,
            knownLengthMm: 0,
          },
        }))
        setHint('기준점 A를 되돌렸습니다. 캘리브레이션이 무효화되었습니다.')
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
      draftReferenceLengthMm: 0,
      confirmedReferenceLengthMm: 0,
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

  const stepUploadDone = Boolean(state.imageUrl)
  const stepCalibDone = calibrationReady && result.mmPerPx !== null
  const stepMeasureDone =
    state.weldPath.points.length >= 2 ||
    Boolean(state.roi) ||
    Boolean(roiAnalyzeResult)
  const stepSaveDone = state.savedWelds.length > 0
  const stepReportDone = validations.length > 0

  const statusManual = state.savedWelds.some(
    (w) => w.measurementMethod === 'manual',
  )
  const statusRoi = state.savedWelds.some(
    (w) => w.measurementMethod === 'roi-opencv',
  )
  const statusDataset = datasetLabels.length > 0

  const qualityScore =
    imageQuality?.overallImageQualityScore ??
    analyzeResult?.quality_result?.quality_score ??
    null

  return (
    <div className="min-h-svh bg-[var(--saas-bg)] text-slate-800">
      <div className="mx-auto flex min-h-svh max-w-[1280px] flex-col px-4 py-6 sm:px-6 lg:px-8">
        <header className="mb-6 flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-indigo-600">
              Vision Measurement
            </p>
            <h1 className="mt-2 font-[family-name:var(--font-display)] text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
              WeldMeasure AI
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-500 sm:text-base">
              CAD 기준 치수와 이미지 분석을 활용한 용접 길이 측정 보조 툴
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:justify-end">
            <span className={`saas-pill ${statusManual ? 'saas-pill-on' : ''}`}>
              Manual Ready{statusManual ? ' ✓' : ''}
            </span>
            <span className={`saas-pill ${statusRoi ? 'saas-pill-on' : ''}`}>
              ROI OpenCV{statusRoi ? ' ✓' : ''}
            </span>
            <span
              className={`saas-pill ${statusDataset ? 'saas-pill-ready' : ''}`}
            >
              Dataset Ready{statusDataset ? ' ✓' : ''}
            </span>
            <span
              className={`saas-pill ${
                backendStatus === 'connected'
                  ? 'saas-pill-ready'
                  : backendStatus === 'disconnected'
                    ? 'saas-pill-warn'
                    : ''
              }`}
            >
              Backend{' '}
              {backendStatus === 'connected'
                ? 'ON'
                : backendStatus === 'checking'
                  ? '…'
                  : 'OFF'}
            </span>
          </div>
        </header>

        <div className="saas-card mb-6 p-4 sm:p-5">
          <CompactStepper
            steps={[
              {
                id: 'upload',
                label: '이미지 업로드',
                done: stepUploadDone,
                active: !stepUploadDone,
              },
              {
                id: 'calib',
                label: '기준 치수 설정',
                done: stepCalibDone,
                active: stepUploadDone && !stepCalibDone,
              },
              {
                id: 'measure',
                label: '측정 방식 선택',
                done: stepMeasureDone,
                active: stepCalibDone && !stepMeasureDone,
              },
              {
                id: 'save',
                label: '결과 저장',
                done: stepSaveDone,
                active: stepMeasureDone && !stepSaveDone,
              },
              {
                id: 'report',
                label: '검증/리포트',
                done: stepReportDone,
                active: stepSaveDone && !stepReportDone,
              },
            ]}
          />
        </div>

        <main className="grid flex-1 gap-5 lg:grid-cols-[minmax(0,1.85fr)_minmax(300px,0.95fr)]">
          <section className="saas-card flex min-w-0 flex-col gap-4 p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold text-slate-950">
                  Image Workspace
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  이미지 위에서 기준선, 측정 경로, ROI, AI 라벨을 지정합니다.
                </p>
              </div>
              <ImageUploader
                fileName={state.imageFileName}
                onUpload={handleUpload}
                onClear={handleClearImage}
              />
            </div>

            {(state.imageFileName ||
              state.imageNaturalSize ||
              qualityScore !== null) && (
              <div className="flex flex-wrap gap-2 text-xs text-slate-500">
                {state.imageFileName && (
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 font-medium text-slate-700">
                    {state.imageFileName}
                  </span>
                )}
                {state.imageNaturalSize && (
                  <span className="rounded-full bg-slate-100 px-2.5 py-1">
                    {state.imageNaturalSize.width} ×{' '}
                    {state.imageNaturalSize.height} px
                  </span>
                )}
                {qualityScore !== null && (
                  <span className="rounded-full bg-indigo-50 px-2.5 py-1 font-medium text-indigo-800">
                    품질 {qualityScore}/100
                  </span>
                )}
              </div>
            )}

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
          </section>

          <aside className="saas-card flex min-w-0 flex-col gap-4 p-5 sm:p-6">
            <div>
              <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold text-slate-950">
                Current Task
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                선택한 모드에 맞는 설정과 작업만 표시됩니다.
              </p>
            </div>

            <ModeTabs
              mode={state.mode}
              onChange={handleModeChange}
              disabled={!state.imageUrl}
            />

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
              compact
            />

            <div className="border-t border-[#E5E7EB] pt-4">
              <WorkPanel
                mode={state.mode}
                disabled={controlsDisabled}
                draftReferenceLengthMm={state.draftReferenceLengthMm}
                confirmedReferenceLengthMm={state.confirmedReferenceLengthMm}
                calibrationStatus={calibrationStatus}
                onDraftReferenceLengthChange={handleDraftReferenceLengthChange}
                onConfirmReferenceLength={handleConfirmReferenceLength}
                canConfirmReferenceLength={canConfirmReferenceLength}
                result={result}
                weldPointCount={state.weldPath.points.length}
                nextWeldLabel={nextWeldLabel}
                canSave={canSave}
                onSaveWeld={handleSaveWeld}
                onResetReference={handleResetReference}
                onResetWeld={handleResetWeld}
                onUndo={handleUndoLastPoint}
                canUndo={canUndo}
                roi={state.roi}
                hasImageFile={Boolean(uploadedFile)}
                isRoiAnalyzing={isRoiAnalyzing}
                roiError={roiAnalyzeError}
                roiResult={roiAnalyzeResult}
                canSaveRoi={canSaveRoi}
                canImportRoiToManual={canImportRoiToManual}
                onRoiAnalyze={() => {
                  void handleRoiAnalyze()
                }}
                onClearRoiResult={() => {
                  setRoiAnalyzeResult(null)
                  setRoiAnalyzeError(null)
                  setRoiResultSaved(false)
                }}
                onImportRoiToManual={handleImportRoiToManual}
                onSaveRoi={handleSaveRoiResult}
                onResetRoi={handleResetRoi}
                labelDraftCount={labelDraftPoints.length}
                labelCount={datasetLabels.length}
                onFinalizeLabel={() => finalizeLabelDraft(false)}
                onClearLabelDraft={() => {
                  setLabelDraftPoints([])
                  setHint('라벨 초안이 취소되었습니다.')
                }}
                canFinalizeLabel={labelDraftPoints.length >= 3}
                onExportYoloTxt={() => {
                  if (datasetLabels.length === 0) return
                  const name = sanitizeSampleName(sampleName)
                  downloadTextFile(generateYoloTxt(datasetLabels), `${name}.txt`)
                  setHint(`${name}.txt 다운로드를 시작했습니다.`)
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
                canExportLabels={datasetLabels.length > 0}
                isExportingZip={isExportingZip}
                hint={hint}
                onResetAll={handleResetAll}
              />
            </div>
          </aside>
        </main>

        <section className="mt-6 space-y-5">
          <WeldResultTable
            welds={state.savedWelds}
            summary={summary}
            onDelete={handleDeleteWeld}
            onExportCsv={handleExportCsv}
          />

          <div className="saas-card space-y-3 p-5 sm:p-6">
            <div>
              <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold text-slate-950">
                Advanced Tools
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Validation, Report, Dataset Builder는 필요할 때만 펼쳐
                사용하세요.
              </p>
            </div>
            <ValidationPanel
              welds={state.savedWelds}
              comparisons={validations}
              summary={validationSummary}
              calibrationReady={calibrationReady}
              onSave={handleSaveValidation}
              onDelete={handleDeleteValidation}
              onExportCsv={handleExportValidationCsv}
            />
            <ReportPanel
              imageFileName={state.imageFileName}
              imageNaturalSize={state.imageNaturalSize}
              imageQuality={imageQuality}
              knownLengthMm={state.confirmedReferenceLengthMm}
              referenceLengthPx={result.referenceLengthPx}
              mmPerPx={result.mmPerPx}
              welds={state.savedWelds}
              summary={summary}
              draft={result}
              validations={validations}
              validationSummary={validationSummary}
              onStatus={setHint}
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
          </div>
        </section>

        <footer className="mt-8 flex flex-col gap-1 border-t border-[#E5E7EB] pt-4 text-xs text-slate-400 sm:flex-row sm:justify-between">
          <p>WeldMeasure AI · SaaS-style measurement workspace</p>
          <p className="font-medium text-slate-500">
            /health · /analyze-image · /analyze-weld-roi
          </p>
        </footer>
      </div>
    </div>
  )
}

export default App
