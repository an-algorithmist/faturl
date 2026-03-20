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
    <p role="alert">
      Error: {message ?? 'Something went wrong. Please try again.'}
    </p>
  )
}
