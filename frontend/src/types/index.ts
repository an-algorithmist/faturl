/**
 * index.ts
 * Responsibility : Single source of truth for all TypeScript interfaces and enums
 * Pattern used   : Separate input DTOs from response types
 * Dependencies   : None
 */

// ─── Shared Generics ──────────────────────────────────────────────────────────

export interface PaginatedResponse<T> {
  data: T[]
  pagination: {
    page: number
    size: number
    total_items: number
    total_pages: number
  }
}

export interface ApiError {
  message: string
  statusCode: number
  errors?: Record<string, string[]>
  existing_code?: string
  current_click_count?: number
}

// ─── Auth ─────────────────────────────────────────────────────────────────────

export interface AuthUser {
  id: string
  email: string
  name?: string
}

// ─── Link Enums ───────────────────────────────────────────────────────────────

export enum LinkStatus {
  Active = 'active',
  Disabled = 'disabled',
  Expired = 'expired',
  Deleted = 'deleted',
  All = 'all',
}

export enum SortField {
  CreatedAt = 'created_at',
  UpdatedAt = 'updated_at',
}

export enum SortOrder {
  Asc = 'asc',
  Desc = 'desc',
}

// ─── Link Response Type ───────────────────────────────────────────────────────

export interface Link {
  id: string
  code: string
  short_url: string
  long_url: string
  is_active: boolean
  expires_at: string | null
  max_clicks: number | null
  is_password_protected: boolean
  tags: string[]
  created_at: string
  updated_at: string
  deleted_at: string | null
  /** Only present when status=deleted in list response */
  auto_purge_at?: string
}

// ─── Link Request DTOs ────────────────────────────────────────────────────────

export interface CreateLinkDto {
  long_url: string
  expires_at?: string | null
  max_clicks?: number | null
  password?: string | null
  tags?: string[]
  is_active?: boolean
}

export interface UpdateLinkDto {
  long_url?: string
  expires_at?: string | null
  max_clicks?: number | null
  password?: string | null
  is_active?: boolean
  tags?: string[]
}

// ─── Link List Query Params ───────────────────────────────────────────────────

export interface LinkListParams {
  q?: string
  tag?: string
  status?: LinkStatus
  page?: number
  size?: number
  sort?: SortField
  order?: SortOrder
}

// ─── Link List Response ───────────────────────────────────────────────────────

export type LinkListResponse = PaginatedResponse<Link>

// ─── Bin Operations ───────────────────────────────────────────────────────────

export interface EmptyBinResponse {
  purged_count: number
  remaining_count: number
}

// ─── Redirect / Preview / Unlock ─────────────────────────────────────────────

export interface LinkPreview {
  code: string
  /** null when the link is password-protected */
  destination_url: string | null
  is_password_protected: boolean
  created_at: string
}

export interface UnlockRequest {
  password: string
}

export interface UnlockResponse {
  redirect_url: string
}

// ─── Analytics — Shared ───────────────────────────────────────────────────────

export enum Granularity {
  Hourly = 'hourly',
  Daily = 'daily',
  Monthly = 'monthly',
}

export interface AnalyticsDateParams {
  from?: string
  to?: string
}

export interface AnalyticsTimeseriesParams extends AnalyticsDateParams {
  granularity?: Granularity
}

// ─── Analytics — Summary ─────────────────────────────────────────────────────

export interface AnalyticsSummary {
  code: string
  period: { from: string; to: string }
  total_clicks: number
  unique_clicks: number
  top_referrers: Array<{ referrer: string; clicks: number }>
  top_countries: Array<{ country: string; clicks: number }>
  top_devices: Array<{ device_type: string; clicks: number }>
}

// ─── Analytics — Timeseries ───────────────────────────────────────────────────

export interface TimeseriesDataPoint {
  bucket: string
  total_clicks: number
  unique_clicks: number
}

export interface AnalyticsTimeseries {
  code: string
  granularity: Granularity
  data: TimeseriesDataPoint[]
}

// ─── Analytics — Referrers ────────────────────────────────────────────────────

export interface ReferrerStat {
  referrer: string
  total_clicks: number
  unique_clicks: number
}

export interface AnalyticsReferrers {
  code: string
  referrers: ReferrerStat[]
}

// ─── Analytics — Locations ───────────────────────────────────────────────────

export interface CityStat {
  city: string
  clicks: number
}

export interface CountryStat {
  country: string
  total_clicks: number
  cities: CityStat[]
}

export interface AnalyticsLocations {
  code: string
  countries: CountryStat[]
}

// ─── Analytics — Devices ─────────────────────────────────────────────────────

export interface AnalyticsDevices {
  code: string
  device_types: Array<{ device_type: string; clicks: number }>
  browsers: Array<{ browser: string; clicks: number }>
  operating_systems: Array<{ os: string; clicks: number }>
}

// ─── Analytics — UTM ─────────────────────────────────────────────────────────

export interface UtmCampaignStat {
  utm_source: string
  utm_medium: string
  utm_campaign: string
  utm_term?: string
  utm_content?: string
  total_clicks: number
  unique_clicks: number
}

export interface AnalyticsUtm {
  code: string
  campaigns: UtmCampaignStat[]
}

// ─── Analytics — Batch Clicks ─────────────────────────────────────────────────

export interface BatchClickCounts {
  click_counts: Record<string, { total: number }>
}
