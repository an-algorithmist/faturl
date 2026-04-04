import { Monitor, Globe, Cpu } from 'lucide-react'
import type { AnalyticsDevices } from '../../types'
import Card, { CardHeader, CardTitle } from '../ui/Card'
import EmptyState from '../common/EmptyState'

interface AnalyticsDevicesProps {
  data: AnalyticsDevices
}

interface SimpleTableProps {
  title: string
  icon: React.ReactNode
  rows: Array<{ label: string; value: number }>
}

function SimpleTable({ title, icon, rows }: SimpleTableProps) {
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
      {rows.length === 0 ? (
        <EmptyState message="No data" />
      ) : (
        <div className="flex flex-col gap-2">
          {rows.map((row) => (
            <div key={row.label} className="flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <span className="text-xs" style={{ color: 'var(--text-muted)' }}>{row.label}</span>
                <span className="text-xs font-medium">{row.value.toLocaleString()}</span>
              </div>
              <div className="h-1 rounded-full" style={{ background: 'var(--border)' }}>
                <div
                  className="h-1 rounded-full"
                  style={{
                    background: 'var(--primary)',
                    width: `${Math.round((row.value / max) * 100)}%`,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}

export default function AnalyticsDevicesTables({ data }: AnalyticsDevicesProps) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-sm font-semibold">Devices</h2>
      <div className="flex flex-wrap gap-3">
        <SimpleTable
          title="Device types"
          icon={<Monitor size={13} />}
          rows={data.device_types.map((d) => ({ label: d.device_type, value: d.clicks }))}
        />
        <SimpleTable
          title="Browsers"
          icon={<Globe size={13} />}
          rows={data.browsers.map((b) => ({ label: b.browser, value: b.clicks }))}
        />
        <SimpleTable
          title="Operating systems"
          icon={<Cpu size={13} />}
          rows={data.operating_systems.map((o) => ({ label: o.os, value: o.clicks }))}
        />
      </div>
    </section>
  )
}
