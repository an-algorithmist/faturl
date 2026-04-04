/**
 * ErrorMessage.tsx
 * Responsibility : Generic error state display
 * Dependencies   : None
 */

interface ErrorMessageProps {
  message?: string
}

export default function ErrorMessage({ message }: ErrorMessageProps) {
  return (
    <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 dark:border-red-900 dark:bg-red-950" role="alert">
      <p className="text-sm text-red-700 dark:text-red-400">
        {message ?? 'Something went wrong. Please try again.'}
      </p>
    </div>
  )
}
