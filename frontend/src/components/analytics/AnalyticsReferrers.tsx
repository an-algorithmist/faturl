import { Link2 } from 'lucide-react'
import type { AnalyticsReferrers } from '../../types'
import Card, { CardHeader, CardTitle } from '../ui/Card'
import EmptyState from '../common/EmptyState'

interface AnalyticsReferrersProps {
  data: AnalyticsReferrers
}

export default function AnalyticsReferrersTable({ data }: AnalyticsReferrersProps) {
  const max = data.referrers[0]?.total_clicks ?? 1

  return (
    <Card padding="md">
      <CardHeader>
        <CardTitle>
          <span className="flex items-center gap-1.5">
            <Link2 size={13} />
            Referrers
          </span>
        </CardTitle>
      </CardHeader>

      {data.referrers.length === 0 ? (
        <EmptyState message="No referrer data for this period" />
      ) : (
        <div className="rounded-[var(--radius)] overflow-hidden" style={{ border: '1px solid var(--border)' }}>
          <table className="w-full text-xs">
            <thead>
              <tr style={{ background: 'var(--surface-hover)', borderBottom: '1px solid var(--border)' }}>
                <th className="text-left px-3 py-2 font-medium" style={{ color: 'var(--text-muted)' }}>Referrer</th>
                <th className="text-right px-3 py-2 font-medium" style={{ color: 'var(--text-muted)' }}>Total</th>
                <th className="text-right px-3 py-2 font-medium" style={{ color: 'var(--text-muted)' }}>Unique</th>
              </tr>
            </thead>
            <tbody>
              {data.referrers.map((r) => (
                <tr key={r.referrer} style={{ borderTop: '1px solid var(--border)' }}>
                  <td className="px-3 py-2">
                    <div className="flex flex-col gap-1">
                      <span style={{ color: 'var(--text)' }}>{r.referrer || 'Direct'}</span>
                      <div className="h-0.5 rounded-full" style={{ background: 'var(--border)' }}>
                        <div
                          className="h-0.5 rounded-full"
                          style={{
                            background: 'var(--primary)',
                            width: `${Math.round((r.total_clicks / max) * 100)}%`,
                          }}
                        />
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-2 text-right font-medium">{r.total_clicks.toLocaleString()}</td>
                  <td className="px-3 py-2 text-right" style={{ color: 'var(--text-muted)' }}>{r.unique_clicks.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}
