/**
 * analytics.api.ts
 * Responsibility : Typed async functions for all analytics-service REST endpoints
 * Pattern used   : Thin API layer — no try/catch, errors propagate to React Query
 * Dependencies   : api/client, types
 */

import apiClient from './client'
import type {
  AnalyticsDateParams,
  AnalyticsDevices,
  AnalyticsLocations,
  AnalyticsReferrers,
  AnalyticsSummary,
  AnalyticsTimeseries,
  AnalyticsTimeseriesParams,
  AnalyticsUtm,
  BatchClickCounts,
} from '../types'

const BASE = '/api/v1/analytics'

// ─── GET /api/v1/analytics/links/{code}/summary ───────────────────────────────

export const getAnalyticsSummary = async (
  code: string,
  params: AnalyticsDateParams = {},
): Promise<AnalyticsSummary> => {
  const { data } = await apiClient.get<AnalyticsSummary>(`${BASE}/links/${code}/summary`, {
    params,
  })
  return data
}

// ─── GET /api/v1/analytics/links/{code}/timeseries ───────────────────────────

export const getAnalyticsTimeseries = async (
  code: string,
  params: AnalyticsTimeseriesParams = {},
): Promise<AnalyticsTimeseries> => {
  const { data } = await apiClient.get<AnalyticsTimeseries>(
    `${BASE}/links/${code}/timeseries`,
    { params },
  )
  return data
}

// ─── GET /api/v1/analytics/links/{code}/referrers ────────────────────────────

export const getAnalyticsReferrers = async (
  code: string,
  params: AnalyticsDateParams = {},
): Promise<AnalyticsReferrers> => {
  const { data } = await apiClient.get<AnalyticsReferrers>(
    `${BASE}/links/${code}/referrers`,
    { params },
  )
  return data
}

// ─── GET /api/v1/analytics/links/{code}/locations ────────────────────────────

export const getAnalyticsLocations = async (
  code: string,
  params: AnalyticsDateParams = {},
): Promise<AnalyticsLocations> => {
  const { data } = await apiClient.get<AnalyticsLocations>(
    `${BASE}/links/${code}/locations`,
    { params },
  )
  return data
}

// ─── GET /api/v1/analytics/links/{code}/devices ──────────────────────────────

export const getAnalyticsDevices = async (
  code: string,
  params: AnalyticsDateParams = {},
): Promise<AnalyticsDevices> => {
  const { data } = await apiClient.get<AnalyticsDevices>(
    `${BASE}/links/${code}/devices`,
    { params },
  )
  return data
}

// ─── GET /api/v1/analytics/links/{code}/utm ──────────────────────────────────

export const getAnalyticsUtm = async (
  code: string,
  params: AnalyticsDateParams = {},
): Promise<AnalyticsUtm> => {
  const { data } = await apiClient.get<AnalyticsUtm>(`${BASE}/links/${code}/utm`, { params })
  return data
}

// ─── GET /api/v1/analytics/batch/clicks ──────────────────────────────────────
// codes: array of up to 100 link codes — sent as a comma-separated query param

export const getBatchClickCounts = async (codes: string[]): Promise<BatchClickCounts> => {
  const { data } = await apiClient.get<BatchClickCounts>(`${BASE}/batch/clicks`, {
    params: { codes: codes.join(',') },
  })
  return data
}
