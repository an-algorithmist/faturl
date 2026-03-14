import { Megaphone } from 'lucide-react'
import type { AnalyticsUtm } from '../../types'
import Card, { CardHeader, CardTitle } from '../ui/Card'
import EmptyState from '../common/EmptyState'

interface AnalyticsUtmProps {
  data: AnalyticsUtm
}

export default function AnalyticsUtmTable({ data }: AnalyticsUtmProps) {
  return (
    <Card padding="md">
      <CardHeader>
        <CardTitle>
          <span className="flex items-center gap-1.5">
            <Megaphone size={13} />
            UTM Campaigns
          </span>
        </CardTitle>
      </CardHeader>

      {data.campaigns.length === 0 ? (
        <EmptyState message="No UTM campaign data for this period" />
      ) : (
        <div className="rounded-[var(--radius)] overflow-hidden" style={{ border: '1px solid var(--border)' }}>
          <table className="w-full text-xs">
            <thead>
              <tr style={{ background: 'var(--surface-hover)', borderBottom: '1px solid var(--border)' }}>
                <th className="text-left px-3 py-2 font-medium" style={{ color: 'var(--text-muted)' }}>Source</th>
                <th className="text-left px-3 py-2 font-medium" style={{ color: 'var(--text-muted)' }}>Medium</th>
                <th className="text-left px-3 py-2 font-medium" style={{ color: 'var(--text-muted)' }}>Campaign</th>
                <th className="text-right px-3 py-2 font-medium" style={{ color: 'var(--text-muted)' }}>Total</th>
                <th className="text-right px-3 py-2 font-medium" style={{ color: 'var(--text-muted)' }}>Unique</th>
              </tr>
            </thead>
            <tbody>
              {data.campaigns.map((c, i) => (
                <tr key={i} style={{ borderTop: '1px solid var(--border)' }}>
                  <td className="px-3 py-2" style={{ color: 'var(--text)' }}>{c.utm_source ?? '—'}</td>
                  <td className="px-3 py-2" style={{ color: 'var(--text-muted)' }}>{c.utm_medium ?? '—'}</td>
                  <td className="px-3 py-2" style={{ color: 'var(--text-muted)' }}>{c.utm_campaign ?? '—'}</td>
                  <td className="px-3 py-2 text-right font-medium">{c.total_clicks.toLocaleString()}</td>
                  <td className="px-3 py-2 text-right" style={{ color: 'var(--text-muted)' }}>{c.unique_clicks.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}
