import { Globe, ChevronDown, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import type { AnalyticsLocations } from '../../types'
import Card, { CardHeader, CardTitle } from '../ui/Card'
import EmptyState from '../common/EmptyState'

interface AnalyticsLocationsProps {
  data: AnalyticsLocations
}

export default function AnalyticsLocationsTable({ data }: AnalyticsLocationsProps) {
  const [expanded, setExpanded] = useState<string | null>(null)
  const max = data.countries[0]?.total_clicks ?? 1

  return (
    <Card padding="md">
      <CardHeader>
        <CardTitle>
          <span className="flex items-center gap-1.5">
            <Globe size={13} />
            Locations
          </span>
        </CardTitle>
      </CardHeader>

      {data.countries.length === 0 ? (
        <EmptyState message="No location data for this period" />
      ) : (
        <div className="rounded-[var(--radius)] overflow-hidden" style={{ border: '1px solid var(--border)' }}>
          <table className="w-full text-xs">
            <thead>
              <tr style={{ background: 'var(--surface-hover)', borderBottom: '1px solid var(--border)' }}>
                <th className="text-left px-3 py-2 font-medium" style={{ color: 'var(--text-muted)' }}>Country</th>
                <th className="text-right px-3 py-2 font-medium" style={{ color: 'var(--text-muted)' }}>Clicks</th>
              </tr>
            </thead>
            <tbody>
              {data.countries.map((country) => (
                <>
                  <tr
                    key={country.country}
                    className="cursor-pointer"
                    style={{ borderTop: '1px solid var(--border)' }}
                    onClick={() => setExpanded(expanded === country.country ? null : country.country)}
                  >
                    <td className="px-3 py-2">
                      <div className="flex flex-col gap-1">
                        <div className="flex items-center gap-1.5">
                          {country.cities.length > 0 ? (
                            expanded === country.country
                              ? <ChevronDown size={11} style={{ color: 'var(--text-subtle)' }} />
                              : <ChevronRight size={11} style={{ color: 'var(--text-subtle)' }} />
                          ) : (
                            <span className="w-[11px]" />
                          )}
                          <span style={{ color: 'var(--text)' }}>{country.country}</span>
                        </div>
                        <div className="h-0.5 rounded-full ml-4" style={{ background: 'var(--border)' }}>
                          <div
                            className="h-0.5 rounded-full"
                            style={{
                              background: 'var(--primary)',
                              width: `${Math.round((country.total_clicks / max) * 100)}%`,
                            }}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right font-medium">{country.total_clicks.toLocaleString()}</td>
                  </tr>
                  {expanded === country.country && country.cities.map((city) => (
                    <tr key={city.city} style={{ borderTop: '1px solid var(--border)', background: 'var(--bg-subtle)' }}>
                      <td className="px-3 py-1.5 pl-8" style={{ color: 'var(--text-muted)' }}>
                        {city.city}
                      </td>
                      <td className="px-3 py-1.5 text-right" style={{ color: 'var(--text-muted)' }}>
                        {city.clicks.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}
