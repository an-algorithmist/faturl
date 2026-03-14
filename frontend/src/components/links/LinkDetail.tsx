import { useNavigate } from 'react-router-dom'
import { ArrowLeft, Pencil, BarChart2, Copy, ExternalLink, Lock, Tag, Clock, MousePointerClick, Calendar, CheckCircle2, XCircle, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import type { Link } from '../../types'
import { formatDate } from '../../lib/utils'
import { copyToClipboard } from '../../lib/clipboard'
import Button from '../ui/Button'
import Badge, { type BadgeVariant } from '../ui/Badge'
import Card from '../ui/Card'
import Separator from '../ui/Separator'

interface LinkDetailProps {
  item: Link
  clickCount?: number | null
}

function resolveStatus(link: Link): { label: string; variant: BadgeVariant } {
  if (link.deleted_at) return { label: 'In bin', variant: 'deleted' }
  if (!link.is_active) return { label: 'Disabled', variant: 'disabled' }
  if (link.expires_at && new Date(link.expires_at) < new Date()) return { label: 'Expired', variant: 'expired' }
  return { label: 'Active', variant: 'active' }
}

interface FieldRowProps {
  icon: React.ReactNode
  label: string
  value: React.ReactNode
}

function FieldRow({ icon, label, value }: FieldRowProps) {
  return (
    <div className="flex items-start gap-3 py-2.5" style={{ borderBottom: '1px solid var(--border)' }}>
      <span className="mt-0.5 shrink-0" style={{ color: 'var(--text-subtle)' }}>
        {icon}
      </span>
      <span className="text-xs w-28 shrink-0" style={{ color: 'var(--text-muted)' }}>
        {label}
      </span>
      <span className="text-xs font-medium flex-1" style={{ color: 'var(--text)' }}>
        {value}
      </span>
    </div>
  )
}

export default function LinkDetail({ item, clickCount }: LinkDetailProps) {
  const navigate = useNavigate()
  const status = resolveStatus(item)

  async function handleCopy() {
    await copyToClipboard(item.short_url)
    toast.success('Copied to clipboard')
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate(-1)} aria-label="Go back">
            <ArrowLeft size={15} />
          </Button>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-base font-semibold tracking-tight font-mono">{item.code}</span>
              <Badge variant={status.variant}>{status.label}</Badge>
            </div>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              Link details
            </p>
          </div>
        </div>

        {!item.deleted_at && (
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate(`/app/links/${item.code}/analytics`)}
              className="gap-1.5"
            >
              <BarChart2 size={13} />
              Analytics
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => navigate(`/app/links/${item.code}/edit`)}
              className="gap-1.5"
            >
              <Pencil size={13} />
              Edit
            </Button>
          </div>
        )}
      </div>

      <Card padding="none">
        <div
          className="flex items-center justify-between px-4 py-3"
          style={{ borderBottom: '1px solid var(--border)' }}
        >
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <a
              href={item.short_url}
              target="_blank"
              rel="noreferrer"
              className="text-sm font-medium no-underline hover:underline flex items-center gap-1.5 truncate"
              style={{ color: 'var(--accent)', fontFamily: 'DM Mono, monospace' }}
            >
              {item.short_url}
              <ExternalLink size={12} />
            </a>
          </div>
          <Button variant="outline" size="sm" onClick={() => void handleCopy()} className="gap-1.5 shrink-0">
            <Copy size={12} />
            Copy
          </Button>
        </div>

        <div className="px-4">
          <FieldRow
            icon={<ExternalLink size={13} />}
            label="Destination"
            value={
              <span className="break-all" style={{ color: 'var(--text-muted)' }}>
                {item.long_url}
              </span>
            }
          />
          <FieldRow
            icon={<CheckCircle2 size={13} />}
            label="Status"
            value={<Badge variant={status.variant}>{status.label}</Badge>}
          />
          <FieldRow
            icon={<Lock size={13} />}
            label="Password"
            value={
              item.is_password_protected ? (
                <span style={{ color: 'var(--accent)' }}>Protected</span>
              ) : (
                <span style={{ color: 'var(--text-subtle)' }}>None</span>
              )
            }
          />
          <FieldRow
            icon={<Tag size={13} />}
            label="Tags"
            value={
              item.tags.length > 0 ? (
                <div className="flex flex-wrap gap-1">
                  {item.tags.map((tag) => (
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
              ) : (
                <span style={{ color: 'var(--text-subtle)' }}>—</span>
              )
            }
          />
          <FieldRow
            icon={<MousePointerClick size={13} />}
            label="Total clicks"
            value={
              clickCount != null ? (
                <span className="font-semibold">{clickCount.toLocaleString()}</span>
              ) : (
                <span style={{ color: 'var(--text-subtle)' }}>—</span>
              )
            }
          />
          <FieldRow
            icon={<MousePointerClick size={13} />}
            label="Max clicks"
            value={item.max_clicks ?? <span style={{ color: 'var(--text-subtle)' }}>Unlimited</span>}
          />
          <FieldRow
            icon={<Clock size={13} />}
            label="Expires at"
            value={
              item.expires_at ? (
                formatDate(item.expires_at)
              ) : (
                <span style={{ color: 'var(--text-subtle)' }}>Never</span>
              )
            }
          />

          <Separator />

          <FieldRow
            icon={<Calendar size={13} />}
            label="Created"
            value={formatDate(item.created_at)}
          />
          <FieldRow
            icon={<Calendar size={13} />}
            label="Updated"
            value={formatDate(item.updated_at)}
          />
          {item.deleted_at && (
            <FieldRow
              icon={<Trash2 size={13} />}
              label="Deleted"
              value={formatDate(item.deleted_at)}
            />
          )}
          {item.auto_purge_at && (
            <FieldRow
              icon={<XCircle size={13} />}
              label="Auto-purge"
              value={formatDate(item.auto_purge_at)}
            />
          )}
        </div>
      </Card>
    </div>
  )
}
