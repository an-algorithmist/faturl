import { type ReactNode } from 'react'
import { Inbox } from 'lucide-react'

interface EmptyStateProps {
  message: string
  description?: string
  action?: ReactNode
  icon?: ReactNode
}

export default function EmptyState({ message, description, action, icon }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center py-16 gap-3 animate-fade-up">
      <div
        className="flex items-center justify-center w-10 h-10 rounded-[var(--radius-md)] border border-[var(--border)]"
        style={{ background: 'var(--surface-hover)', color: 'var(--text-subtle)' }}
      >
        {icon ?? <Inbox size={18} />}
      </div>
      <div className="text-center">
        <p className="text-sm font-medium" style={{ color: 'var(--text)' }}>
          {message}
        </p>
        {description && (
          <p className="text-xs mt-1" style={{ color: 'var(--text-subtle)' }}>
            {description}
          </p>
        )}
      </div>
      {action && <div className="mt-1">{action}</div>}
    </div>
  )
}
