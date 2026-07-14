import type {
  BackendAnalyzeResponse,
  BackendHealthResponse,
  BackendRequestResult,
  BackendRoi,
  BackendWeldRoiResponse,
} from '../types/api'

/**
 * FastAPI base URL.
 * Override with Vite env: VITE_API_BASE_URL=https://api.example.com
 */
export const API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ||
  'http://localhost:8000'

const BACKEND_OFFLINE_MESSAGE =
  '백엔드 서버가 실행 중인지 확인해주세요'

async function parseJsonSafely(response: Response): Promise<unknown> {
  try {
    return await response.json()
  } catch {
    return null
  }
}

function extractErrorMessage(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== 'object') return fallback
  const detail = (payload as { detail?: unknown }).detail
  if (typeof detail === 'string' && detail.trim()) return detail
  if (Array.isArray(detail) && detail.length > 0) {
    const first = detail[0] as { msg?: string }
    if (typeof first?.msg === 'string') return first.msg
  }
  return fallback
}

/** GET /health — returns connection success without throwing. */
export async function checkBackendHealth(): Promise<
  BackendRequestResult<BackendHealthResponse>
> {
  try {
    const response = await fetch(`${API_BASE_URL}/health`, {
      method: 'GET',
      signal: AbortSignal.timeout(5000),
    })

    if (!response.ok) {
      return {
        ok: false,
        error: `${BACKEND_OFFLINE_MESSAGE} (HTTP ${response.status})`,
      }
    }

    const data = (await parseJsonSafely(response)) as BackendHealthResponse | null
    if (!data || data.status !== 'ok') {
      return {
        ok: false,
        error: BACKEND_OFFLINE_MESSAGE,
      }
    }

    return { ok: true, data }
  } catch {
    return {
      ok: false,
      error: BACKEND_OFFLINE_MESSAGE,
    }
  }
}

/** POST /analyze-image — OpenCV quality analysis (+ weld stub). */
export async function analyzeImageWithBackend(
  file: File,
): Promise<BackendRequestResult<BackendAnalyzeResponse>> {
  try {
    const formData = new FormData()
    formData.append('file', file, file.name)

    const response = await fetch(`${API_BASE_URL}/analyze-image`, {
      method: 'POST',
      body: formData,
      signal: AbortSignal.timeout(30000),
    })

    const payload = await parseJsonSafely(response)

    if (!response.ok) {
      if (response.status >= 500 || response.status === 0) {
        return {
          ok: false,
          error: extractErrorMessage(payload, BACKEND_OFFLINE_MESSAGE),
        }
      }
      return {
        ok: false,
        error: extractErrorMessage(
          payload,
          `이미지 분석 요청 실패 (HTTP ${response.status})`,
        ),
      }
    }

    const data = payload as BackendAnalyzeResponse | null
    if (!data || data.status !== 'ok' || !data.file || !data.quality_result) {
      return {
        ok: false,
        error: '백엔드 응답 형식이 올바르지 않습니다.',
      }
    }

    return { ok: true, data }
  } catch {
    return {
      ok: false,
      error: BACKEND_OFFLINE_MESSAGE,
    }
  }
}

/** POST /analyze-weld-roi — OpenCV semi-auto weld candidate in ROI. */
export async function analyzeWeldRoiWithBackend(input: {
  file: File
  roi: BackendRoi
  mmPerPx?: number | null
}): Promise<BackendRequestResult<BackendWeldRoiResponse>> {
  try {
    const formData = new FormData()
    formData.append('file', input.file, input.file.name)
    formData.append('roi_x', String(Math.round(input.roi.x)))
    formData.append('roi_y', String(Math.round(input.roi.y)))
    formData.append('roi_width', String(Math.round(input.roi.width)))
    formData.append('roi_height', String(Math.round(input.roi.height)))
    if (
      input.mmPerPx != null &&
      Number.isFinite(input.mmPerPx) &&
      input.mmPerPx > 0
    ) {
      formData.append('mm_per_px', String(input.mmPerPx))
    }

    const response = await fetch(`${API_BASE_URL}/analyze-weld-roi`, {
      method: 'POST',
      body: formData,
      signal: AbortSignal.timeout(45000),
    })

    const payload = await parseJsonSafely(response)

    if (!response.ok) {
      if (response.status >= 500 || response.status === 0) {
        return {
          ok: false,
          error: extractErrorMessage(payload, BACKEND_OFFLINE_MESSAGE),
        }
      }
      return {
        ok: false,
        error: extractErrorMessage(
          payload,
          `ROI 용접 분석 요청 실패 (HTTP ${response.status})`,
        ),
      }
    }

    const data = payload as BackendWeldRoiResponse | null
    if (!data || data.status !== 'ok' || !data.roi) {
      return {
        ok: false,
        error: '백엔드 ROI 분석 응답 형식이 올바르지 않습니다.',
      }
    }

    return { ok: true, data }
  } catch {
    return {
      ok: false,
      error: BACKEND_OFFLINE_MESSAGE,
    }
  }
}
