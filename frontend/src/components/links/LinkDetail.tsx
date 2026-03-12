/**
 * LinkDetail.tsx
 * Responsibility : Renders all fields of a single link in a definition list — no API calls
 * Props          : item
 * Dependencies   : types, lib/utils, react-router-dom
 */

import { useNavigate } from 'react-router-dom'
import type { Link } from '../../types'
import { formatDate } from '../../lib/utils'
import { copyToClipboard } from '../../lib/clipboard'

interface LinkDetailProps {
  item: Link
  clickCount?: number | null
}

export default function LinkDetail({ item, clickCount }: LinkDetailProps) {
  const navigate = useNavigate()

  return (
    <section>
      <div style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
        <button type="button" onClick={() => navigate(-1)}>
          ← Back
        </button>
        {!item.deleted_at && (
          <>
            <button type="button" onClick={() => navigate(`/app/links/${item.code}/edit`)}>
              Edit
            </button>
            <button type="button" onClick={() => navigate(`/app/links/${item.code}/analytics`)}>
              Analytics
            </button>
          </>
        )}
      </div>

      <dl>
        <dt>Code</dt>
        <dd>
          <code>{item.code}</code>
        </dd>

        <dt>Short URL</dt>
        <dd style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <a href={item.short_url} target="_blank" rel="noreferrer">
            {item.short_url}
          </a>
          <button type="button" onClick={() => void copyToClipboard(item.short_url)}>
            Copy
          </button>
        </dd>

        <dt>Destination URL</dt>
        <dd style={{ wordBreak: 'break-all' }}>{item.long_url}</dd>

        <dt>Status</dt>
        <dd>
          {item.deleted_at
            ? 'In bin (soft-deleted)'
            : item.is_active
              ? 'Active'
              : 'Disabled'}
        </dd>

        <dt>Password protected</dt>
        <dd>{item.is_password_protected ? 'Yes' : 'No'}</dd>

        <dt>Tags</dt>
        <dd>{item.tags.length > 0 ? item.tags.join(', ') : '—'}</dd>

        <dt>Expires at</dt>
        <dd>{formatDate(item.expires_at)}</dd>

        <dt>Total clicks</dt>
        <dd>{clickCount != null ? clickCount.toLocaleString() : '—'}</dd>

        <dt>Max clicks</dt>
        <dd>{item.max_clicks ?? 'Unlimited'}</dd>

        <dt>Created at</dt>
        <dd>{formatDate(item.created_at)}</dd>

        <dt>Last updated</dt>
        <dd>{formatDate(item.updated_at)}</dd>

        {item.deleted_at && (
          <>
            <dt>Deleted at</dt>
            <dd>{formatDate(item.deleted_at)}</dd>
          </>
        )}

        {item.auto_purge_at && (
          <>
            <dt>Auto-purge at</dt>
            <dd>{formatDate(item.auto_purge_at)}</dd>
          </>
        )}
      </dl>
    </section>
  )
}
