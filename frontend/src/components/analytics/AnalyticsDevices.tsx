/**
 * AnalyticsDevices.tsx
 * Responsibility : Renders device types, browsers, and OS as pie charts + tables
 * Props          : data: AnalyticsDevices
 * Dependencies   : types, recharts
 */

import { PieChart, Pie, Cell, Tooltip, Legend, ResponsiveContainer } from 'recharts'
import type { AnalyticsDevices } from '../../types'

interface AnalyticsDevicesProps {
  data: AnalyticsDevices
}

const COLORS = ['#8884d8', '#82ca9d', '#ffc658', '#ff8042', '#0088fe', '#00c49f', '#d0ed57', '#a4de6c']

function DevicePie({ title, data, nameKey }: { title: string; data: Array<Record<string, unknown>>; nameKey: string }) {
  if (data.length === 0) return <section><h3>{title}</h3><p>No data.</p></section>
  return (
    <section style={{ minWidth: '280px', flex: '1 1 280px' }}>
      <h3>{title}</h3>
      <ResponsiveContainer width="100%" height={250}>
        <PieChart>
          <Pie
            data={data}
            dataKey="clicks"
            nameKey={nameKey}
            cx="50%"
            cy="50%"
            outerRadius={80}
            label={({ name, percent }) => `${name} ${((percent ?? 0) * 100).toFixed(0)}%`}
          >
            {data.map((_, i) => (
              <Cell key={i} fill={COLORS[i % COLORS.length]} />
            ))}
          </Pie>
          <Tooltip />
          <Legend />
        </PieChart>
      </ResponsiveContainer>
    </section>
  )
}

export default function AnalyticsDevicesTables({ data }: AnalyticsDevicesProps) {
  return (
    <section>
      <h2>Devices</h2>
      <div style={{ display: 'flex', gap: '32px', flexWrap: 'wrap' }}>
        <DevicePie title="Device types" data={data.device_types} nameKey="device_type" />
        <DevicePie title="Browsers" data={data.browsers} nameKey="browser" />
        <DevicePie title="Operating systems" data={data.operating_systems} nameKey="os" />
      </div>
    </section>
  )
}
