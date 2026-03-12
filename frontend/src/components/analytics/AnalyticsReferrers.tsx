/**
 * AnalyticsReferrers.tsx
 * Responsibility : Renders referrer breakdown as a horizontal bar chart + table
 * Props          : data: AnalyticsReferrers
 * Dependencies   : types, recharts
 */

import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from 'recharts'
import type { AnalyticsReferrers } from '../../types'

interface AnalyticsReferrersProps {
  data: AnalyticsReferrers
}

export default function AnalyticsReferrersTable({ data }: AnalyticsReferrersProps) {
  return (
    <section>
      <h2>Referrers</h2>

      {data.referrers.length === 0 ? (
        <p>No referrer data for this period.</p>
      ) : (
        <>
          <ResponsiveContainer width="100%" height={Math.max(200, data.referrers.length * 40)}>
            <BarChart data={data.referrers} layout="vertical">
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis type="number" />
              <YAxis dataKey="referrer" type="category" width={160} tick={{ fontSize: 12 }} />
              <Tooltip />
              <Legend />
              <Bar dataKey="total_clicks" fill="#8884d8" name="Total clicks" />
              <Bar dataKey="unique_clicks" fill="#82ca9d" name="Unique clicks" />
            </BarChart>
          </ResponsiveContainer>

          <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: '16px' }}>
            <thead>
              <tr>
                <th style={{ textAlign: 'left', padding: '8px 4px' }}>Referrer</th>
                <th style={{ textAlign: 'right', padding: '8px 4px' }}>Total clicks</th>
                <th style={{ textAlign: 'right', padding: '8px 4px' }}>Unique clicks</th>
              </tr>
            </thead>
            <tbody>
              {data.referrers.map((r) => (
                <tr key={r.referrer}>
                  <td style={{ padding: '8px 4px' }}>{r.referrer}</td>
                  <td style={{ padding: '8px 4px', textAlign: 'right' }}>
                    {r.total_clicks.toLocaleString()}
                  </td>
                  <td style={{ padding: '8px 4px', textAlign: 'right' }}>
                    {r.unique_clicks.toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  )
}
