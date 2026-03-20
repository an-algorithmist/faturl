/**
 * EmptyState.tsx
 * Responsibility : Generic empty list/result state display
 * Dependencies   : None
 */

interface EmptyStateProps {
  message: string
}

export default function EmptyState({ message }: EmptyStateProps) {
  return <p>{message}</p>
}
