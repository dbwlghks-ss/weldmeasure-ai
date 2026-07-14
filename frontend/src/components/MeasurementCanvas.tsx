import {
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import type {
  ImageNaturalSize,
  ImageRoi,
  MeasurementMode,
  Point2D,
  ReferenceSegment,
  WeldMeasurementResult,
  WeldPath,
} from '../types/measurement'
import type { DatasetLabel, PolygonPoint } from '../types/dataset'
import {
  canvasEventToImagePoint,
  computeContainLayout,
} from '../utils/geometry'

const REFERENCE_COLOR = '#2563eb'
const DRAFT_POINT = '#f59e0b'
const DRAFT_STROKE = '#ea580c'
const SAVED_STROKE = 'rgba(251, 191, 36, 0.45)'
const SAVED_POINT = 'rgba(251, 191, 36, 0.55)'
const SAVED_ROI_STROKE = 'rgba(124, 58, 237, 0.85)'
const SAVED_ROI_FILL = 'rgba(124, 58, 237, 0.12)'
const ROI_STROKE = '#16a34a'
const ROI_FILL = 'rgba(22, 163, 74, 0.12)'
const ROI_PREVIEW = '#7c3aed'
const LABEL_STROKE = 'rgba(13, 148, 136, 0.95)'
const LABEL_FILL = 'rgba(20, 184, 166, 0.28)'
const LABEL_DRAFT_STROKE = '#0d9488'
const LABEL_DRAFT_POINT = '#14b8a6'

function pointsToRoi(a: Point2D, b: Point2D): ImageRoi {
  const x = Math.min(a.x, b.x)
  const y = Math.min(a.y, b.y)
  return {
    x,
    y,
    width: Math.abs(b.x - a.x),
    height: Math.abs(b.y - a.y),
  }
}

interface MeasurementCanvasProps {
  imageUrl: string | null
  imageNaturalSize: ImageNaturalSize | null
  mode: MeasurementMode
  referenceSegment: ReferenceSegment
  weldPath: WeldPath
  savedWelds: WeldMeasurementResult[]
  roi: ImageRoi | null
  datasetLabels: DatasetLabel[]
  labelDraftPoints: PolygonPoint[]
  weldLengthMm: number | null
  weldLengthPx: number | null
  onImageLoad: (size: ImageNaturalSize) => void
  onPoint: (point: Point2D) => void
  onRoiChange: (roi: ImageRoi | null) => void
  onFinalizeLabelDraft: () => void
}

export function MeasurementCanvas({
  imageUrl,
  imageNaturalSize,
  mode,
  referenceSegment,
  weldPath,
  savedWelds,
  roi,
  datasetLabels,
  labelDraftPoints,
  weldLengthMm,
  weldLengthPx,
  onImageLoad,
  onPoint,
  onRoiChange,
  onFinalizeLabelDraft,
}: MeasurementCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const imageRef = useRef<HTMLImageElement | null>(null)
  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 })

  const dragStartRef = useRef<Point2D | null>(null)
  const draggingRef = useRef(false)
  const movedRef = useRef(false)
  const clickCornerRef = useRef<Point2D | null>(null)
  const [roiPreview, setRoiPreview] = useState<ImageRoi | null>(null)
  const [pendingCorner, setPendingCorner] = useState<Point2D | null>(null)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    const update = () => {
      setContainerSize({
        width: el.clientWidth,
        height: el.clientHeight,
      })
    }

    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [imageUrl])

  useEffect(() => {
    if (!imageUrl) {
      imageRef.current = null
      return
    }

    let cancelled = false
    const image = new Image()
    image.decoding = 'async'
    image.src = imageUrl
    image.onload = () => {
      if (cancelled) return
      imageRef.current = image
      onImageLoad({ width: image.naturalWidth, height: image.naturalHeight })
    }

    return () => {
      cancelled = true
      image.onload = null
    }
  }, [imageUrl, onImageLoad])

  useEffect(() => {
    // Reset ROI interaction helpers when leaving ROI mode.
    if (mode !== 'roi') {
      dragStartRef.current = null
      draggingRef.current = false
      movedRef.current = false
      clickCornerRef.current = null
      setRoiPreview(null)
      setPendingCorner(null)
    }
  }, [mode])

  useEffect(() => {
    const canvas = canvasRef.current
    const image = imageRef.current
    if (!canvas || !image || !imageNaturalSize) return
    if (containerSize.width <= 0 || containerSize.height <= 0) return

    const layout = computeContainLayout(
      imageNaturalSize,
      containerSize.width,
      containerSize.height,
    )

    canvas.width = imageNaturalSize.width
    canvas.height = imageNaturalSize.height
    canvas.style.width = `${layout.displayWidth}px`
    canvas.style.height = `${layout.displayHeight}px`

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)

    const draftLineWidth = Math.max(2.5, 2.8 / layout.scale)
    const savedLineWidth = Math.max(1.5, 1.6 / layout.scale)
    const draftPointRadius = Math.max(3.5, 5 / layout.scale)
    const savedPointRadius = Math.max(2.5, 3.5 / layout.scale)
    const fontSize = Math.max(11, 13 / layout.scale)

    const drawPoint = (
      point: Point2D,
      color: string,
      label: string | null,
      radius: number,
    ) => {
      ctx.beginPath()
      ctx.arc(point.x, point.y, radius, 0, Math.PI * 2)
      ctx.fillStyle = color
      ctx.fill()
      ctx.lineWidth = Math.max(1, radius * 0.35)
      ctx.strokeStyle = '#ffffff'
      ctx.stroke()

      if (!label) return

      ctx.font = `600 ${fontSize}px IBM Plex Sans, sans-serif`
      ctx.lineWidth = Math.max(2, fontSize * 0.2)
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)'
      ctx.fillStyle = '#ffffff'
      const labelX = point.x + radius + 4 / layout.scale
      const labelY = point.y - radius - 2 / layout.scale
      ctx.strokeText(label, labelX, labelY)
      ctx.fillText(label, labelX, labelY)
    }

    const drawPolyline = (
      points: Point2D[],
      color: string,
      width: number,
    ) => {
      if (points.length < 2) return
      ctx.beginPath()
      ctx.moveTo(points[0].x, points[0].y)
      for (let i = 1; i < points.length; i += 1) {
        ctx.lineTo(points[i].x, points[i].y)
      }
      ctx.strokeStyle = color
      ctx.lineWidth = width
      ctx.lineJoin = 'round'
      ctx.lineCap = 'round'
      ctx.stroke()
    }

    const drawRoiBox = (
      box: ImageRoi,
      stroke: string,
      fill: string,
      labelText: string,
      dashed = false,
    ) => {
      ctx.save()
      ctx.fillStyle = fill
      ctx.fillRect(box.x, box.y, box.width, box.height)
      ctx.strokeStyle = stroke
      ctx.lineWidth = Math.max(2, 2.5 / layout.scale)
      ctx.setLineDash(dashed ? [8 / layout.scale, 6 / layout.scale] : [])
      ctx.strokeRect(box.x, box.y, box.width, box.height)
      ctx.setLineDash([])
      ctx.font = `600 ${fontSize}px IBM Plex Sans, sans-serif`
      ctx.fillStyle = stroke
      ctx.fillText(
        labelText,
        box.x + 6 / layout.scale,
        box.y + fontSize + 4 / layout.scale,
      )
      ctx.restore()
    }

    const pathMidpoint = (points: Point2D[]): Point2D | null => {
      if (points.length === 0) return null
      if (points.length === 1) return points[0]
      const midIndex = Math.floor((points.length - 1) / 2)
      const a = points[midIndex]
      const b = points[Math.min(midIndex + 1, points.length - 1)]
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    }

    const drawPolygon = (
      points: PolygonPoint[],
      stroke: string,
      fill: string,
      labelText: string | null,
      closed: boolean,
    ) => {
      if (points.length === 0) return
      ctx.save()
      ctx.beginPath()
      ctx.moveTo(points[0].x, points[0].y)
      for (let i = 1; i < points.length; i += 1) {
        ctx.lineTo(points[i].x, points[i].y)
      }
      if (closed && points.length >= 3) {
        ctx.closePath()
        ctx.fillStyle = fill
        ctx.fill()
      }
      ctx.strokeStyle = stroke
      ctx.lineWidth = Math.max(2, 2.4 / layout.scale)
      ctx.lineJoin = 'round'
      ctx.lineCap = 'round'
      ctx.stroke()
      if (labelText && points.length > 0) {
        const cx =
          points.reduce((sum, p) => sum + p.x, 0) / points.length
        const cy =
          points.reduce((sum, p) => sum + p.y, 0) / points.length
        ctx.font = `700 ${fontSize}px IBM Plex Sans, sans-serif`
        ctx.lineWidth = Math.max(2, fontSize * 0.18)
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.75)'
        ctx.fillStyle = '#ecfdf5'
        ctx.strokeText(labelText, cx + 4 / layout.scale, cy)
        ctx.fillText(labelText, cx + 4 / layout.scale, cy)
      }
      ctx.restore()
    }

    for (const weld of savedWelds) {
      if (weld.measurementMethod === 'roi-opencv' && weld.roi) {
        drawRoiBox(
          weld.roi,
          SAVED_ROI_STROKE,
          SAVED_ROI_FILL,
          `${weld.label} · ROI`,
          false,
        )
        continue
      }

      drawPolyline(weld.points, SAVED_STROKE, savedLineWidth)
      weld.points.forEach((point) => {
        drawPoint(point, SAVED_POINT, null, savedPointRadius)
      })
      const mid = pathMidpoint(weld.points)
      if (mid) {
        ctx.font = `600 ${fontSize}px IBM Plex Sans, sans-serif`
        ctx.fillStyle = 'rgba(253, 230, 138, 0.9)'
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.7)'
        ctx.lineWidth = Math.max(2, fontSize * 0.18)
        ctx.strokeText(weld.label, mid.x + 6 / layout.scale, mid.y - 6 / layout.scale)
        ctx.fillText(weld.label, mid.x + 6 / layout.scale, mid.y - 6 / layout.scale)
      }
    }

    if (referenceSegment.start && referenceSegment.end) {
      drawPolyline(
        [referenceSegment.start, referenceSegment.end],
        REFERENCE_COLOR,
        Math.max(2, 2 / layout.scale),
      )
    }
    if (referenceSegment.start) {
      drawPoint(referenceSegment.start, REFERENCE_COLOR, 'A', draftPointRadius)
    }
    if (referenceSegment.end) {
      drawPoint(referenceSegment.end, REFERENCE_COLOR, 'B', draftPointRadius)
    }

    if (weldPath.points.length > 0) {
      drawPolyline(weldPath.points, DRAFT_STROKE, draftLineWidth)
      weldPath.points.forEach((point, index) => {
        drawPoint(point, DRAFT_POINT, `P${index + 1}`, draftPointRadius)
      })
    }

    if (roi) {
      drawRoiBox(roi, ROI_STROKE, ROI_FILL, 'ROI', false)
    }
    if (roiPreview) {
      drawRoiBox(roiPreview, ROI_PREVIEW, SAVED_ROI_FILL, 'ROI', true)
    }
    if (pendingCorner) {
      drawPoint(pendingCorner, ROI_PREVIEW, 'ROI1', draftPointRadius)
    }

    datasetLabels.forEach((item, index) => {
      drawPolygon(
        item.points,
        LABEL_STROKE,
        LABEL_FILL,
        `L${index + 1}`,
        true,
      )
    })

    if (labelDraftPoints.length > 0) {
      drawPolygon(
        labelDraftPoints,
        LABEL_DRAFT_STROKE,
        'rgba(20, 184, 166, 0.12)',
        null,
        false,
      )
      if (labelDraftPoints.length >= 2) {
        drawPolyline(
          [
            labelDraftPoints[labelDraftPoints.length - 1],
            labelDraftPoints[0],
          ],
          'rgba(13, 148, 136, 0.35)',
          Math.max(1.5, 1.5 / layout.scale),
        )
      }
      labelDraftPoints.forEach((point, index) => {
        drawPoint(
          point,
          LABEL_DRAFT_POINT,
          `V${index + 1}`,
          draftPointRadius,
        )
      })
    }

    if (
      weldPath.points.length >= 2 &&
      (weldLengthMm !== null || weldLengthPx !== null)
    ) {
      const anchor = pathMidpoint(weldPath.points)
      if (anchor) {
        const label =
          weldLengthMm !== null
            ? `${weldLengthMm.toFixed(2)} mm`
            : `${(weldLengthPx ?? 0).toFixed(1)} px`

        ctx.font = `700 ${Math.max(12, 14 / layout.scale)}px Sora, sans-serif`
        const paddingX = 8 / layout.scale
        const paddingY = 5 / layout.scale
        const textWidth = ctx.measureText(label).width
        const boxW = textWidth + paddingX * 2
        const boxH = Math.max(12, 14 / layout.scale) + paddingY * 2

        ctx.fillStyle = 'rgba(15, 23, 42, 0.88)'
        ctx.fillRect(
          anchor.x - boxW / 2,
          anchor.y - boxH - 6 / layout.scale,
          boxW,
          boxH,
        )
        ctx.fillStyle = '#fde68a'
        ctx.fillText(
          label,
          anchor.x - textWidth / 2,
          anchor.y -
            boxH / 2 -
            6 / layout.scale +
            Math.max(12, 14 / layout.scale) * 0.35,
        )
      }
    }
  }, [
    containerSize,
    imageNaturalSize,
    referenceSegment,
    weldPath,
    savedWelds,
    roi,
    roiPreview,
    pendingCorner,
    datasetLabels,
    labelDraftPoints,
    weldLengthMm,
    weldLengthPx,
  ])

  const readPoint = (
    event: ReactMouseEvent<HTMLCanvasElement> | ReactPointerEvent<HTMLCanvasElement>,
  ): Point2D | null => {
    const canvas = canvasRef.current
    if (!canvas || !imageNaturalSize || !imageUrl) return null
    return canvasEventToImagePoint(event, canvas)
  }

  const handlePointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (mode !== 'roi') return
    const point = readPoint(event)
    if (!point) return
    event.currentTarget.setPointerCapture(event.pointerId)
    dragStartRef.current = point
    draggingRef.current = true
    movedRef.current = false
    setRoiPreview({ x: point.x, y: point.y, width: 0, height: 0 })
  }

  const handlePointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (mode !== 'roi' || !draggingRef.current || !dragStartRef.current) return
    const point = readPoint(event)
    if (!point) return
    const draft = pointsToRoi(dragStartRef.current, point)
    if (draft.width > 3 || draft.height > 3) {
      movedRef.current = true
    }
    setRoiPreview(draft)
  }

  const finishRoi = (box: ImageRoi) => {
    if (box.width < 4 || box.height < 4) return
    onRoiChange({
      x: Math.round(box.x),
      y: Math.round(box.y),
      width: Math.round(box.width),
      height: Math.round(box.height),
    })
    setPendingCorner(null)
    clickCornerRef.current = null
    setRoiPreview(null)
  }

  const handlePointerUp = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (mode !== 'roi') return
    const point = readPoint(event)
    const start = dragStartRef.current
    draggingRef.current = false
    dragStartRef.current = null

    if (!point || !start) {
      setRoiPreview(null)
      return
    }

    if (movedRef.current) {
      finishRoi(pointsToRoi(start, point))
      return
    }

    // Tap / two-click corner selection
    setRoiPreview(null)
    if (!clickCornerRef.current) {
      clickCornerRef.current = point
      setPendingCorner(point)
      return
    }

    finishRoi(pointsToRoi(clickCornerRef.current, point))
  }

  const handleClick = (event: ReactMouseEvent<HTMLCanvasElement>) => {
    if (mode === 'roi') return
    const point = readPoint(event)
    if (!point) return
    onPoint(point)
  }

  const handleDoubleClick = (event: ReactMouseEvent<HTMLCanvasElement>) => {
    if (mode !== 'labeling') return
    event.preventDefault()
    onFinalizeLabelDraft()
  }

  if (!imageUrl) {
    return (
      <div className="flex min-h-[420px] items-center justify-center rounded-lg border border-dashed border-slate-300 bg-[linear-gradient(180deg,#f8fafc_0%,#eef2f7_100%)]">
        <div className="px-6 text-center">
          <p className="font-[family-name:var(--font-display)] text-lg font-semibold text-slate-800">
            측정 캔버스
          </p>
          <p className="mt-2 max-w-sm text-sm leading-relaxed text-slate-500">
            이미지를 업로드하면 비율을 유지한 채 표시됩니다. 기준 구간, 용접
            경로, ROI, AI 라벨링 polygon을 지정할 수 있습니다.
          </p>
        </div>
      </div>
    )
  }

  const modeLabel =
    mode === 'reference'
      ? '기준 구간 선택 중 (A → B)'
      : mode === 'weld'
        ? '용접 경로 측정 중 (강조) · 저장본은 옅은 표시'
        : mode === 'roi'
          ? 'ROI 영역 선택 중 · 드래그 또는 두 점 클릭'
          : 'AI 라벨링 중 · 클릭으로 점 추가 · 더블클릭으로 polygon 완료'

  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-950/95 shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2">
        <p className="text-xs font-medium tracking-wide text-slate-300">
          {modeLabel}
        </p>
        <p className="text-[11px] text-slate-500">
          저장 {savedWelds.length}개 · 라벨 {datasetLabels.length}개 · contain
        </p>
      </div>
      <div
        ref={containerRef}
        className="relative flex h-[min(62vh,640px)] min-h-[360px] items-center justify-center bg-[radial-gradient(circle_at_top,#1e293b_0%,#020617_70%)] p-3"
      >
        <canvas
          ref={canvasRef}
          onClick={handleClick}
          onDoubleClick={handleDoubleClick}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="cursor-crosshair touch-none"
        />
      </div>
    </div>
  )
}
