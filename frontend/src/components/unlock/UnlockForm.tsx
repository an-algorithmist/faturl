/**
 * UnlockForm.tsx
 * Responsibility : Password entry form for unlocking a password-protected short link — no API calls
 * Props          : onSubmit, isSubmitting, errorStatusCode
 * Dependencies   : None
 */

import { useState, type FormEvent } from 'react'

interface UnlockFormProps {
  onSubmit: (password: string) => void
  isSubmitting: boolean
  /** HTTP status code of the last failed unlock attempt, or null if none */
  errorStatusCode: number | null
}

const errorMessage = (statusCode: number | null): string | null => {
  if (statusCode === null) return null
  if (statusCode === 400) return 'Password field is missing or invalid. Please refresh and try again.'
  if (statusCode === 403) return 'Incorrect password. Please try again.'
  if (statusCode === 404) return 'This short link does not exist or has been disabled.'
  if (statusCode === 410) return 'This link has expired and can no longer be accessed.'
  if (statusCode === 429) return 'Too many attempts. Please wait a moment and try again.'
  return 'Something went wrong. Please try again.'
}

const isTerminalError = (statusCode: number | null): boolean =>
  statusCode === 404 || statusCode === 410

export default function UnlockForm({ onSubmit, isSubmitting, errorStatusCode }: UnlockFormProps) {
  const [password, setPassword] = useState('')
  const message = errorMessage(errorStatusCode)

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!password) return
    onSubmit(password)
  }

  return (
    <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <label htmlFor="unlock-password">Password</label>
      <input
        id="unlock-password"
        type="password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        placeholder="Enter the link password"
        autoFocus
        disabled={isSubmitting || isTerminalError(errorStatusCode)}
      />

      {message && <p role="alert">{message}</p>}

      <button
        type="submit"
        disabled={isSubmitting || !password || isTerminalError(errorStatusCode)}
      >
        {isSubmitting ? 'Verifying…' : 'Unlock'}
      </button>
    </form>
  )
}
