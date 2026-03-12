/**
 * useAnalytics.ts
 * Responsibility : React Query wrappers for all analytics-service endpoints
 * Pattern used   : Query hooks — one per endpoint
 * Dependencies   : @tanstack/react-query, api/analytics.api
 */

import { useQuery } from '@tanstack/react-query'
import {
  getAnalyticsDevices,
  getAnalyticsLocations,
  getAnalyticsReferrers,
  getAnalyticsSummary,
  getAnalyticsTimeseries,
  getAnalyticsUtm,
  getBatchClickCounts,
} from '../api/analytics.api'
import type { AnalyticsDateParams, AnalyticsTimeseriesParams } from '../types'

export const useAnalyticsSummary = (code: string, params: AnalyticsDateParams = {}) =>
  useQuery({
    queryKey: ['analytics', 'summary', code, params],
    queryFn: () => getAnalyticsSummary(code, params),
    enabled: !!code,
  })

export const useAnalyticsTimeseries = (code: string, params: AnalyticsTimeseriesParams = {}) =>
  useQuery({
    queryKey: ['analytics', 'timeseries', code, params],
    queryFn: () => getAnalyticsTimeseries(code, params),
    enabled: !!code,
  })

export const useAnalyticsReferrers = (code: string, params: AnalyticsDateParams = {}) =>
  useQuery({
    queryKey: ['analytics', 'referrers', code, params],
    queryFn: () => getAnalyticsReferrers(code, params),
    enabled: !!code,
  })

export const useAnalyticsLocations = (code: string, params: AnalyticsDateParams = {}) =>
  useQuery({
    queryKey: ['analytics', 'locations', code, params],
    queryFn: () => getAnalyticsLocations(code, params),
    enabled: !!code,
  })

export const useAnalyticsDevices = (code: string, params: AnalyticsDateParams = {}) =>
  useQuery({
    queryKey: ['analytics', 'devices', code, params],
    queryFn: () => getAnalyticsDevices(code, params),
    enabled: !!code,
  })

export const useAnalyticsUtm = (code: string, params: AnalyticsDateParams = {}) =>
  useQuery({
    queryKey: ['analytics', 'utm', code, params],
    queryFn: () => getAnalyticsUtm(code, params),
    enabled: !!code,
  })

/**
 * Batch click counts for the link list page.
 * Fetches total click counts for an array of codes in a single request.
 * Only fires when at least one code is provided.
 */
export const useBatchClickCounts = (codes: string[]) =>
  useQuery({
    queryKey: ['analytics', 'batch-clicks', codes],
    queryFn: () => getBatchClickCounts(codes),
    enabled: codes.length > 0,
  })
