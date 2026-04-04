/**
 * EmptyState.tsx
 * Responsibility : Generic empty list/result state display
 * Dependencies   : None
 */

interface EmptyStateProps {
  message: string
}

export default function EmptyState({ message }: EmptyStateProps) {
  return (
    <div className="flex items-center justify-center py-6">
      <p className="text-xs" style={{ color: 'var(--text-muted)' }}>{message}</p>
    </div>
  )
}
