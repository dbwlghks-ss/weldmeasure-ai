import { useEffect, useRef, useState, type MouseEvent } from 'react'
import type {
  ImageNaturalSize,
  MeasurementMode,
  Point2D,
  ReferenceSegment,
  WeldPath,
} from '../types/measurement'
import {
  canvasEventToImagePoint,
  computeContainLayout,
} from '../utils/geometry'

const REFERENCE_COLOR = '#2563eb'
const WELD_COLOR = '#f59e0b'
const WELD_STROKE = '#ea580c'

interface MeasurementCanvasProps {
  imageUrl: string | null
  imageNaturalSize: ImageNaturalSize | null
  mode: MeasurementMode
  referenceSegment: ReferenceSegment
  weldPath: WeldPath
  weldLengthMm: number | null
  weldLengthPx: number | null
  onImageLoad: (size: ImageNaturalSize) => void
  onPoint: (point: Point2D) => void
}

export function MeasurementCanvas({
  imageUrl,
  imageNaturalSize,
  mode,
  referenceSegment,
  weldPath,
  weldLengthMm,
  weldLengthPx,
  onImageLoad,
  onPoint,
}: MeasurementCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const imageRef = useRef<HTMLImageElement | null>(null)
  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 })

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
    const canvas = canvasRef.current
    const image = imageRef.current
    if (!canvas || !image || !imageNaturalSize) return
    if (containerSize.width <= 0 || containerSize.height <= 0) return

    const layout = computeContainLayout(
      imageNaturalSize,
      containerSize.width,
      containerSize.height,
    )

    // Internal buffer = natural image pixels; CSS size = contain-fit display.
    canvas.width = imageNaturalSize.width
    canvas.height = imageNaturalSize.height
    canvas.style.width = `${layout.displayWidth}px`
    canvas.style.height = `${layout.displayHeight}px`

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)

    // Stroke widths stay roughly constant on screen across zoom levels.
    const lineWidth = Math.max(2, 2 / layout.scale)
    const pointRadius = Math.max(3.5, 5 / layout.scale)
    const fontSize = Math.max(11, 13 / layout.scale)

    const drawPoint = (point: Point2D, color: string, label: string) => {
      ctx.beginPath()
      ctx.arc(point.x, point.y, pointRadius, 0, Math.PI * 2)
      ctx.fillStyle = color
      ctx.fill()
      ctx.lineWidth = Math.max(1, pointRadius * 0.35)
      ctx.strokeStyle = '#ffffff'
      ctx.stroke()

      ctx.font = `600 ${fontSize}px IBM Plex Sans, sans-serif`
      ctx.lineWidth = Math.max(2, fontSize * 0.2)
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)'
      ctx.fillStyle = '#ffffff'
      const labelX = point.x + pointRadius + 4 / layout.scale
      const labelY = point.y - pointRadius - 2 / layout.scale
      ctx.strokeText(label, labelX, labelY)
      ctx.fillText(label, labelX, labelY)
    }

    const drawLine = (a: Point2D, b: Point2D, color: string, dashed = false) => {
      ctx.beginPath()
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(b.x, b.y)
      ctx.strokeStyle = color
      ctx.lineWidth = lineWidth
      ctx.setLineDash(dashed ? [8 / layout.scale, 6 / layout.scale] : [])
      ctx.stroke()
      ctx.setLineDash([])
    }

    if (referenceSegment.start && referenceSegment.end) {
      drawLine(referenceSegment.start, referenceSegment.end, REFERENCE_COLOR)
    } else if (referenceSegment.start) {
      // Preview marker only until B is placed
    }

    if (referenceSegment.start) {
      drawPoint(referenceSegment.start, REFERENCE_COLOR, 'A')
    }
    if (referenceSegment.end) {
      drawPoint(referenceSegment.end, REFERENCE_COLOR, 'B')
    }

    if (weldPath.points.length > 0) {
      for (let i = 1; i < weldPath.points.length; i += 1) {
        drawLine(weldPath.points[i - 1], weldPath.points[i], WELD_STROKE)
      }
      weldPath.points.forEach((point, index) => {
        drawPoint(point, WELD_COLOR, `W${index + 1}`)
      })
    }

    // Length badge near the weld path midpoint
    if (weldPath.points.length >= 2 && (weldLengthMm !== null || weldLengthPx !== null)) {
      const midIndex = Math.floor((weldPath.points.length - 1) / 2)
      const a = weldPath.points[midIndex]
      const b = weldPath.points[Math.min(midIndex + 1, weldPath.points.length - 1)]
      const anchor = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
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

      ctx.fillStyle = 'rgba(15, 23, 42, 0.82)'
      ctx.fillRect(anchor.x - boxW / 2, anchor.y - boxH - 6 / layout.scale, boxW, boxH)
      ctx.fillStyle = '#fde68a'
      ctx.fillText(
        label,
        anchor.x - textWidth / 2,
        anchor.y - boxH / 2 - 6 / layout.scale + Math.max(12, 14 / layout.scale) * 0.35,
      )
    }
  }, [
    containerSize,
    imageNaturalSize,
    referenceSegment,
    weldPath,
    weldLengthMm,
    weldLengthPx,
  ])

  const handleClick = (event: MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    if (!canvas || !imageNaturalSize || !imageUrl) return

    const point = canvasEventToImagePoint(event, canvas)
    if (!point) return
    onPoint(point)
  }

  if (!imageUrl) {
    return (
      <div className="flex min-h-[420px] items-center justify-center rounded-lg border border-dashed border-slate-300 bg-[linear-gradient(180deg,#f8fafc_0%,#eef2f7_100%)]">
        <div className="px-6 text-center">
          <p className="font-[family-name:var(--font-display)] text-lg font-semibold text-slate-800">
            측정 캔버스
          </p>
          <p className="mt-2 max-w-sm text-sm leading-relaxed text-slate-500">
            이미지를 업로드하면 비율을 유지한 채 표시됩니다. 기준 구간(A–B)과
            용접 경로(W1…)를 클릭으로 지정하세요.
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-950/95 shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2">
        <p className="text-xs font-medium tracking-wide text-slate-300">
          {mode === 'reference' ? '기준 구간 선택 중 (A → B)' : '용접 경로 측정 중'}
        </p>
        <p className="text-[11px] text-slate-500">
          contain 표시 · 클릭 좌표 = 이미지 픽셀
        </p>
      </div>
      <div
        ref={containerRef}
        className="relative flex h-[min(62vh,640px)] min-h-[360px] items-center justify-center bg-[radial-gradient(circle_at_top,#1e293b_0%,#020617_70%)] p-3"
      >
        <canvas
          ref={canvasRef}
          onClick={handleClick}
          className="cursor-crosshair"
        />
      </div>
    </div>
  )
}
