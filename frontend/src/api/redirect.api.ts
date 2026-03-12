/**
 * redirect.api.ts
 * Responsibility : Typed async functions for redirect-service public endpoints
 * Pattern used   : Thin API layer — no try/catch, errors propagate to React Query
 * Dependencies   : api/client, types
 *
 * Note: GET /{code} is a server-side 302 redirect — no frontend function needed.
 *       The SPA is only invoked for password-protected links via /app/unlock/:code.
 */

import apiClient from './client'
import type { LinkPreview, UnlockRequest, UnlockResponse } from '../types'

// ─── GET /preview/{code} ──────────────────────────────────────────────────────

export const getPreview = async (code: string): Promise<LinkPreview> => {
  const { data } = await apiClient.get<LinkPreview>(`/preview/${code}`)
  return data
}

// ─── POST /unlock/{code} ─────────────────────────────────────────────────────

export const unlockLink = async (code: string, dto: UnlockRequest): Promise<UnlockResponse> => {
  const { data } = await apiClient.post<UnlockResponse>(`/unlock/${code}`, dto)
  return data
}
