import { Link as RouterLink } from 'react-router-dom'
import { Copy, Trash2, BarChart2, Pencil, ExternalLink, Lock, Clock, MousePointerClick } from 'lucide-react'
import { toast } from 'sonner'
import type { Link } from '../../types'
import { formatDate, truncateUrl } from '../../lib/utils'
import { copyToClipboard } from '../../lib/clipboard'
import Badge, { type BadgeVariant } from '../ui/Badge'
import Button from '../ui/Button'

interface LinkListProps {
  items: Link[]
  clickCounts: Record<string, { total: number }>
  onDelete: (code: string) => void
  pendingDeleteCode: string | null
}

function resolveStatus(link: Link): { label: string; variant: BadgeVariant } {
  if (!link.is_active) return { label: 'Disabled', variant: 'disabled' }
  if (link.expires_at && new Date(link.expires_at) < new Date()) return { label: 'Expired', variant: 'expired' }
  return { label: 'Active', variant: 'active' }
}

async function handleCopy(url: string) {
  await copyToClipboard(url)
  toast.success('Copied to clipboard')
}

export default function LinkList({ items, clickCounts, onDelete, pendingDeleteCode }: LinkListProps) {
  return (
    <div className="flex flex-col gap-0" style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', overflow: 'hidden' }}>
      {items.map((link, idx) => {
        const status = resolveStatus(link)
        const clicks = clickCounts[link.code]
        const isPending = pendingDeleteCode === link.code

        return (
          <div
            key={link.code}
            className="flex items-center gap-4 px-4 py-3 group transition-colors duration-[var(--transition-fast)]"
            style={{
              background: 'var(--surface)',
              borderTop: idx > 0 ? '1px solid var(--border)' : 'none',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--surface-hover)')}
            onMouseLeave={(e) => (e.currentTarget.style.background = 'var(--surface)')}
          >
            <div className="flex-1 min-w-0 flex flex-col gap-1">
              <div className="flex items-center gap-2 flex-wrap">
                <RouterLink
                  to={`/app/links/${link.code}`}
                  className="text-sm font-medium no-underline hover:underline"
                  style={{ color: 'var(--text)', fontFamily: 'DM Mono, monospace' }}
                >
                  {link.code}
                </RouterLink>
                <Badge variant={status.variant}>{status.label}</Badge>
                {link.is_password_protected && (
                  <span title="Password protected" style={{ color: 'var(--text-subtle)' }}>
                    <Lock size={11} />
                  </span>
                )}
                {link.tags.map((tag) => (
                  <span
                    key={tag}
                    className="text-[11px] px-1.5 py-0.5 rounded-[var(--radius-sm)]"
                    style={{
                      background: 'var(--surface-hover)',
                      color: 'var(--text-muted)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    {tag}
                  </span>
                ))}
              </div>

              <div className="flex items-center gap-3 flex-wrap">
                <a
                  href={link.short_url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs no-underline hover:underline flex items-center gap-1"
                  style={{ color: 'var(--accent)', fontFamily: 'DM Mono, monospace' }}
                >
                  {link.short_url}
                  <ExternalLink size={10} />
                </a>
                <span className="text-xs truncate max-w-[300px]" style={{ color: 'var(--text-subtle)' }} title={link.long_url}>
                  {truncateUrl(link.long_url, 60)}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-4 shrink-0">
              {clicks != null && (
                <div className="flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
                  <MousePointerClick size={12} />
                  <span className="text-xs font-medium">{clicks.total.toLocaleString()}</span>
                </div>
              )}
              {link.expires_at && (
                <div className="flex items-center gap-1" style={{ color: 'var(--text-subtle)' }} title={`Expires ${formatDate(link.expires_at)}`}>
                  <Clock size={12} />
                </div>
              )}
              <span className="text-xs hidden sm:block" style={{ color: 'var(--text-subtle)' }}>
                {formatDate(link.created_at)}
              </span>

              <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity duration-[var(--transition-fast)]">
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => void handleCopy(link.short_url)}
                  title="Copy short URL"
                >
                  <Copy size={13} />
                </Button>
                <RouterLink to={`/app/links/${link.code}/analytics`} style={{ textDecoration: 'none' }}>
                  <Button variant="ghost" size="icon" title="Analytics">
                    <BarChart2 size={13} />
                  </Button>
                </RouterLink>
                <RouterLink to={`/app/links/${link.code}/edit`} style={{ textDecoration: 'none' }}>
                  <Button variant="ghost" size="icon" title="Edit">
                    <Pencil size={13} />
                  </Button>
                </RouterLink>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => onDelete(link.code)}
                  disabled={isPending}
                  loading={isPending}
                  title="Move to bin"
                  style={{ color: 'var(--destructive)' } as React.CSSProperties}
                >
                  {!isPending && <Trash2 size={13} />}
                </Button>
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}
