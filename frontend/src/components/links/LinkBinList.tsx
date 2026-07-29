import { Link as RouterLink } from 'react-router-dom'
import { RotateCcw, Trash2, ExternalLink, Clock } from 'lucide-react'
import type { Link } from '../../types'
import { formatDate, truncateUrl } from '../../lib/utils'
import Button, { buttonClassName } from '../ui/Button'

interface LinkBinListProps {
  items: Link[]
  onRestore: (code: string) => void
  onPermanentDelete: (code: string) => void
  pendingCode: string | null
}

export default function LinkBinList({ items, onRestore, onPermanentDelete, pendingCode }: LinkBinListProps) {
  return (
    <div
      className="flex flex-col gap-0"
      style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', overflow: 'hidden' }}
    >
      {items.map((link, idx) => {
        const isPending = pendingCode === link.code

        return (
          <div
            key={link.code}
            className="flex items-center gap-4 px-4 py-3 group transition-colors duration-[var(--transition-fast)]"
            style={{
              background: 'var(--surface)',
              borderTop: idx > 0 ? '1px solid var(--border)' : 'none',
              opacity: isPending ? 0.5 : 1,
            }}
            onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--surface-hover)')}
            onMouseLeave={(e) => (e.currentTarget.style.background = 'var(--surface)')}
          >
            <div className="flex-1 min-w-0 flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <RouterLink
                  to={`/app/links/${link.code}`}
                  className="text-sm font-medium no-underline hover:underline"
                  style={{ color: 'var(--text)', fontFamily: 'DM Mono, monospace' }}
                >
                  {link.code}
                </RouterLink>
                <span
                  className="text-[11px] px-1.5 py-0.5 rounded-[var(--radius-sm)]"
                  style={{
                    background: 'var(--destructive-subtle)',
                    color: 'var(--destructive)',
                    border: '1px solid var(--destructive)',
                    opacity: 0.7,
                  }}
                >
                  deleted
                </span>
              </div>
              <span className="text-xs truncate max-w-[400px]" style={{ color: 'var(--text-subtle)' }} title={link.long_url}>
                {truncateUrl(link.long_url, 70)}
              </span>
            </div>

            <div className="flex items-center gap-4 shrink-0">
              {link.auto_purge_at && (
                <div className="flex items-center gap-1 text-xs" style={{ color: 'var(--text-subtle)' }} title={`Auto-purge: ${formatDate(link.auto_purge_at)}`}>
                  <Clock size={12} />
                  <span className="hidden sm:inline">{formatDate(link.auto_purge_at)}</span>
                </div>
              )}

              <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity duration-[var(--transition-fast)]">
                <RouterLink
                  to={`/app/links/${link.code}`}
                  className={buttonClassName({ variant: 'ghost', size: 'icon' })}
                  title="View"
                  aria-label="View"
                >
                  <ExternalLink size={13} />
                </RouterLink>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => onRestore(link.code)}
                  disabled={isPending}
                  loading={isPending}
                  title="Restore link"
                  style={{ color: 'var(--primary)' } as React.CSSProperties}
                >
                  {!isPending && <RotateCcw size={13} />}
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => {
                    if (window.confirm(`Permanently delete ${link.code}? This cannot be undone.`)) {
                      onPermanentDelete(link.code)
                    }
                  }}
                  disabled={isPending}
                  title="Delete forever"
                  style={{ color: 'var(--destructive)' } as React.CSSProperties}
                >
                  <Trash2 size={13} />
                </Button>
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}
