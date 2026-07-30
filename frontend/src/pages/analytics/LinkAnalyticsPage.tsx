import { useParams, Link as RouterLink, useSearchParams } from 'react-router-dom'
import { ArrowLeft, BarChart2, Calendar } from 'lucide-react'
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
import { buttonClassName } from '../../components/ui/Button'
import Select from '../../components/ui/Select'
import Input from '../../components/ui/Input'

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
  const granularity = (searchParams.get('granularity') as Granularity | null) ?? Granularity.Daily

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
    <div className="flex flex-col gap-5 animate-fade-up">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <RouterLink
            to={`/app/links/${safeCode}`}
            className={buttonClassName({ variant: 'ghost', size: 'icon' })}
            aria-label="Back to link"
          >
            <ArrowLeft size={15} />
          </RouterLink>
          <div>
            <div className="flex items-center gap-2">
              <BarChart2 size={14} style={{ color: 'var(--primary)' }} />
              <h1 className="text-base font-semibold tracking-tight">Analytics</h1>
            </div>
            <p className="text-xs mt-0.5 font-mono" style={{ color: 'var(--text-muted)' }}>
              {link?.short_url ?? safeCode}
            </p>
          </div>
        </div>

        <div
          className="flex items-center gap-2 flex-wrap p-2 rounded-[var(--radius-md)]"
          style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}
          aria-label="Analytics filters"
        >
          <div className="flex items-center gap-1.5">
            <Calendar size={12} style={{ color: 'var(--text-subtle)' }} />
            <Input
              id="from-date"
              type="date"
              value={from}
              max={to}
              onChange={(e) => updateParam('from', e.target.value)}
              className="w-36"
            />
          </div>
          <span className="text-xs" style={{ color: 'var(--text-subtle)' }}>to</span>
          <Input
            id="to-date"
            type="date"
            value={to}
            min={from}
            max={defaultTo()}
            onChange={(e) => updateParam('to', e.target.value)}
            className="w-36"
          />
          <Select
            id="granularity"
            value={granularity}
            onChange={(e) => updateParam('granularity', e.target.value)}
            aria-label="Timeseries granularity"
            className="w-28"
          >
            <option value={Granularity.Hourly}>Hourly</option>
            <option value={Granularity.Daily}>Daily</option>
            <option value={Granularity.Monthly}>Monthly</option>
          </Select>
        </div>
      </div>

      <div className="flex flex-col gap-4">
        {summary.isLoading && <LoadingSpinner fullPage={false} label="Loading summary…" />}
        {summary.isError && (
          <ErrorMessage message={(summary.error as unknown as ApiError)?.message ?? 'Failed to load summary.'} />
        )}
        {summary.data && <AnalyticsSummaryPanel data={summary.data} />}

        {timeseries.isLoading && <LoadingSpinner fullPage={false} label="Loading timeseries…" />}
        {timeseries.isError && (
          <ErrorMessage message={(timeseries.error as unknown as ApiError)?.message ?? 'Failed to load timeseries.'} />
        )}
        {timeseries.data && <AnalyticsTimeseriesTable data={timeseries.data} />}

        <div className="flex flex-wrap gap-4">
          <div className="flex-1 min-w-[280px]">
            {referrers.isLoading && <LoadingSpinner fullPage={false} label="Loading referrers…" />}
            {referrers.isError && (
              <ErrorMessage message={(referrers.error as unknown as ApiError)?.message ?? 'Failed to load referrers.'} />
            )}
            {referrers.data && <AnalyticsReferrersTable data={referrers.data} />}
          </div>

          <div className="flex-1 min-w-[280px]">
            {locations.isLoading && <LoadingSpinner fullPage={false} label="Loading locations…" />}
            {locations.isError && (
              <ErrorMessage message={(locations.error as unknown as ApiError)?.message ?? 'Failed to load locations.'} />
            )}
            {locations.data && <AnalyticsLocationsTable data={locations.data} />}
          </div>
        </div>

        {devices.isLoading && <LoadingSpinner fullPage={false} label="Loading device data…" />}
        {devices.isError && (
          <ErrorMessage message={(devices.error as unknown as ApiError)?.message ?? 'Failed to load device data.'} />
        )}
        {devices.data && <AnalyticsDevicesTables data={devices.data} />}

        {utm.isLoading && <LoadingSpinner fullPage={false} label="Loading UTM data…" />}
        {utm.isError && (
          <ErrorMessage message={(utm.error as unknown as ApiError)?.message ?? 'Failed to load UTM data.'} />
        )}
        {utm.data && <AnalyticsUtmTable data={utm.data} />}
      </div>
    </div>
  )
}
