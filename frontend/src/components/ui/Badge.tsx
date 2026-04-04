import { type ReactNode } from 'react'
import { cn } from '../../lib/utils'

export type BadgeVariant = 'default' | 'active' | 'disabled' | 'expired' | 'deleted' | 'outline'

interface BadgeProps {
  variant?: BadgeVariant
  children: ReactNode
  className?: string
}

const variants: Record<BadgeVariant, string> = {
  default:  'bg-[var(--surface-hover)] text-[var(--text-muted)] border-[var(--border)]',
  active:   'bg-[var(--accent-subtle)] text-[var(--primary)] border-[var(--primary)]',
  disabled: 'bg-[var(--surface-hover)] text-[var(--text-subtle)] border-[var(--border)]',
  expired:  'bg-orange-500/10 text-orange-500 border-orange-500/30',
  deleted:  'bg-[var(--destructive-subtle)] text-[var(--destructive)] border-[var(--destructive)]/30',
  outline:  'bg-transparent text-[var(--text-muted)] border-[var(--border)]',
}

export default function Badge({ variant = 'default', children, className }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center px-1.5 py-0.5',
        'text-[11px] font-medium tracking-wide uppercase',
        'rounded-[var(--radius-sm)] border',
        'leading-none',
        variants[variant],
        className,
      )}
    >
      {children}
    </span>
  )
}
