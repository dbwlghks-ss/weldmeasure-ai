import JSZip from 'jszip'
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

export function yoloSegmentationToLine(yolo: YoloSegmentationLabel): string {
  const coords = yolo.normalizedPoints
    .map((v) => (Number.isInteger(v) ? String(v) : v.toFixed(6)))
    .join(' ')
  return `${yolo.classId} ${coords}`.trim()
}

/** Strip extension and sanitize for filesystem-safe sample names. */
export function deriveSampleNameFromFilename(filename: string | null): string {
  if (!filename || !filename.trim()) return 'weld_sample'
  const base = filename.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '')
  const cleaned = base
    .trim()
    .replace(/[^\w.-]+/g, '_')
    .replace(/^_+|_+$/g, '')
  return cleaned || 'weld_sample'
}

export function sanitizeSampleName(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[^\w.-]+/g, '_')
    .replace(/^_+|_+$/g, '')
  return cleaned || 'weld_sample'
}

export function generateYoloTxt(labels: DatasetLabel[]): string {
  const body = labels
    .map((label) =>
      yoloSegmentationToLine(convertPolygonToYoloSegmentation(label)),
    )
    .join('\n')
  if (body === '') return ''
  return body.endsWith('\n') ? body : `${body}\n`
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

export function generateDatasetJson(input: {
  labels: DatasetLabel[]
  sampleName: string
  sourceImageName?: string | null
  imageExtension?: string
}): Record<string, unknown> {
  const sampleName = sanitizeSampleName(input.sampleName)
  return {
    format: 'weldmeasure-dataset-v1',
    sampleName,
    classMap: { weld: YOLO_WELD_CLASS_ID },
    datasetHint: {
      path: './datasets/weld-seg',
      imagesTrain: 'images/train',
      imagesVal: 'images/val',
      labelsTrain: 'labels/train',
      labelsVal: 'labels/val',
    },
    sourceImageName: input.sourceImageName ?? null,
    imageFile: `${sampleName}${input.imageExtension ?? '.jpg'}`,
    labelFile: `${sampleName}.txt`,
    count: input.labels.length,
    labels: buildExportItems(input.labels),
  }
}

export function generateDataYaml(): string {
  return [
    'path: ./datasets/weld-seg',
    'train: images/train',
    'val: images/val',
    '',
    'names:',
    '  0: weld',
    '',
  ].join('\n')
}

export function downloadTextFile(content: string, filename: string): void {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' })
  triggerDownload(blob, filename)
}

export function downloadJsonFile(
  data: unknown,
  filename: string,
): void {
  const text =
    typeof data === 'string' ? data : `${JSON.stringify(data, null, 2)}\n`
  const blob = new Blob([text], { type: 'application/json;charset=utf-8' })
  triggerDownload(blob, filename)
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

/** Legacy: all labels in one file (kept for compatibility). */
export function downloadYoloLabels(
  labels: DatasetLabel[],
  filename = 'yolo-labels.txt',
): void {
  downloadTextFile(generateYoloTxt(labels), filename)
}

/** Legacy JSON name optional; prefer sample-based names from the panel. */
export function downloadLabelJson(
  labels: DatasetLabel[],
  filename = 'weld-labels.json',
  sampleName = 'weld_sample',
): void {
  downloadJsonFile(
    generateDatasetJson({ labels, sampleName }),
    filename,
  )
}

export function downloadDataYaml(filename = 'data.yaml'): void {
  downloadTextFile(generateDataYaml(), filename)
}

function extensionFromFile(file: File | null, fallback = '.jpg'): string {
  if (!file?.name) return fallback
  const match = file.name.match(/(\.[^.]+)$/)
  return match ? match[1].toLowerCase() : fallback
}

export async function downloadYoloSampleZip(input: {
  sampleName: string
  labels: DatasetLabel[]
  imageFile: File | null
}): Promise<void> {
  const sampleName = sanitizeSampleName(input.sampleName)
  const ext = extensionFromFile(input.imageFile)
  const imageName = `${sampleName}${ext}`
  const labelName = `${sampleName}.txt`
  const metaName = `${sampleName}.json`

  const zip = new JSZip()
  const root = zip.folder(sampleName)
  if (!root) throw new Error('ZIP root folder could not be created')

  const images = root.folder('images')
  const labelsFolder = root.folder('labels')
  const metadata = root.folder('metadata')
  if (!images || !labelsFolder || !metadata) {
    throw new Error('ZIP subfolders could not be created')
  }

  if (input.imageFile) {
    images.file(imageName, input.imageFile)
  } else {
    images.file(
      `${sampleName}.MISSING_IMAGE.txt`,
      '원본 이미지 파일이 없어 ZIP에 포함되지 않았습니다.\n',
    )
  }

  labelsFolder.file(labelName, generateYoloTxt(input.labels))
  metadata.file(
    metaName,
    `${JSON.stringify(
      generateDatasetJson({
        labels: input.labels,
        sampleName,
        sourceImageName: input.imageFile?.name ?? null,
        imageExtension: ext,
      }),
      null,
      2,
    )}\n`,
  )

  const blob = await zip.generateAsync({ type: 'blob' })
  triggerDownload(blob, `${sampleName}.zip`)
}

/**
 * Flat 3-file style package (image + txt + json) as a ZIP without nested dirs.
 * Useful when copying into train/val folders manually.
 */
export async function downloadYoloFlatSampleZip(input: {
  sampleName: string
  labels: DatasetLabel[]
  imageFile: File | null
}): Promise<void> {
  const sampleName = sanitizeSampleName(input.sampleName)
  const ext = extensionFromFile(input.imageFile)
  const zip = new JSZip()

  if (input.imageFile) {
    zip.file(`${sampleName}${ext}`, input.imageFile)
  }
  zip.file(`${sampleName}.txt`, generateYoloTxt(input.labels))
  zip.file(
    `${sampleName}.json`,
    `${JSON.stringify(
      generateDatasetJson({
        labels: input.labels,
        sampleName,
        sourceImageName: input.imageFile?.name ?? null,
        imageExtension: ext,
      }),
      null,
      2,
    )}\n`,
  )

  const blob = await zip.generateAsync({ type: 'blob' })
  triggerDownload(blob, `${sampleName}-package.zip`)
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

/** @deprecated use generateYoloTxt */
export const buildYoloLabelsText = generateYoloTxt
