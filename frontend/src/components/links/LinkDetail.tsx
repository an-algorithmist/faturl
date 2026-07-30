/**
 * LinkDetail.tsx
 * Responsibility : Renders all fields of a single link in a definition list — no API calls
 * Props          : item
 * Dependencies   : types, lib/utils, react-router-dom
 */

import { useNavigate, Link as RouterLink } from 'react-router-dom'
import type { Link } from '../../types'
import { formatDate } from '../../lib/utils'
import { copyToClipboard } from '../../lib/clipboard'

interface LinkDetailProps {
  item: Link
  clickCount?: number | null
}

export default function LinkDetail({ item, clickCount }: LinkDetailProps) {
  const status = resolveStatus(item, clickCount)
  const navigate = useNavigate()

  return (
    <section className="animate-fade-in">
      <div className="flex flex-wrap gap-2 mb-6">
        <RouterLink to={item.deleted_at ? '/app/links/bin' : '/app/links'} className="btn-ghost">
          ← Back
        </RouterLink>
        {!item.deleted_at && (
          <>
            <button type="button" onClick={() => navigate(`/app/links/${item.code}/edit`)} className="btn-ghost">
              Edit
            </button>
            <button type="button" onClick={() => navigate(`/app/links/${item.code}/analytics`)} className="btn-primary">
              Analytics
            </button>
          </>
        )}
      </div>

      <div className="card">
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <DetailRow label="Code">
            <code className="rounded bg-[rgb(var(--color-surface-hover))] px-2 py-0.5 text-sm font-mono">{item.code}</code>
          </DetailRow>

          <DetailRow label="Short URL">
            <div className="flex items-center gap-2">
              <a href={item.short_url} target="_blank" rel="noreferrer" className="btn-link text-sm">
                {item.short_url}
              </a>
              <button type="button" onClick={() => void copyToClipboard(item.short_url)} className="btn-icon !p-1" aria-label="Copy short URL">
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>
              </button>
            </div>
          </DetailRow>

          <DetailRow label="Destination URL" full>
            <span className="break-all text-sm">{item.long_url}</span>
          </DetailRow>

          <DetailRow label="Status">
            <span className={status.className}>{status.label}</span>
          </DetailRow>

          <DetailRow label="Password protected">
            {item.is_password_protected ? 'Yes' : 'No'}
          </DetailRow>

          <DetailRow label="Tags">
            {item.tags.length > 0 ? (
              <div className="flex flex-wrap gap-1">
                {item.tags.map((tag) => (
                  <span key={tag} className="badge-default">{tag}</span>
                ))}
              </div>
            ) : '—'}
          </DetailRow>

          <DetailRow label="Expires at">{formatDate(item.expires_at)}</DetailRow>
          <DetailRow label="Total clicks">{clickCount != null ? clickCount.toLocaleString() : '—'}</DetailRow>
          <DetailRow label="Max clicks">{item.max_clicks ?? 'Unlimited'}</DetailRow>
          <DetailRow label="Created at">{formatDate(item.created_at)}</DetailRow>
          <DetailRow label="Last updated">{formatDate(item.updated_at)}</DetailRow>

          {item.deleted_at && <DetailRow label="Deleted at">{formatDate(item.deleted_at)}</DetailRow>}
          {item.auto_purge_at && <DetailRow label="Auto-purge at">{formatDate(item.auto_purge_at)}</DetailRow>}
        </dl>
      </div>
    </section>
  )
}

function DetailRow({ label, children, full }: { label: string; children: React.ReactNode; full?: boolean }) {
  return (
    <div className={full ? 'sm:col-span-2' : ''}>
      <dt className="text-xs font-medium uppercase tracking-wider text-[rgb(var(--color-text-muted))] mb-1">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  )
}

function resolveStatus(item: Link, clickCount?: number | null): { label: string; className: string } {
  if (item.deleted_at) return { label: 'In bin', className: 'badge-danger' }
  if (!item.is_active) return { label: 'Disabled', className: 'badge-warning' }
  if (item.expires_at && new Date(item.expires_at) <= new Date()) {
    return { label: 'Expired', className: 'badge-danger' }
  }
  if (item.max_clicks != null && clickCount != null && clickCount >= item.max_clicks) {
    return { label: 'Click limit reached', className: 'badge-danger' }
  }
  return { label: 'Active', className: 'badge-success' }
}
