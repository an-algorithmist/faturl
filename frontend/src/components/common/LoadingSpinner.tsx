/**
 * LoadingSpinner.tsx
 * Responsibility : Generic loading state placeholder with size and layout variants
 * Dependencies   : None
 */

interface LoadingSpinnerProps {
  fullPage?: boolean
  size?: 'sm' | 'md' | 'lg'
  label?: string
}

const sizeMap = {
  sm: 'size-4 border-[2px]',
  md: 'size-6 border-[2px]',
  lg: 'size-8 border-[3px]',
}

export default function LoadingSpinner({ fullPage = true, size = 'md', label = 'Loading…' }: LoadingSpinnerProps) {
  const spinner = (
    <div className="flex flex-col items-center gap-2">
      <div
        className={`${sizeMap[size]} rounded-full border-[var(--border)] border-t-[var(--primary)] animate-spin`}
      />
      {label && (
        <span className="text-xs" style={{ color: 'var(--text-muted)' }}>{label}</span>
      )}
    </div>
  )

  if (fullPage) {
    return (
      <div className="flex items-center justify-center py-20">
        {spinner}
      </div>
    )
  }

  return spinner
}
