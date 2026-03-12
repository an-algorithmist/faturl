/**
 * AnalyticsLocations.tsx
 * Responsibility : Renders countries as a bar chart + nested cities table
 * Props          : data: AnalyticsLocations
 * Dependencies   : types, recharts
 */

import { Fragment } from 'react'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts'
import type { AnalyticsLocations } from '../../types'

interface AnalyticsLocationsProps {
  data: AnalyticsLocations
}

export default function AnalyticsLocationsTable({ data }: AnalyticsLocationsProps) {
  const chartData = data.countries.map((c) => ({
    country: c.country,
    total_clicks: c.total_clicks,
  }))

  return (
    <section>
      <h2>Locations</h2>

      {data.countries.length === 0 ? (
        <p>No location data for this period.</p>
      ) : (
        <>
          <ResponsiveContainer width="100%" height={Math.max(200, data.countries.length * 40)}>
            <BarChart data={chartData} layout="vertical">
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis type="number" />
              <YAxis dataKey="country" type="category" width={120} tick={{ fontSize: 12 }} />
              <Tooltip />
              <Bar dataKey="total_clicks" fill="#8884d8" name="Total clicks" />
            </BarChart>
          </ResponsiveContainer>

          <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: '16px' }}>
            <thead>
              <tr>
                <th style={{ textAlign: 'left', padding: '8px 4px' }}>Country</th>
                <th style={{ textAlign: 'left', padding: '8px 4px' }}>City</th>
                <th style={{ textAlign: 'right', padding: '8px 4px' }}>Clicks</th>
              </tr>
            </thead>
            <tbody>
              {data.countries.map((country) => (
                <Fragment key={country.country}>
                  <tr>
                    <td
                      style={{ padding: '8px 4px', fontWeight: 'bold' }}
                      colSpan={2}
                    >
                      {country.country}
                    </td>
                    <td style={{ padding: '8px 4px', textAlign: 'right', fontWeight: 'bold' }}>
                      {country.total_clicks.toLocaleString()}
                    </td>
                  </tr>
                  {country.cities.map((city) => (
                    <tr key={`${country.country}-${city.city}`}>
                      <td style={{ padding: '4px 4px' }} />
                      <td style={{ padding: '4px 4px', paddingLeft: '24px' }}>{city.city}</td>
                      <td style={{ padding: '4px 4px', textAlign: 'right' }}>
                        {city.clicks.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  )
}
