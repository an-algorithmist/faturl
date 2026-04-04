import { MousePointerClick, Users, Globe, Monitor, Link2 } from 'lucide-react'
import type { AnalyticsSummary } from '../../types'
import { formatDate } from '../../lib/utils'
import Card, { CardHeader, CardTitle } from '../ui/Card'

interface AnalyticsSummaryProps {
  data: AnalyticsSummary
}

interface StatCardProps {
  icon: React.ReactNode
  label: string
  value: string | number
}

function StatCard({ icon, label, value }: StatCardProps) {
  return (
    <Card padding="md" className="flex-1 min-w-[120px]">
      <div className="flex items-center gap-2 mb-2" style={{ color: 'var(--text-subtle)' }}>
        {icon}
        <span className="text-xs">{label}</span>
      </div>
      <p className="text-xl font-semibold tracking-tight">{typeof value === 'number' ? value.toLocaleString() : value}</p>
    </Card>
  )
}

interface TopListProps {
  title: string
  icon: React.ReactNode
  rows: Array<{ label: string; value: number }>
}

function TopList({ title, icon, rows }: TopListProps) {
  if (rows.length === 0) return null
  const max = rows[0]?.value ?? 1

  return (
    <Card padding="md" className="flex-1 min-w-[200px]">
      <CardHeader>
        <CardTitle>
          <span className="flex items-center gap-1.5">
            {icon}
            {title}
          </span>
        </CardTitle>
      </CardHeader>
      <div className="flex flex-col gap-2">
        {rows.map((row) => (
          <div key={row.label} className="flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <span className="text-xs truncate max-w-[160px]" style={{ color: 'var(--text-muted)' }} title={row.label}>
                {row.label || 'Direct'}
              </span>
              <span className="text-xs font-medium ml-2" style={{ color: 'var(--text)' }}>
                {row.value.toLocaleString()}
              </span>
            </div>
            <div className="h-1 rounded-full" style={{ background: 'var(--border)' }}>
              <div
                className="h-1 rounded-full transition-all duration-500"
                style={{
                  background: 'var(--primary)',
                  width: `${Math.round((row.value / max) * 100)}%`,
                }}
              />
            </div>
          </div>
        ))}
      </div>
    </Card>
  )
}

export default function AnalyticsSummaryPanel({ data }: AnalyticsSummaryProps) {
  return (
    <section className="flex flex-col gap-4">
      <div>
        <h2 className="text-sm font-semibold">Summary</h2>
        <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
          {formatDate(data.period.from)} — {formatDate(data.period.to)}
        </p>
      </div>

      <div className="flex flex-wrap gap-3">
        <StatCard
          icon={<MousePointerClick size={14} />}
          label="Total clicks"
          value={data.total_clicks}
        />
        <StatCard
          icon={<Users size={14} />}
          label="Unique clicks"
          value={data.unique_clicks}
        />
      </div>

      <div className="flex flex-wrap gap-3">
        <TopList
          title="Top referrers"
          icon={<Link2 size={13} />}
          rows={data.top_referrers.map((r) => ({ label: r.referrer, value: r.clicks }))}
        />
        <TopList
          title="Top countries"
          icon={<Globe size={13} />}
          rows={data.top_countries.map((c) => ({ label: c.country, value: c.clicks }))}
        />
        <TopList
          title="Top devices"
          icon={<Monitor size={13} />}
          rows={data.top_devices.map((d) => ({ label: d.device_type, value: d.clicks }))}
        />
      </div>
    </section>
  )
}
