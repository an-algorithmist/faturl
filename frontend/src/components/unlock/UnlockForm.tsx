import { useState, type FormEvent } from 'react'
import { Lock, AlertCircle, Unlock } from 'lucide-react'
import Button from '../ui/Button'
import Input from '../ui/Input'

interface UnlockFormProps {
  onSubmit: (password: string) => void
  isSubmitting: boolean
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
  const isTerminal = isTerminalError(errorStatusCode)

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!password) return
    onSubmit(password)
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <Input
        id="unlock-password"
        type="password"
        label="Password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        placeholder="Enter the link password"
        autoFocus
        disabled={isSubmitting || isTerminal}
        leftIcon={<Lock size={12} />}
      />

      {message && (
        <div
          className="flex items-start gap-2 p-3 rounded-[var(--radius)] text-xs"
          style={{
            background: isTerminal ? 'var(--destructive-subtle)' : 'var(--surface-hover)',
            border: `1px solid ${isTerminal ? 'var(--destructive)' : 'var(--border)'}`,
            color: isTerminal ? 'var(--destructive-text)' : 'var(--text-muted)',
          }}
          role="alert"
        >
          <AlertCircle size={13} className="mt-0.5 shrink-0" />
          {message}
        </div>
      )}

      <Button
        type="submit"
        variant="primary"
        size="lg"
        loading={isSubmitting}
        disabled={isSubmitting || !password || isTerminal}
        className="w-full gap-2"
      >
        <Unlock size={14} />
        {isSubmitting ? 'Verifying…' : 'Unlock'}
      </Button>
    </form>
  )
}
