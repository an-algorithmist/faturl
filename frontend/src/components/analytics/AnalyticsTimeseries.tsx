import { useState } from 'react'
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts'
import { ChevronDown, ChevronUp, TrendingUp } from 'lucide-react'
import type { AnalyticsTimeseries } from '../../types'
import { formatDate } from '../../lib/utils'
import Card, { CardHeader, CardTitle } from '../ui/Card'
import Button from '../ui/Button'
import EmptyState from '../common/EmptyState'

interface AnalyticsTimeseriesProps {
  data: AnalyticsTimeseries
}

export default function AnalyticsTimeseriesTable({ data }: AnalyticsTimeseriesProps) {
  const [showTable, setShowTable] = useState(false)

  const chartData = data.data.map((p) => ({
    date: new Date(p.bucket).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
    'Total': p.total_clicks,
    'Unique': p.unique_clicks,
  }))

  return (
    <Card padding="md">
      <CardHeader>
        <CardTitle>
          <span className="flex items-center gap-1.5">
            <TrendingUp size={13} />
            Clicks over time
          </span>
        </CardTitle>
        <span className="text-xs px-2 py-0.5 rounded-[var(--radius-sm)]"
          style={{ background: 'var(--surface-hover)', color: 'var(--text-muted)', border: '1px solid var(--border)' }}>
          {data.granularity}
        </span>
      </CardHeader>

      {data.data.length === 0 ? (
        <EmptyState message="No click data for this period" />
      ) : (
        <>
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={chartData} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="2 4" stroke="var(--border)" />
              <XAxis
                dataKey="date"
                tick={{ fontSize: 11, fill: 'var(--text-subtle)' }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: 'var(--text-subtle)' }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  background: 'var(--surface)',
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius)',
                  fontSize: '12px',
                  color: 'var(--text)',
                }}
              />
              <Line
                type="monotone"
                dataKey="Total"
                stroke="var(--primary)"
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4, fill: 'var(--primary)' }}
              />
              <Line
                type="monotone"
                dataKey="Unique"
                stroke="var(--text-subtle)"
                strokeWidth={1.5}
                dot={false}
                strokeDasharray="4 2"
                activeDot={{ r: 3 }}
              />
            </LineChart>
          </ResponsiveContainer>

          <div className="flex items-center gap-4 mt-2 mb-1">
            <div className="flex items-center gap-1.5">
              <div className="w-3 h-0.5 rounded" style={{ background: 'var(--primary)' }} />
              <span className="text-xs" style={{ color: 'var(--text-muted)' }}>Total</span>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="w-3 h-0.5 rounded border-t-2 border-dashed" style={{ borderColor: 'var(--text-subtle)' }} />
              <span className="text-xs" style={{ color: 'var(--text-muted)' }}>Unique</span>
            </div>
          </div>

          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowTable((prev) => !prev)}
            className="gap-1 mt-2"
          >
            {showTable ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            {showTable ? 'Hide raw data' : 'Show raw data'}
          </Button>

          {showTable && (
            <div className="mt-3 rounded-[var(--radius)] overflow-hidden" style={{ border: '1px solid var(--border)' }}>
              <table className="w-full text-xs">
                <thead>
                  <tr style={{ background: 'var(--surface-hover)', borderBottom: '1px solid var(--border)' }}>
                    <th className="text-left px-3 py-2 font-medium" style={{ color: 'var(--text-muted)' }}>Bucket</th>
                    <th className="text-right px-3 py-2 font-medium" style={{ color: 'var(--text-muted)' }}>Total</th>
                    <th className="text-right px-3 py-2 font-medium" style={{ color: 'var(--text-muted)' }}>Unique</th>
                  </tr>
                </thead>
                <tbody>
                  {data.data.map((point) => (
                    <tr key={point.bucket} style={{ borderTop: '1px solid var(--border)' }}>
                      <td className="px-3 py-2" style={{ color: 'var(--text-muted)' }}>{formatDate(point.bucket)}</td>
                      <td className="px-3 py-2 text-right font-medium">{point.total_clicks.toLocaleString()}</td>
                      <td className="px-3 py-2 text-right" style={{ color: 'var(--text-muted)' }}>{point.unique_clicks.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </Card>
  )
}
