/**
 * LinkList.tsx
 * Responsibility : Renders a table of active/filtered links — no API calls
 * Props          : items, onDelete, pendingDeleteCode
 * Dependencies   : types, lib/utils
 */

import { Link as RouterLink } from 'react-router-dom'
import type { Link } from '../../types'
import { formatDate, truncateUrl } from '../../lib/utils'
import { copyToClipboard } from '../../lib/clipboard'

interface LinkListProps {
  items: Link[]
  /** Click counts keyed by link code — populated from analytics batch endpoint */
  clickCounts: Record<string, { total: number }>
  onDelete: (code: string) => void
  pendingDeleteCode: string | null
}

export default function LinkList({
  items,
  clickCounts,
  onDelete,
  pendingDeleteCode,
}: LinkListProps) {
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead>
        <tr>
          <th style={{ textAlign: 'left', padding: '8px 4px' }}>Code</th>
          <th style={{ textAlign: 'left', padding: '8px 4px' }}>Short URL</th>
          <th style={{ textAlign: 'left', padding: '8px 4px' }}>Destination</th>
          <th style={{ textAlign: 'left', padding: '8px 4px' }}>Status</th>
          <th style={{ textAlign: 'right', padding: '8px 4px' }}>Clicks</th>
          <th style={{ textAlign: 'left', padding: '8px 4px' }}>Tags</th>
          <th style={{ textAlign: 'left', padding: '8px 4px' }}>Created</th>
          <th style={{ textAlign: 'left', padding: '8px 4px' }}>Actions</th>
        </tr>
      </thead>
      <tbody>
        {items.map((link) => (
          <tr key={link.code}>
            <td style={{ padding: '8px 4px' }}>
              <code>{link.code}</code>
            </td>
            <td style={{ padding: '8px 4px', display: 'flex', alignItems: 'center', gap: '4px' }}>
              <a href={link.short_url} target="_blank" rel="noreferrer">
                {link.short_url}
              </a>
              <button type="button" onClick={() => void copyToClipboard(link.short_url)} title="Copy short URL">
                Copy
              </button>
            </td>
            <td style={{ padding: '8px 4px' }} title={link.long_url}>
              {truncateUrl(link.long_url)}
            </td>
            <td style={{ padding: '8px 4px' }}>{resolveStatus(link)}</td>
            <td style={{ padding: '8px 4px', textAlign: 'right' }}>
              {clickCounts[link.code] != null
                ? clickCounts[link.code].total.toLocaleString()
                : '—'}
            </td>
            <td style={{ padding: '8px 4px' }}>
              {link.tags.length > 0 ? link.tags.join(', ') : '—'}
            </td>
            <td style={{ padding: '8px 4px' }}>{formatDate(link.created_at)}</td>
            <td style={{ padding: '8px 4px', display: 'flex', gap: '8px' }}>
              <RouterLink to={`/app/links/${link.code}`}>View</RouterLink>
              <RouterLink to={`/app/links/${link.code}/analytics`}>Analytics</RouterLink>
              <RouterLink to={`/app/links/${link.code}/edit`}>Edit</RouterLink>
              <button
                type="button"
                onClick={() => onDelete(link.code)}
                disabled={pendingDeleteCode === link.code}
              >
                {pendingDeleteCode === link.code ? 'Deleting…' : 'Delete'}
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function resolveStatus(link: Link): string {
  if (!link.is_active) return 'Disabled'
  if (link.expires_at && new Date(link.expires_at) < new Date()) return 'Expired'
  return 'Active'
}
