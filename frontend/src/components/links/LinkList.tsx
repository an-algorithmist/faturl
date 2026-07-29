/**
 * LinkList.tsx
 * Responsibility : Renders a card-based list of links — no API calls
 * Props          : items, clickCounts, onDelete, pendingDeleteCode
 * Dependencies   : types, lib/utils, shadcn/ui
 */

import { Link as RouterLink } from 'react-router-dom'
import type { Link } from '../../types'
import { formatDate, truncateUrl } from '../../lib/utils'
import { copyToClipboard } from '../../lib/clipboard'
import Badge from '../ui/Badge'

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
    <div className="space-y-3">
      {items.map((link) => (
        <div
          key={link.code}
          className="group flex flex-col gap-3 rounded-xl border bg-[rgb(var(--color-surface))] p-4 transition-colors hover:bg-[rgb(var(--color-surface-hover))] sm:flex-row sm:items-start sm:gap-4"
        >
          {/* Left — URL info */}
          <div className="flex-1 min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={link.short_url}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-[rgb(var(--color-primary))] hover:underline text-sm truncate"
              >
                {link.short_url}
              </a>
              <button
                type="button"
                onClick={() => void copyToClipboard(link.short_url)}
                title="Copy short URL"
                className="btn-icon !p-1 opacity-0 group-hover:opacity-100 transition-opacity"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect width="14" height="14" x="8" y="8" rx="2" ry="2"/>
                  <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>
                </svg>
                <span className="sr-only">Copy</span>
              </button>
              <span className={statusBadgeVariant(link)}>{resolveStatus(link)}</span>
            </div>

            <p className="text-xs text-[rgb(var(--color-text-muted))] truncate" title={link.long_url}>
              {truncateUrl(link.long_url)}
            </p>

            <div className="flex flex-wrap items-center gap-2">
              <code className="rounded bg-[rgb(var(--color-bg))] border px-1.5 py-0.5 text-xs font-mono text-[rgb(var(--color-text-muted))]">
                {link.code}
              </code>
              {link.tags.map((tag) => (
                <Badge key={tag} variant="outline" className="text-xs py-0">
                  {tag}
                </Badge>
              ))}
            </div>
          </div>

          {/* Right — meta + actions */}
          <div className="flex flex-col items-end gap-2 shrink-0">
            <div className="flex items-center gap-1 text-xs text-[rgb(var(--color-text-muted))]">
              <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" x2="3" y1="12" y2="12"/>
              </svg>
              <span className="tabular-nums font-medium text-[rgb(var(--color-text))]">
                {clickCounts[link.code] != null ? clickCounts[link.code].total.toLocaleString() : '—'}
              </span>
              &nbsp;clicks
            </div>

            <p className="text-xs text-[rgb(var(--color-text-muted))]">{formatDate(link.created_at)}</p>

            {!link.deleted_at && (
              <div className="flex items-center gap-2 mt-1">
                <RouterLink to={`/app/links/${link.code}/analytics`} className="btn-link text-xs">Analytics</RouterLink>
                <RouterLink to={`/app/links/${link.code}/edit`} className="btn-link text-xs">Edit</RouterLink>
                <button
                  type="button"
                  onClick={() => onDelete(link.code)}
                  disabled={pendingDeleteCode !== null}
                  className="btn-link text-xs !text-[rgb(var(--color-danger))] hover:!text-[rgb(var(--color-danger-hover))]"
                >
                  {pendingDeleteCode === link.code ? 'Deleting…' : 'Delete'}
                </button>
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  )
}

function resolveStatus(link: Link): string {
  if (link.deleted_at) return 'In bin'
  if (!link.is_active) return 'Disabled'
  if (link.expires_at && new Date(link.expires_at) <= new Date()) return 'Expired'
  return 'Active'
}

function statusBadgeVariant(link: Link): string {
  if (link.deleted_at) return 'badge-danger'
  if (!link.is_active) return 'badge-warning'
  if (link.expires_at && new Date(link.expires_at) <= new Date()) return 'badge-danger'
  return 'badge-success'
}
