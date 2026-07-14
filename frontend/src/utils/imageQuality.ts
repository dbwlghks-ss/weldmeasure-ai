import type { ImageQualityReport } from '../types/measurement'

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

const ANALYSIS_MAX_SIDE = 256

function luminance(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b
}

function scoreFromIdealRange(
  value: number,
  idealMin: number,
  idealMax: number,
  hardMin: number,
  hardMax: number,
): number {
  if (value >= idealMin && value <= idealMax) return 100
  if (value < idealMin) {
    if (value <= hardMin) return 0
    return ((value - hardMin) / (idealMin - hardMin)) * 100
  }
  if (value >= hardMax) return 0
  return ((hardMax - value) / (hardMax - idealMax)) * 100
}

/**
 * MVP image quality heuristic using browser canvas pixel sampling.
 * No OpenCV / backend dependency.
 */
export async function analyzeImageQuality(
  imageUrl: string,
): Promise<ImageQualityReport> {
  const image = await loadImage(imageUrl)
  const imageWidth = image.naturalWidth
  const imageHeight = image.naturalHeight

  const scale = Math.min(1, ANALYSIS_MAX_SIDE / Math.max(imageWidth, imageHeight))
  const sampleW = Math.max(1, Math.round(imageWidth * scale))
  const sampleH = Math.max(1, Math.round(imageHeight * scale))

  const canvas = document.createElement('canvas')
  canvas.width = sampleW
  canvas.height = sampleH
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) {
    return fallbackQuality(imageWidth, imageHeight)
  }

  ctx.drawImage(image, 0, 0, sampleW, sampleH)
  const { data } = ctx.getImageData(0, 0, sampleW, sampleH)

  let sum = 0
  let sumSq = 0
  let laplacianEnergy = 0
  let sampleCount = 0

  const gray = new Float32Array(sampleW * sampleH)
  for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
    const y = luminance(data[i], data[i + 1], data[i + 2])
    gray[p] = y
    sum += y
    sumSq += y * y
    sampleCount += 1
  }

  const mean = sum / sampleCount
  const variance = Math.max(0, sumSq / sampleCount - mean * mean)
  const stdDev = Math.sqrt(variance)

  // Approximate Laplacian variance for sharpness (center - neighbors).
  for (let y = 1; y < sampleH - 1; y += 1) {
    for (let x = 1; x < sampleW - 1; x += 1) {
      const idx = y * sampleW + x
      const lap =
        -4 * gray[idx] +
        gray[idx - 1] +
        gray[idx + 1] +
        gray[idx - sampleW] +
        gray[idx + sampleW]
      laplacianEnergy += lap * lap
    }
  }
  const lapPixels = Math.max(1, (sampleW - 2) * (sampleH - 2))
  const lapVariance = laplacianEnergy / lapPixels

  const brightnessScore = clamp(
    Math.round(scoreFromIdealRange(mean, 70, 190, 15, 245)),
    0,
    100,
  )
  const contrastScore = clamp(
    Math.round(scoreFromIdealRange(stdDev, 28, 90, 5, 130)),
    0,
    100,
  )
  // Typical downscaled photo laplacian variance spans roughly ~50–2000+.
  const sharpnessRaw = Math.min(100, (lapVariance / 18) * 100)
  const sharpnessScore = clamp(Math.round(sharpnessRaw), 0, 100)

  let resolutionScore = 90
  const minSide = Math.min(imageWidth, imageHeight)
  const maxSide = Math.max(imageWidth, imageHeight)
  if (minSide < 480 || maxSide < 640) resolutionScore = 35
  else if (minSide < 720) resolutionScore = 60
  else if (minSide < 1080) resolutionScore = 78
  else resolutionScore = 95

  const overallImageQualityScore = clamp(
    Math.round(
      resolutionScore * 0.28 +
        brightnessScore * 0.24 +
        contrastScore * 0.24 +
        sharpnessScore * 0.24,
    ),
    0,
    100,
  )

  const warnings: string[] = []
  if (minSide < 480 || maxSide < 640) {
    warnings.push(
      '이미지 해상도가 낮아 측정 오차가 커질 수 있습니다.',
    )
  }
  if (brightnessScore < 45) {
    warnings.push('이미지가 너무 어두워 용접부 식별이 어려울 수 있습니다.')
  } else if (brightnessScore < 60 && mean > 190) {
    warnings.push('이미지가 과하게 밝아 대비가 줄어들 수 있습니다.')
  }
  if (contrastScore < 45) {
    warnings.push('이미지 대비가 낮아 용접부 식별이 어려울 수 있습니다.')
  }
  if (sharpnessScore < 40) {
    warnings.push('이미지 선명도가 낮아 경계 측정의 오차가 커질 수 있습니다.')
  }

  return {
    imageWidth,
    imageHeight,
    brightnessScore,
    contrastScore,
    sharpnessScore,
    overallImageQualityScore,
    warnings,
  }
}

function fallbackQuality(width: number, height: number): ImageQualityReport {
  return {
    imageWidth: width,
    imageHeight: height,
    brightnessScore: 50,
    contrastScore: 50,
    sharpnessScore: 50,
    overallImageQualityScore: 50,
    warnings: ['이미지 픽셀 분석을 수행할 수 없어 기본 품질 점수를 사용합니다.'],
  }
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.decoding = 'async'
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('Failed to load image for quality analysis'))
    image.src = url
  })
}
