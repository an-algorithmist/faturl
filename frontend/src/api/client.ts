/**
 * client.ts
 * Responsibility : Single Axios instance — token injection, 401 handling, error normalization
 * Pattern used   : Interceptor chain
 * Dependencies   : axios, keycloak singleton, config/env
 */

import axios, { type AxiosError } from 'axios'
import { config } from '../config/env'
import { keycloak } from '../store/auth.store'
import type { ApiError } from '../types'

const apiClient = axios.create({
  baseURL: config.API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
})

// ─── Request: attach a fresh Bearer token ─────────────────────────────────────

apiClient.interceptors.request.use(async (req) => {
  if (keycloak.authenticated) {
    // Refresh token proactively if it expires within 30s
    try {
      await keycloak.updateToken(30)
    } catch {
      // Token refresh failed — the response interceptor will handle the 401
    }
    req.headers.Authorization = `Bearer ${keycloak.token ?? ''}`
  }
  return req
})

// ─── Response: normalize errors to ApiError ───────────────────────────────────

apiClient.interceptors.response.use(
  (res) => res,
  (err: AxiosError<Record<string, unknown>>) => {
    const status = err.response?.status
    const data = err.response?.data
    const details =
      data?.details != null && typeof data.details === 'object' && !Array.isArray(data.details)
        ? (data.details as Record<string, unknown>)
        : undefined

    if (status === 401) {
      keycloak.clearToken()
      window.location.href = '/login'
    }

    const normalized: ApiError = {
      message:
        typeof data?.message === 'string'
          ? data.message
          : typeof data?.error === 'string'
            ? data.error
            : err.message ?? 'An unexpected error occurred.',
      statusCode: status ?? 0,
      errors:
        data?.errors != null &&
        typeof data.errors === 'object' &&
        !Array.isArray(data.errors)
          ? (data.errors as Record<string, string[]>)
          : undefined,
      existing_code: typeof details?.existing_code === 'string' ? details.existing_code : undefined,
      current_click_count:
        typeof details?.current_click_count === 'number' ? details.current_click_count : undefined,
    }

    return Promise.reject(normalized)
  },
)

export default apiClient
