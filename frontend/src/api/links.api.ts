/**
 * links.api.ts
 * Responsibility : Typed async functions for all link-service endpoints
 * Pattern used   : Thin API layer — no try/catch, errors propagate to React Query
 * Dependencies   : api/client, types
 */

import apiClient from './client'
import type {
  CreateLinkDto,
  EmptyBinResponse,
  Link,
  LinkListParams,
  LinkListResponse,
  UpdateLinkDto,
} from '../types'

// ─── GET /api/v1/links ────────────────────────────────────────────────────────

export const listLinks = async (params: LinkListParams = {}): Promise<LinkListResponse> => {
  const { data } = await apiClient.get<LinkListResponse>('/api/v1/links', { params })
  return data
}

// ─── POST /api/v1/links ───────────────────────────────────────────────────────

export const createLink = async (dto: CreateLinkDto): Promise<Link> => {
  const { data } = await apiClient.post<Link>('/api/v1/links', dto)
  return data
}

// ─── GET /api/v1/links/:code ──────────────────────────────────────────────────

export const getLinkByCode = async (code: string): Promise<Link> => {
  const { data } = await apiClient.get<Link>(`/api/v1/links/${code}`)
  return data
}

// ─── PATCH /api/v1/links/:code ────────────────────────────────────────────────

export const updateLink = async (code: string, dto: UpdateLinkDto): Promise<Link> => {
  const { data } = await apiClient.patch<Link>(`/api/v1/links/${code}`, dto)
  return data
}

// ─── DELETE /api/v1/links/:code (soft delete → bin) ──────────────────────────

export const deleteLink = async (code: string): Promise<void> => {
  await apiClient.delete(`/api/v1/links/${code}`)
}

// ─── POST /api/v1/links/:code/restore ────────────────────────────────────────

export const restoreLink = async (code: string): Promise<Link> => {
  const { data } = await apiClient.post<Link>(`/api/v1/links/${code}/restore`)
  return data
}

// ─── DELETE /api/v1/links/:code/permanent ────────────────────────────────────

export const permanentDeleteLink = async (code: string): Promise<void> => {
  await apiClient.delete(`/api/v1/links/${code}/permanent`)
}

// ─── DELETE /api/v1/links/bin ─────────────────────────────────────────────────
// Loops in batches of `limit` until remaining_count reaches zero.
// Returns aggregate totals once the bin is fully emptied.

export const emptyBinAll = async (limit = 100): Promise<EmptyBinResponse> => {
  let totalPurged = 0
  let remaining = 1

  while (remaining > 0) {
    const { data } = await apiClient.delete<EmptyBinResponse>('/api/v1/links/bin', {
      params: { limit },
    })
    totalPurged += data.purged_count
    remaining = data.remaining_count
  }

  return { purged_count: totalPurged, remaining_count: 0 }
}
