/** Vertex of a labeling polygon in image pixel coordinates */
export interface PolygonPoint {
  x: number
  y: number
}

/** Saved polygon annotation for AI dataset preparation */
export interface DatasetLabel {
  id: string
  /** Class name; default "weld" */
  label: string
  points: PolygonPoint[]
  createdAt: string
  sourceImageName: string | null
  imageWidth: number
  imageHeight: number
}

/** One YOLO segmentation line (normalized polygon vertices) */
export interface YoloSegmentationLabel {
  classId: number
  /** Alternating x,y normalized to [0, 1] */
  normalizedPoints: number[]
}

/** Export payload with both pixel and normalized coordinates */
export interface DatasetLabelExportItem {
  id: string
  label: string
  classId: number
  displayIndex: number
  points: PolygonPoint[]
  normalizedPoints: PolygonPoint[]
  createdAt: string
  sourceImageName: string | null
  imageWidth: number
  imageHeight: number
}

export const DATASET_DEFAULT_LABEL = 'weld'
export const YOLO_WELD_CLASS_ID = 0
