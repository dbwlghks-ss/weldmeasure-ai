import type {
  DatasetLabel,
  DatasetLabelExportItem,
  PolygonPoint,
  YoloSegmentationLabel,
} from '../types/dataset'
import { YOLO_WELD_CLASS_ID } from '../types/dataset'

export function normalizePoint(
  point: PolygonPoint,
  imageWidth: number,
  imageHeight: number,
): PolygonPoint {
  if (imageWidth <= 0 || imageHeight <= 0) {
    return { x: 0, y: 0 }
  }
  return {
    x: clamp01(point.x / imageWidth),
    y: clamp01(point.y / imageHeight),
  }
}

function clamp01(value: number): number {
  if (Number.isNaN(value)) return 0
  return Math.min(1, Math.max(0, value))
}

export function convertPolygonToYoloSegmentation(
  label: DatasetLabel,
  classId: number = YOLO_WELD_CLASS_ID,
): YoloSegmentationLabel {
  const normalizedPoints: number[] = []
  for (const point of label.points) {
    const n = normalizePoint(point, label.imageWidth, label.imageHeight)
    normalizedPoints.push(n.x, n.y)
  }
  return { classId, normalizedPoints }
}

export function yoloSegmentationToLine(
  yolo: YoloSegmentationLabel,
): string {
  const coords = yolo.normalizedPoints
    .map((v) => (Number.isInteger(v) ? String(v) : v.toFixed(6)))
    .join(' ')
  return `${yolo.classId} ${coords}`.trim()
}

export function buildYoloLabelsText(labels: DatasetLabel[]): string {
  return labels
    .map((label) =>
      yoloSegmentationToLine(convertPolygonToYoloSegmentation(label)),
    )
    .join('\n')
}

function buildExportItems(labels: DatasetLabel[]): DatasetLabelExportItem[] {
  return labels.map((label, index) => ({
    id: label.id,
    label: label.label,
    classId: YOLO_WELD_CLASS_ID,
    displayIndex: index + 1,
    points: label.points.map((p) => ({ ...p })),
    normalizedPoints: label.points.map((p) =>
      normalizePoint(p, label.imageWidth, label.imageHeight),
    ),
    createdAt: label.createdAt,
    sourceImageName: label.sourceImageName,
    imageWidth: label.imageWidth,
    imageHeight: label.imageHeight,
  }))
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

export function downloadYoloLabels(
  labels: DatasetLabel[],
  filename = 'yolo-labels.txt',
): void {
  const text = buildYoloLabelsText(labels)
  const blob = new Blob([text.endsWith('\n') || text === '' ? text : `${text}\n`], {
    type: 'text/plain;charset=utf-8',
  })
  triggerDownload(blob, filename)
}

export function downloadLabelJson(
  labels: DatasetLabel[],
  filename = 'weld-labels.json',
): void {
  const payload = {
    format: 'weldmeasure-dataset-v1',
    classMap: { weld: YOLO_WELD_CLASS_ID },
    count: labels.length,
    labels: buildExportItems(labels),
  }
  const blob = new Blob([`${JSON.stringify(payload, null, 2)}\n`], {
    type: 'application/json;charset=utf-8',
  })
  triggerDownload(blob, filename)
}

export function createDatasetLabel(input: {
  points: PolygonPoint[]
  sourceImageName: string | null
  imageWidth: number
  imageHeight: number
  labelName?: string
}): DatasetLabel {
  return {
    id: crypto.randomUUID(),
    label: input.labelName ?? 'weld',
    points: input.points.map((p) => ({ x: p.x, y: p.y })),
    createdAt: new Date().toISOString(),
    sourceImageName: input.sourceImageName,
    imageWidth: input.imageWidth,
    imageHeight: input.imageHeight,
  }
}

export function pointsAreClose(
  a: PolygonPoint,
  b: PolygonPoint,
  thresholdPx = 4,
): boolean {
  const dx = a.x - b.x
  const dy = a.y - b.y
  return Math.hypot(dx, dy) <= thresholdPx
}
