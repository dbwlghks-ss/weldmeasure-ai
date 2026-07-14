import {
  useCallback,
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
  clampViewScale,
  computeCenteredPan,
  computeFitScale,
  MAX_VIEW_SCALE,
  MIN_VIEW_SCALE,
  screenToImagePoint,
  zoomAtContainerPoint,
  type CanvasViewTransform,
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

/** Screen-space px; below = click (place point), above = pan drag */
const DRAG_THRESHOLD = 5

const ZOOM_STEP = 1.2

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

  const [view, setView] = useState<CanvasViewTransform>({
    scale: 1,
    panX: 0,
    panY: 0,
  })
  const viewRef = useRef(view)
  viewRef.current = view

  const [spaceHeld, setSpaceHeld] = useState(false)
  const [isPanning, setIsPanning] = useState(false)
  const panStartRef = useRef<{
    clientX: number
    clientY: number
    panX: number
    panY: number
  } | null>(null)
  /** Left-button press awaiting click-vs-drag decision (non-ROI modes). */
  const pendingLeftRef = useRef<{
    clientX: number
    clientY: number
    panX: number
    panY: number
    pointerId: number
  } | null>(null)
  const didPanRef = useRef(false)
  const panPointerIdRef = useRef<number | null>(null)

  const dragStartRef = useRef<Point2D | null>(null)
  const draggingRef = useRef(false)
  const movedRef = useRef(false)
  const clickCornerRef = useRef<Point2D | null>(null)
  const [roiPreview, setRoiPreview] = useState<ImageRoi | null>(null)
  const [pendingCorner, setPendingCorner] = useState<Point2D | null>(null)

  const fitAppliedForImageRef = useRef<string | null>(null)
  const drawRafRef = useRef<number | null>(null)

  const applyFit = useCallback(() => {
    if (!imageNaturalSize || containerSize.width <= 0 || containerSize.height <= 0) {
      return
    }
    const scale = clampViewScale(
      computeFitScale(
        imageNaturalSize,
        containerSize.width,
        containerSize.height,
      ),
    )
    const pan = computeCenteredPan(
      imageNaturalSize,
      scale,
      containerSize.width,
      containerSize.height,
    )
    setView({ scale, panX: pan.x, panY: pan.y })
  }, [containerSize.height, containerSize.width, imageNaturalSize])

  const applyActualSize = useCallback(() => {
    if (!imageNaturalSize || containerSize.width <= 0 || containerSize.height <= 0) {
      return
    }
    const scale = 1
    const pan = computeCenteredPan(
      imageNaturalSize,
      scale,
      containerSize.width,
      containerSize.height,
    )
    setView({ scale, panX: pan.x, panY: pan.y })
  }, [containerSize.height, containerSize.width, imageNaturalSize])

  const zoomByFactor = useCallback(
    (factor: number, towardCenter = true) => {
      if (!imageNaturalSize) return
      const container = containerRef.current
      if (!container) return
      const rect = container.getBoundingClientRect()
      const cx = towardCenter ? rect.width / 2 : rect.width / 2
      const cy = towardCenter ? rect.height / 2 : rect.height / 2
      setView((prev) =>
        zoomAtContainerPoint(prev, prev.scale * factor, cx, cy),
      )
    },
    [imageNaturalSize],
  )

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
      fitAppliedForImageRef.current = null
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

  // Fit when a new image is ready and the container has size.
  useEffect(() => {
    if (!imageUrl || !imageNaturalSize) return
    if (containerSize.width <= 0 || containerSize.height <= 0) return
    if (fitAppliedForImageRef.current === imageUrl) return
    fitAppliedForImageRef.current = imageUrl
    applyFit()
  }, [applyFit, containerSize.height, containerSize.width, imageNaturalSize, imageUrl])

  useEffect(() => {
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
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Space') return
      if (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement ||
        event.target instanceof HTMLSelectElement
      ) {
        return
      }
      event.preventDefault()
      setSpaceHeld(true)
    }
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code !== 'Space') return
      setSpaceHeld(false)
    }
    const onBlur = () => setSpaceHeld(false)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [])

  // Position / CSS size — pan-only updates avoid reallocating the canvas buffer.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !imageNaturalSize) return
    const scale = view.scale
    canvas.style.width = `${imageNaturalSize.width * scale}px`
    canvas.style.height = `${imageNaturalSize.height * scale}px`
    canvas.style.left = `${view.panX}px`
    canvas.style.top = `${view.panY}px`
  }, [imageNaturalSize, view.panX, view.panY, view.scale])

  // Non-passive wheel so preventDefault actually blocks page scroll.
  useEffect(() => {
    const el = containerRef.current
    if (!el || !imageUrl) return
    const onWheel = (event: WheelEvent) => {
      if (!imageNaturalSize) return
      event.preventDefault()
      const rect = el.getBoundingClientRect()
      const localX = event.clientX - rect.left
      const localY = event.clientY - rect.top
      const factor = event.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP
      setView((prev) =>
        zoomAtContainerPoint(prev, prev.scale * factor, localX, localY),
      )
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [imageNaturalSize, imageUrl])

  useEffect(() => {
    const canvas = canvasRef.current
    const image = imageRef.current
    if (!canvas || !image || !imageNaturalSize) return
    if (containerSize.width <= 0 || containerSize.height <= 0) return

    const scale = view.scale
    if (
      canvas.width !== imageNaturalSize.width ||
      canvas.height !== imageNaturalSize.height
    ) {
      canvas.width = imageNaturalSize.width
      canvas.height = imageNaturalSize.height
    }

    const paint = () => {
      const ctx = canvas.getContext('2d')
      if (!ctx) return

      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height)

      const draftLineWidth = Math.max(2.5, 2.8 / scale)
      const savedLineWidth = Math.max(1.5, 1.6 / scale)
      const draftPointRadius = Math.max(3.5, 5 / scale)
      const savedPointRadius = Math.max(2.5, 3.5 / scale)
      const fontSize = Math.max(11, 13 / scale)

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
        const labelX = point.x + radius + 4 / scale
        const labelY = point.y - radius - 2 / scale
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
        ctx.lineWidth = Math.max(2, 2.5 / scale)
        ctx.setLineDash(dashed ? [8 / scale, 6 / scale] : [])
        ctx.strokeRect(box.x, box.y, box.width, box.height)
        ctx.setLineDash([])
        ctx.font = `600 ${fontSize}px IBM Plex Sans, sans-serif`
        ctx.fillStyle = stroke
        ctx.fillText(
          labelText,
          box.x + 6 / scale,
          box.y + fontSize + 4 / scale,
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
        ctx.lineWidth = Math.max(2, 2.4 / scale)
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
          ctx.strokeText(labelText, cx + 4 / scale, cy)
          ctx.fillText(labelText, cx + 4 / scale, cy)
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
          ctx.strokeText(weld.label, mid.x + 6 / scale, mid.y - 6 / scale)
          ctx.fillText(weld.label, mid.x + 6 / scale, mid.y - 6 / scale)
        }
      }

      if (referenceSegment.start && referenceSegment.end) {
        drawPolyline(
          [referenceSegment.start, referenceSegment.end],
          REFERENCE_COLOR,
          Math.max(2, 2 / scale),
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
            Math.max(1.5, 1.5 / scale),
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

          ctx.font = `700 ${Math.max(12, 14 / scale)}px Sora, sans-serif`
          const paddingX = 8 / scale
          const paddingY = 5 / scale
          const textWidth = ctx.measureText(label).width
          const boxW = textWidth + paddingX * 2
          const boxH = Math.max(12, 14 / scale) + paddingY * 2

          ctx.fillStyle = 'rgba(15, 23, 42, 0.88)'
          ctx.fillRect(
            anchor.x - boxW / 2,
            anchor.y - boxH - 6 / scale,
            boxW,
            boxH,
          )
          ctx.fillStyle = '#fde68a'
          ctx.fillText(
            label,
            anchor.x - textWidth / 2,
            anchor.y -
              boxH / 2 -
              6 / scale +
              Math.max(12, 14 / scale) * 0.35,
          )
        }
      }
    }

    if (drawRafRef.current !== null) {
      cancelAnimationFrame(drawRafRef.current)
    }
    drawRafRef.current = requestAnimationFrame(() => {
      paint()
      drawRafRef.current = null
    })

    return () => {
      if (drawRafRef.current !== null) {
        cancelAnimationFrame(drawRafRef.current)
        drawRafRef.current = null
      }
    }
  }, [
    containerSize,
    imageNaturalSize,
    view.scale,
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
    event: { clientX: number; clientY: number },
  ): Point2D | null => {
    const container = containerRef.current
    if (!container || !imageNaturalSize || !imageUrl) return null
    const rect = container.getBoundingClientRect()
    return screenToImagePoint(
      event.clientX,
      event.clientY,
      rect,
      viewRef.current,
      imageNaturalSize,
    )
  }

  const beginPan = (
    event: ReactPointerEvent<HTMLCanvasElement>,
    origin: { clientX: number; clientY: number; panX: number; panY: number },
  ) => {
    event.currentTarget.setPointerCapture(event.pointerId)
    panPointerIdRef.current = event.pointerId
    panStartRef.current = origin
    pendingLeftRef.current = null
    didPanRef.current = true
    setIsPanning(true)
  }

  const endPan = () => {
    setIsPanning(false)
    panStartRef.current = null
    panPointerIdRef.current = null
  }

  const updatePanFromEvent = (event: { clientX: number; clientY: number }) => {
    const start = panStartRef.current
    if (!start) return
    const dx = event.clientX - start.clientX
    const dy = event.clientY - start.clientY
    if (Math.hypot(dx, dy) > 1) {
      didPanRef.current = true
    }
    setView({
      scale: viewRef.current.scale,
      panX: start.panX + dx,
      panY: start.panY + dy,
    })
  }

  const handlePointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    // Right / middle: always pan immediately
    if (event.button === 2 || event.button === 1) {
      event.preventDefault()
      beginPan(event, {
        clientX: event.clientX,
        clientY: event.clientY,
        panX: viewRef.current.panX,
        panY: viewRef.current.panY,
      })
      return
    }

    if (event.button !== 0) return

    // Space+left: immediate pan in any mode
    if (spaceHeld) {
      event.preventDefault()
      beginPan(event, {
        clientX: event.clientX,
        clientY: event.clientY,
        panX: viewRef.current.panX,
        panY: viewRef.current.panY,
      })
      return
    }

    // ROI: left drag draws box / two-click corners (not pan)
    if (mode === 'roi') {
      const point = readPoint(event)
      if (!point) return
      event.currentTarget.setPointerCapture(event.pointerId)
      dragStartRef.current = point
      draggingRef.current = true
      movedRef.current = false
      didPanRef.current = false
      setRoiPreview({ x: point.x, y: point.y, width: 0, height: 0 })
      return
    }

    // reference / weld / labeling: wait to distinguish click vs drag-pan
    event.currentTarget.setPointerCapture(event.pointerId)
    pendingLeftRef.current = {
      clientX: event.clientX,
      clientY: event.clientY,
      panX: viewRef.current.panX,
      panY: viewRef.current.panY,
      pointerId: event.pointerId,
    }
    didPanRef.current = false
  }

  const handlePointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    // Promote pending left press to pan once past threshold
    if (pendingLeftRef.current && !panStartRef.current) {
      const pending = pendingLeftRef.current
      const dist = Math.hypot(
        event.clientX - pending.clientX,
        event.clientY - pending.clientY,
      )
      if (dist > DRAG_THRESHOLD) {
        beginPan(event, {
          clientX: pending.clientX,
          clientY: pending.clientY,
          panX: pending.panX,
          panY: pending.panY,
        })
        updatePanFromEvent(event)
        return
      }
    }

    if (panStartRef.current) {
      updatePanFromEvent(event)
      return
    }

    if (mode !== 'roi' || !draggingRef.current || !dragStartRef.current) return
    if ((event.buttons & 1) === 0) return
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
    const releaseCapture = () => {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId)
      }
    }

    // Active pan (right / middle / left-drag / space)
    if (panStartRef.current) {
      releaseCapture()
      endPan()
      pendingLeftRef.current = null
      // suppress any following click
      didPanRef.current = true
      return
    }

    // Short left click in point modes → place point
    if (pendingLeftRef.current && event.button === 0 && mode !== 'roi') {
      const movedFar =
        Math.hypot(
          event.clientX - pendingLeftRef.current.clientX,
          event.clientY - pendingLeftRef.current.clientY,
        ) > DRAG_THRESHOLD
      pendingLeftRef.current = null
      releaseCapture()
      if (!movedFar && !didPanRef.current) {
        const point = readPoint(event)
        if (point) onPoint(point)
      }
      return
    }

    pendingLeftRef.current = null

    if (mode !== 'roi') return
    if (event.button !== 0) return
    releaseCapture()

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

    setRoiPreview(null)
    if (!clickCornerRef.current) {
      clickCornerRef.current = point
      setPendingCorner(point)
      return
    }

    finishRoi(pointsToRoi(clickCornerRef.current, point))
  }

  const handlePointerLeave = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!panStartRef.current) return
    if (event.buttons === 0) {
      endPan()
      pendingLeftRef.current = null
    }
  }

  const handleClick = (event: ReactMouseEvent<HTMLCanvasElement>) => {
    // Points are placed in pointerUp; swallow click after pan / duplicate fire.
    if (didPanRef.current) {
      didPanRef.current = false
      event.preventDefault()
      event.stopPropagation()
    }
  }

  const handleDoubleClick = (event: ReactMouseEvent<HTMLCanvasElement>) => {
    if (event.button !== 0) return
    if (mode !== 'labeling') return
    if (isPanning || spaceHeld) return
    event.preventDefault()
    onFinalizeLabelDraft()
  }

  const handleContextMenu = (event: ReactMouseEvent) => {
    event.preventDefault()
  }

  if (!imageUrl) {
    return (
      <div className="flex min-h-[380px] items-center justify-center rounded-2xl border border-dashed border-[#E5E7EB] bg-gradient-to-b from-slate-50 to-slate-100/80">
        <div className="px-6 text-center">
          <p className="font-[family-name:var(--font-display)] text-lg font-semibold text-slate-800">
            이미지를 업로드하세요
          </p>
          <p className="mt-2 max-w-sm text-sm leading-relaxed text-slate-500">
            업로드 후 기준선, 측정 경로, ROI, AI 라벨을 캔버스에서 지정할 수
            있습니다.
          </p>
        </div>
      </div>
    )
  }

  const modeLabel =
    mode === 'reference'
      ? '기준 구간 선택 중 (A → B)'
      : mode === 'weld'
        ? '용접 경로 측정 중'
        : mode === 'roi'
          ? 'ROI 영역 선택 중'
          : 'AI 라벨링 중'

  const zoomPercent = Math.round(view.scale * 100)
  const cursorClass = isPanning ? 'cursor-grabbing' : 'cursor-crosshair'

  const hintText =
    mode === 'roi'
      ? '휠: 확대/축소 · 좌클릭 드래그: ROI 선택 · 우클릭 드래그: 이동'
      : '휠: 확대/축소 · 드래그: 이동 · 짧게 클릭: 점 선택 · Fit: 화면 맞춤'

  const toolBtn =
    'rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-medium text-slate-200 transition hover:border-slate-500 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40'

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-800/40 bg-slate-950 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-3 py-2 sm:px-4">
        <p className="text-sm font-medium tracking-wide text-slate-200">
          {modeLabel}
        </p>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 tabular-nums text-xs font-medium text-indigo-300">
            Zoom {zoomPercent}%
          </span>
          <button
            type="button"
            className={toolBtn}
            title="확대"
            onClick={() => zoomByFactor(ZOOM_STEP)}
            disabled={view.scale >= MAX_VIEW_SCALE}
          >
            +
          </button>
          <button
            type="button"
            className={toolBtn}
            title="축소"
            onClick={() => zoomByFactor(1 / ZOOM_STEP)}
            disabled={view.scale <= MIN_VIEW_SCALE}
          >
            −
          </button>
          <button type="button" className={toolBtn} title="화면에 맞춤" onClick={applyFit}>
            Fit
          </button>
          <button
            type="button"
            className={toolBtn}
            title="원본 1:1"
            onClick={applyActualSize}
          >
            100%
          </button>
          <span className="ml-1 hidden text-xs text-slate-500 sm:inline">
            저장 {savedWelds.length} · 라벨 {datasetLabels.length}
          </span>
        </div>
      </div>
      <div
        ref={containerRef}
        onContextMenu={handleContextMenu}
        className="relative h-[min(58vh,600px)] min-h-[340px] overflow-hidden bg-[radial-gradient(circle_at_top,#1e293b_0%,#020617_70%)]"
        title={hintText}
      >
        <canvas
          ref={canvasRef}
          onClick={handleClick}
          onDoubleClick={handleDoubleClick}
          onContextMenu={handleContextMenu}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={handlePointerLeave}
          className={`absolute touch-none ${cursorClass}`}
        />
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 border-t border-slate-800 px-3 py-2 text-[11px] leading-relaxed text-slate-500 sm:px-4">
        <span>{hintText}</span>
        {mode === 'labeling' && <span>더블클릭: 라벨 polygon 완료</span>}
        <span>
          배율 {Math.round(MIN_VIEW_SCALE * 100)}%–{Math.round(MAX_VIEW_SCALE * 100)}%
        </span>
      </div>
    </div>
  )
}
