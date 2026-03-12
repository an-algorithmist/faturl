/**
 * LinkBinList.tsx
 * Responsibility : Renders a table of binned (soft-deleted) links — no API calls
 * Props          : items, onRestore, onPermanentDelete, pendingCode
 * Dependencies   : types, lib/utils
 */

import { Link as RouterLink } from 'react-router-dom'
import type { Link } from '../../types'
import { formatDate, truncateUrl } from '../../lib/utils'

interface LinkBinListProps {
  items: Link[]
  onRestore: (code: string) => void
  onPermanentDelete: (code: string) => void
  /** Code currently being processed — disables all action buttons in the row */
  pendingCode: string | null
}

export default function LinkBinList({
  items,
  onRestore,
  onPermanentDelete,
  pendingCode,
}: LinkBinListProps) {
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead>
        <tr>
          <th style={{ textAlign: 'left', padding: '8px 4px' }}>Code</th>
          <th style={{ textAlign: 'left', padding: '8px 4px' }}>Destination</th>
          <th style={{ textAlign: 'left', padding: '8px 4px' }}>Deleted</th>
          <th style={{ textAlign: 'left', padding: '8px 4px' }}>Auto-purge</th>
          <th style={{ textAlign: 'left', padding: '8px 4px' }}>Actions</th>
        </tr>
      </thead>
      <tbody>
        {items.map((link) => {
          const isPending = pendingCode === link.code
          return (
            <tr key={link.code}>
              <td style={{ padding: '8px 4px' }}>
                <code>{link.code}</code>
              </td>
              <td style={{ padding: '8px 4px' }} title={link.long_url}>
                {truncateUrl(link.long_url)}
              </td>
              <td style={{ padding: '8px 4px' }}>{formatDate(link.deleted_at)}</td>
              <td style={{ padding: '8px 4px' }}>{formatDate(link.auto_purge_at)}</td>
              <td style={{ padding: '8px 4px', display: 'flex', gap: '8px' }}>
                <RouterLink to={`/app/links/${link.code}`}>View</RouterLink>
                <button
                  type="button"
                  onClick={() => onRestore(link.code)}
                  disabled={isPending}
                >
                  {isPending ? '…' : 'Restore'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (
                      window.confirm(
                        `Permanently delete ${link.code}? This cannot be undone.`,
                      )
                    ) {
                      onPermanentDelete(link.code)
                    }
                  }}
                  disabled={isPending}
                >
                  Delete Forever
                </button>
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
