/**
 * AnalyticsUtm.tsx
 * Responsibility : Renders UTM campaign breakdown table — no API calls
 * Props          : data: AnalyticsUtm
 * Dependencies   : types
 */

import type { AnalyticsUtm } from '../../types'

interface AnalyticsUtmProps {
  data: AnalyticsUtm
}

export default function AnalyticsUtmTable({ data }: AnalyticsUtmProps) {
  return (
    <section className="card">
      <h2 className="text-lg font-semibold mb-4">UTM Campaigns</h2>

      {data.campaigns.length === 0 ? (
        <p className="text-sm text-[rgb(var(--color-text-muted))]">No UTM campaign data for this period.</p>
      ) : (
        <div className="table-container">
          <table className="table">
            <thead>
              <tr>
                <th>Source</th>
                <th>Medium</th>
                <th>Campaign</th>
                <th>Term</th>
                <th>Content</th>
                <th className="text-right">Total</th>
                <th className="text-right">Unique</th>
              </tr>
            </thead>
            <tbody>
              {data.campaigns.map((c) => (
                <tr key={`${c.utm_source}-${c.utm_medium}-${c.utm_campaign}`}>
                  <td>{c.utm_source}</td>
                  <td>{c.utm_medium}</td>
                  <td>{c.utm_campaign}</td>
                  <td className="text-[rgb(var(--color-text-muted))]">{c.utm_term || '—'}</td>
                  <td className="text-[rgb(var(--color-text-muted))]">{c.utm_content || '—'}</td>
                  <td className="text-right tabular-nums">{c.total_clicks.toLocaleString()}</td>
                  <td className="text-right tabular-nums">{c.unique_clicks.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
