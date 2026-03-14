interface LoadingSpinnerProps {
  size?: 'sm' | 'lg'
  fullPage?: boolean
  label?: string
}

export default function LoadingSpinner({ size = 'lg', fullPage = true, label = 'Loading…' }: LoadingSpinnerProps) {
  const spinner = (
    <div className="flex flex-col items-center gap-3">
      <span className={size === 'lg' ? 'spinner spinner-lg' : 'spinner'} aria-hidden="true" />
      <span className="text-xs" style={{ color: 'var(--text-subtle)' }}>
        {label}
      </span>
    </div>
  )

  if (fullPage) {
    return (
      <div className="flex items-center justify-center" style={{ minHeight: '240px' }}>
        {spinner}
      </div>
    )
  }

  return spinner
}
