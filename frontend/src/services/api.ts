import type {
  BackendAnalyzeResponse,
  BackendHealthResponse,
  BackendRequestResult,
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

/** POST /analyze-image — multipart upload stub analysis. */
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

    if (!response.ok) {
      return {
        ok: false,
        error: `${BACKEND_OFFLINE_MESSAGE} (HTTP ${response.status})`,
      }
    }

    const data = (await parseJsonSafely(response)) as BackendAnalyzeResponse | null
    if (!data || data.status !== 'ok' || !data.file) {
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
