/**
 * LinkAnalyticsPage.tsx
 * Route          : /links/:code/analytics
 * Responsibility : Full analytics dashboard for a single link — date range + granularity controls;
 *                  fires all 6 analytics queries in parallel; each section fails independently
 * API calls      : useLink, useAnalyticsSummary, useAnalyticsTimeseries, useAnalyticsReferrers,
 *                  useAnalyticsLocations, useAnalyticsDevices, useAnalyticsUtm
 * Auth required  : Yes (analytics-service verifies link ownership via JWT)
 */

import { useParams, Link as RouterLink, useSearchParams } from 'react-router-dom'
import { useLink } from '../../hooks/useLinks'
import {
  useAnalyticsDevices,
  useAnalyticsLocations,
  useAnalyticsReferrers,
  useAnalyticsSummary,
  useAnalyticsTimeseries,
  useAnalyticsUtm,
} from '../../hooks/useAnalytics'
import { Granularity } from '../../types'
import type { ApiError, AnalyticsDateParams, AnalyticsTimeseriesParams } from '../../types'
import LoadingSpinner from '../../components/common/LoadingSpinner'
import ErrorMessage from '../../components/common/ErrorMessage'
import AnalyticsSummaryPanel from '../../components/analytics/AnalyticsSummary'
import AnalyticsTimeseriesTable from '../../components/analytics/AnalyticsTimeseries'
import AnalyticsReferrersTable from '../../components/analytics/AnalyticsReferrers'
import AnalyticsLocationsTable from '../../components/analytics/AnalyticsLocations'
import AnalyticsDevicesTables from '../../components/analytics/AnalyticsDevices'
import AnalyticsUtmTable from '../../components/analytics/AnalyticsUtm'

const defaultFrom = (): string => {
  const d = new Date()
  d.setDate(d.getDate() - 30)
  return d.toISOString().split('T')[0]
}

const defaultTo = (): string => new Date().toISOString().split('T')[0]

export default function LinkAnalyticsPage() {
  const { code } = useParams<{ code: string }>()
  const safeCode = code ?? ''

  const [searchParams, setSearchParams] = useSearchParams()
  const from = searchParams.get('from') ?? defaultFrom()
  const to = searchParams.get('to') ?? defaultTo()
  const granularity =
    (searchParams.get('granularity') as Granularity | null) ?? Granularity.Daily

  const dateParams: AnalyticsDateParams = { from, to }
  const timeseriesParams: AnalyticsTimeseriesParams = { from, to, granularity }

  const { data: link, isLoading: isLinkLoading, isError: isLinkError } = useLink(safeCode)

  const summary = useAnalyticsSummary(safeCode, dateParams)
  const timeseries = useAnalyticsTimeseries(safeCode, timeseriesParams)
  const referrers = useAnalyticsReferrers(safeCode, dateParams)
  const locations = useAnalyticsLocations(safeCode, dateParams)
  const devices = useAnalyticsDevices(safeCode, dateParams)
  const utm = useAnalyticsUtm(safeCode, dateParams)

  const updateParam = (key: string, value: string) =>
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      next.set(key, value)
      return next
    })

  if (isLinkLoading) return <LoadingSpinner />
  if (isLinkError) return <ErrorMessage message="Link not found." />

  return (
    <main>
      <header style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '16px' }}>
        <div>
          <RouterLink to={`/app/links/${safeCode}`}>← {link?.short_url ?? safeCode}</RouterLink>
          <h1 style={{ marginTop: '8px' }}>Analytics</h1>
        </div>
      </header>

      {/* Date range + granularity controls — shared across all sections */}
      <section
        style={{ display: 'flex', gap: '12px', alignItems: 'flex-end', marginBottom: '24px', flexWrap: 'wrap' }}
        aria-label="Analytics filters"
      >
        <div>
          <label htmlFor="from-date">From</label>
          <br />
          <input
            id="from-date"
            type="date"
            value={from}
            max={to}
            onChange={(e) => updateParam('from', e.target.value)}
          />
        </div>
        <div>
          <label htmlFor="to-date">To</label>
          <br />
          <input
            id="to-date"
            type="date"
            value={to}
            min={from}
            max={defaultTo()}
            onChange={(e) => updateParam('to', e.target.value)}
          />
        </div>
        <div>
          <label htmlFor="granularity">Granularity (timeseries)</label>
          <br />
          <select
            id="granularity"
            value={granularity}
            onChange={(e) => updateParam('granularity', e.target.value)}
            aria-label="Timeseries granularity"
          >
            <option value={Granularity.Hourly}>Hourly</option>
            <option value={Granularity.Daily}>Daily</option>
            <option value={Granularity.Monthly}>Monthly</option>
          </select>
        </div>
      </section>

      {/* Each section renders independently — one failing doesn't block the others */}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '32px' }}>
        {summary.isLoading && <LoadingSpinner />}
        {summary.isError && (
          <ErrorMessage
            message={(summary.error as unknown as ApiError)?.message ?? 'Failed to load summary.'}
          />
        )}
        {summary.data && <AnalyticsSummaryPanel data={summary.data} />}

        {timeseries.isLoading && <LoadingSpinner />}
        {timeseries.isError && (
          <ErrorMessage
            message={
              (timeseries.error as unknown as ApiError)?.message ?? 'Failed to load timeseries.'
            }
          />
        )}
        {timeseries.data && <AnalyticsTimeseriesTable data={timeseries.data} />}

        {referrers.isLoading && <LoadingSpinner />}
        {referrers.isError && (
          <ErrorMessage
            message={
              (referrers.error as unknown as ApiError)?.message ?? 'Failed to load referrers.'
            }
          />
        )}
        {referrers.data && <AnalyticsReferrersTable data={referrers.data} />}

        {locations.isLoading && <LoadingSpinner />}
        {locations.isError && (
          <ErrorMessage
            message={
              (locations.error as unknown as ApiError)?.message ?? 'Failed to load locations.'
            }
          />
        )}
        {locations.data && <AnalyticsLocationsTable data={locations.data} />}

        {devices.isLoading && <LoadingSpinner />}
        {devices.isError && (
          <ErrorMessage
            message={
              (devices.error as unknown as ApiError)?.message ?? 'Failed to load device data.'
            }
          />
        )}
        {devices.data && <AnalyticsDevicesTables data={devices.data} />}

        {utm.isLoading && <LoadingSpinner />}
        {utm.isError && (
          <ErrorMessage
            message={(utm.error as unknown as ApiError)?.message ?? 'Failed to load UTM data.'}
          />
        )}
        {utm.data && <AnalyticsUtmTable data={utm.data} />}
      </div>
    </main>
  )
}
