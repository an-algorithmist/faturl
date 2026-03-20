/**
 * AnalyticsSummary.tsx
 * Responsibility : Renders aggregate summary — total/unique clicks, top referrers, countries, devices
 * Props          : data: AnalyticsSummary
 * Dependencies   : types, lib/utils
 */

import type { AnalyticsSummary } from '../../types'
import { formatDate } from '../../lib/utils'

interface AnalyticsSummaryProps {
  data: AnalyticsSummary
}

export default function AnalyticsSummaryPanel({ data }: AnalyticsSummaryProps) {
  return (
    <section>
      <h2>Summary</h2>
      <p>
        Period: {formatDate(data.period.from)} — {formatDate(data.period.to)}
      </p>

      <dl style={{ display: 'flex', gap: '32px', marginBottom: '16px' }}>
        <div>
          <dt>Total clicks</dt>
          <dd>{data.total_clicks.toLocaleString()}</dd>
        </div>
        <div>
          <dt>Unique clicks</dt>
          <dd>{data.unique_clicks.toLocaleString()}</dd>
        </div>
      </dl>

      <div style={{ display: 'flex', gap: '32px', flexWrap: 'wrap' }}>
        <section>
          <h3>Top referrers</h3>
          {data.top_referrers.length === 0 ? (
            <p>No data.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th style={{ textAlign: 'left', padding: '4px 8px' }}>Referrer</th>
                  <th style={{ textAlign: 'right', padding: '4px 8px' }}>Clicks</th>
                </tr>
              </thead>
              <tbody>
                {data.top_referrers.map((r) => (
                  <tr key={r.referrer}>
                    <td style={{ padding: '4px 8px' }}>{r.referrer}</td>
                    <td style={{ padding: '4px 8px', textAlign: 'right' }}>{r.clicks.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section>
          <h3>Top countries</h3>
          {data.top_countries.length === 0 ? (
            <p>No data.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th style={{ textAlign: 'left', padding: '4px 8px' }}>Country</th>
                  <th style={{ textAlign: 'right', padding: '4px 8px' }}>Clicks</th>
                </tr>
              </thead>
              <tbody>
                {data.top_countries.map((c) => (
                  <tr key={c.country}>
                    <td style={{ padding: '4px 8px' }}>{c.country}</td>
                    <td style={{ padding: '4px 8px', textAlign: 'right' }}>{c.clicks.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section>
          <h3>Top devices</h3>
          {data.top_devices.length === 0 ? (
            <p>No data.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th style={{ textAlign: 'left', padding: '4px 8px' }}>Device</th>
                  <th style={{ textAlign: 'right', padding: '4px 8px' }}>Clicks</th>
                </tr>
              </thead>
              <tbody>
                {data.top_devices.map((d) => (
                  <tr key={d.device_type}>
                    <td style={{ padding: '4px 8px' }}>{d.device_type}</td>
                    <td style={{ padding: '4px 8px', textAlign: 'right' }}>{d.clicks.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </section>
  )
}
