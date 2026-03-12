/**
 * AnalyticsTimeseries.tsx
 * Responsibility : Renders time-bucketed click data as a line chart + collapsible table
 * Props          : data: AnalyticsTimeseries
 * Dependencies   : types, lib/utils, recharts
 */

import { useState } from 'react'
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from 'recharts'
import type { AnalyticsTimeseries } from '../../types'
import { formatDate } from '../../lib/utils'

interface AnalyticsTimeseriesProps {
  data: AnalyticsTimeseries
}

export default function AnalyticsTimeseriesTable({ data }: AnalyticsTimeseriesProps) {
  const [showTable, setShowTable] = useState(false)

  const chartData = data.data.map((p) => ({
    date: formatDate(p.bucket),
    total_clicks: p.total_clicks,
    unique_clicks: p.unique_clicks,
  }))

  return (
    <section>
      <h2>Clicks over time</h2>
      <p>Granularity: {data.granularity}</p>

      {data.data.length === 0 ? (
        <p>No click data for this period.</p>
      ) : (
        <>
          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="date" tick={{ fontSize: 12 }} />
              <YAxis />
              <Tooltip />
              <Legend />
              <Line type="monotone" dataKey="total_clicks" stroke="#8884d8" name="Total clicks" />
              <Line type="monotone" dataKey="unique_clicks" stroke="#82ca9d" name="Unique clicks" />
            </LineChart>
          </ResponsiveContainer>

          <button
            type="button"
            onClick={() => setShowTable((prev) => !prev)}
            style={{ marginTop: '12px' }}
          >
            {showTable ? 'Hide table' : 'Show table'}
          </button>

          {showTable && (
            <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: '8px' }}>
              <thead>
                <tr>
                  <th style={{ textAlign: 'left', padding: '8px 4px' }}>Bucket</th>
                  <th style={{ textAlign: 'right', padding: '8px 4px' }}>Total clicks</th>
                  <th style={{ textAlign: 'right', padding: '8px 4px' }}>Unique clicks</th>
                </tr>
              </thead>
              <tbody>
                {data.data.map((point) => (
                  <tr key={point.bucket}>
                    <td style={{ padding: '8px 4px' }}>{formatDate(point.bucket)}</td>
                    <td style={{ padding: '8px 4px', textAlign: 'right' }}>
                      {point.total_clicks.toLocaleString()}
                    </td>
                    <td style={{ padding: '8px 4px', textAlign: 'right' }}>
                      {point.unique_clicks.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </section>
  )
}
