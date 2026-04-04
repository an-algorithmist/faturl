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
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div>
        <label htmlFor="unlock-password" className="block text-sm font-medium mb-1.5">Password</label>
        <input
          id="unlock-password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Enter the link password"
          autoFocus
          disabled={isSubmitting || isTerminalError(errorStatusCode)}
          className="input"
        />
      </div>

      {message && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 dark:border-red-900 dark:bg-red-950" role="alert">
          <p className="text-sm text-red-700 dark:text-red-400">{message}</p>
        </div>
      )}

      <button
        type="submit"
        disabled={isSubmitting || !password || isTerminalError(errorStatusCode)}
        className="btn-primary"
      >
        {isSubmitting ? 'Verifying…' : 'Unlock'}
      </button>
    </form>
  )
}
