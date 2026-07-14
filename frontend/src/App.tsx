import { useCallback, useEffect, useMemo, useState } from 'react'
import { ImageUploader } from './components/ImageUploader'
import { MeasurementCanvas } from './components/MeasurementCanvas'
import { ModeSelector } from './components/ModeSelector'
import { ResultPanel } from './components/ResultPanel'
import {
  createEmptyReferenceSegment,
  createEmptyWeldPath,
  createInitialMeasurementState,
  type ImageNaturalSize,
  type MeasurementMode,
  type Point2D,
} from './types/measurement'
import { computeMeasurementResult } from './utils/geometry'

function App() {
  const [state, setState] = useState(createInitialMeasurementState)
  const [hint, setHint] = useState<string | null>(null)

  useEffect(() => {
    return () => {
      if (state.imageUrl) URL.revokeObjectURL(state.imageUrl)
    }
  }, [state.imageUrl])

  useEffect(() => {
    if (!hint) return
    const timer = window.setTimeout(() => setHint(null), 2800)
    return () => window.clearTimeout(timer)
  }, [hint])

  const result = useMemo(
    () =>
      computeMeasurementResult(
        state.referenceSegment,
        state.weldPath,
        state.knownLengthMm,
        state.imageNaturalSize,
        Boolean(state.imageUrl),
      ),
    [
      state.referenceSegment,
      state.weldPath,
      state.knownLengthMm,
      state.imageNaturalSize,
      state.imageUrl,
    ],
  )

  const referenceCount =
    Number(Boolean(state.referenceSegment.start)) +
    Number(Boolean(state.referenceSegment.end))

  const canUndo =
    state.mode === 'reference'
      ? referenceCount > 0
      : state.weldPath.points.length > 0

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
    setHint('이미지가 업로드되었습니다. 기준 구간 A–B를 선택하세요.')
  }

  const handleClearImage = () => {
    setState((prev) => {
      if (prev.imageUrl) URL.revokeObjectURL(prev.imageUrl)
      return createInitialMeasurementState()
    })
    setHint(null)
  }

  const handleModeChange = (mode: MeasurementMode) => {
    setState((prev) => ({ ...prev, mode }))
    setHint(
      mode === 'reference'
        ? '기준 구간 모드: A, B 두 점을 클릭하세요.'
        : '용접 경로 모드: 경로를 따라 점을 연속으로 찍으세요.',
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

  const handlePoint = (point: Point2D) => {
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
    setHint(`용접 경로 점 W${nextIndex} 추가됨`)
  }

  const handleResetReference = () => {
    setState((prev) => ({
      ...prev,
      referenceSegment: createEmptyReferenceSegment(prev.knownLengthMm),
    }))
    setHint('기준점이 초기화되었습니다.')
  }

  const handleResetWeld = () => {
    setState((prev) => ({
      ...prev,
      weldPath: createEmptyWeldPath(),
    }))
    setHint('용접 경로가 초기화되었습니다.')
  }

  const handleUndoLastPoint = () => {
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
    setHint('마지막 용접 경로 점을 되돌렸습니다.')
  }

  const handleResetAll = () => {
    setState((prev) => ({
      ...prev,
      mode: 'reference',
      knownLengthMm: 0,
      referenceSegment: createEmptyReferenceSegment(0),
      weldPath: createEmptyWeldPath(),
    }))
    setHint('측정 데이터가 전체 초기화되었습니다.')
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
              CAD 기준 치수 기반 용접 길이 측정 보조 툴
            </p>
          </div>
          <div className="inline-flex items-center gap-2 self-start rounded-md border border-blue-800/20 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-900 sm:self-auto">
            <span className="h-1.5 w-1.5 rounded-sm bg-blue-600" />
            Manual Measurement MVP
          </div>
        </header>

        <div className="mb-5 rounded-lg border border-slate-200 bg-white/80 p-4 shadow-sm backdrop-blur">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
            사용 순서
          </p>
          <ol className="mt-3 grid gap-2 text-sm text-slate-700 sm:grid-cols-2 lg:grid-cols-5">
            <li className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
              <span className="font-semibold text-blue-700">1.</span> 제품 사진을
              업로드합니다.
            </li>
            <li className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
              <span className="font-semibold text-blue-700">2.</span> CAD 치수를
              아는 기준 구간 양 끝점(A–B)을 선택합니다.
            </li>
            <li className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
              <span className="font-semibold text-blue-700">3.</span> 실제 기준
              길이를 mm로 입력합니다.
            </li>
            <li className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
              <span className="font-semibold text-blue-700">4.</span> 용접 경로를
              따라 점을 찍습니다.
            </li>
            <li className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
              <span className="font-semibold text-blue-700">5.</span> 측정 길이와
              신뢰도를 확인합니다.
            </li>
          </ol>
        </div>

        <main className="grid flex-1 gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(280px,0.9fr)]">
          <section className="flex min-w-0 flex-col gap-4">
            <div className="rounded-lg border border-slate-200 bg-white/80 p-4 shadow-sm backdrop-blur">
              <ImageUploader
                fileName={state.imageFileName}
                onUpload={handleUpload}
                onClear={handleClearImage}
              />
            </div>

            <div className="rounded-lg border border-slate-200 bg-white/80 p-3 shadow-sm backdrop-blur">
              <div className="flex flex-wrap gap-2">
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
                  className="rounded-md border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  전체 초기화
                </button>
              </div>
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
              />
            </div>

            <MeasurementCanvas
              imageUrl={state.imageUrl}
              imageNaturalSize={state.imageNaturalSize}
              mode={state.mode}
              referenceSegment={state.referenceSegment}
              weldPath={state.weldPath}
              weldLengthMm={result.weldLengthMm}
              weldLengthPx={result.weldLengthPx}
              onImageLoad={handleImageLoad}
              onPoint={handlePoint}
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
              />
            </div>

            <ResultPanel
              knownLengthMm={state.knownLengthMm}
              onKnownLengthChange={handleKnownLengthChange}
              imageNaturalSize={state.imageNaturalSize}
              result={result}
              weldPointCount={state.weldPath.points.length}
            />
          </section>
        </main>

        <footer className="mt-6 flex flex-col gap-2 border-t border-slate-200/80 pt-4 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <p>현재 개발 단계: Manual Measurement MVP · AI / Backend 미연동</p>
          <p className="font-medium text-slate-600">
            기준선(파랑 A–B) · 용접 경로(주황 W1…) · 결과/신뢰도 확인
          </p>
        </footer>
      </div>
    </div>
  )
}

export default App
