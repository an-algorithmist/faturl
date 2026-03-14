import { AlertCircle } from 'lucide-react'

interface ErrorMessageProps {
  message?: string
  title?: string
}

export default function ErrorMessage({
  message,
  title = 'Something went wrong',
}: ErrorMessageProps) {
  return (
    <div
      className="flex items-start gap-3 p-4 rounded-[var(--radius-md)] border animate-fade-up"
      style={{
        background: 'var(--destructive-subtle)',
        borderColor: 'var(--destructive)',
        color: 'var(--destructive-text)',
      }}
      role="alert"
    >
      <AlertCircle size={16} className="mt-0.5 shrink-0" style={{ color: 'var(--destructive)' }} />
      <div>
        <p className="text-sm font-medium">{title}</p>
        {message && (
          <p className="text-xs mt-0.5" style={{ color: 'var(--destructive-text)', opacity: 0.8 }}>
            {message}
          </p>
        )}
      </div>
    </div>
  )
}
