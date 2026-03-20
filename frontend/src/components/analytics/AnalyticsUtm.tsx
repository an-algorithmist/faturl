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
    <section>
      <h2>UTM Campaigns</h2>

      {data.campaigns.length === 0 ? (
        <p>No UTM campaign data for this period.</p>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={{ textAlign: 'left', padding: '8px 4px' }}>Source</th>
              <th style={{ textAlign: 'left', padding: '8px 4px' }}>Medium</th>
              <th style={{ textAlign: 'left', padding: '8px 4px' }}>Campaign</th>
              <th style={{ textAlign: 'left', padding: '8px 4px' }}>Term</th>
              <th style={{ textAlign: 'left', padding: '8px 4px' }}>Content</th>
              <th style={{ textAlign: 'right', padding: '8px 4px' }}>Total</th>
              <th style={{ textAlign: 'right', padding: '8px 4px' }}>Unique</th>
            </tr>
          </thead>
          <tbody>
            {data.campaigns.map((c) => (
              <tr key={`${c.utm_source}-${c.utm_medium}-${c.utm_campaign}`}>
                <td style={{ padding: '8px 4px' }}>{c.utm_source}</td>
                <td style={{ padding: '8px 4px' }}>{c.utm_medium}</td>
                <td style={{ padding: '8px 4px' }}>{c.utm_campaign}</td>
                <td style={{ padding: '8px 4px' }}>{c.utm_term || '—'}</td>
                <td style={{ padding: '8px 4px' }}>{c.utm_content || '—'}</td>
                <td style={{ padding: '8px 4px', textAlign: 'right' }}>
                  {c.total_clicks.toLocaleString()}
                </td>
                <td style={{ padding: '8px 4px', textAlign: 'right' }}>
                  {c.unique_clicks.toLocaleString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}
