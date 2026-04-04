import { useParams } from 'react-router-dom'
import { Lock, Link2, AlertTriangle, Clock } from 'lucide-react'
import { usePreview, useUnlockLink } from '../../hooks/useRedirect'
import { formatDate } from '../../lib/utils'
import type { ApiError } from '../../types'
import LoadingSpinner from '../../components/common/LoadingSpinner'
import UnlockForm from '../../components/unlock/UnlockForm'
import ThemeToggle from '../../components/common/ThemeToggle'

interface ErrorPageProps {
  title: string
  message: string
  icon?: React.ReactNode
}

function ErrorPage({ title, message, icon }: ErrorPageProps) {
  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ background: 'var(--bg)', color: 'var(--text)' }}
    >
      <header className="flex items-center justify-between px-6 h-12">
        <div className="flex items-center gap-1.5">
          <Link2 size={16} style={{ color: 'var(--primary)' }} strokeWidth={2.5} />
          <span className="text-sm font-semibold tracking-tight">FatURL</span>
        </div>
        <ThemeToggle />
      </header>
      <div className="flex-1 flex items-center justify-center">
        <div className="text-center max-w-sm px-4">
          <div
            className="inline-flex items-center justify-center w-12 h-12 rounded-[var(--radius-md)] mb-4"
            style={{ background: 'var(--destructive-subtle)', border: '1px solid var(--destructive)' }}
          >
            {icon ?? <AlertTriangle size={20} style={{ color: 'var(--destructive)' }} />}
          </div>
          <h1 className="text-lg font-semibold mb-2">{title}</h1>
          <p className="text-sm" style={{ color: 'var(--text-muted)' }}>{message}</p>
        </div>
      </div>
    </div>
  )
}

export default function UnlockPage() {
  const { code } = useParams<{ code: string }>()
  const safeCode = code ?? ''

  const { data: preview, isLoading: isPreviewLoading, error: previewError } = usePreview(safeCode)
  const unlockMutation = useUnlockLink(safeCode)

  const handleSubmit = (password: string) => {
    unlockMutation.mutate(
      { password },
      {
        onSuccess: ({ redirect_url }) => {
          window.location.href = redirect_url
        },
      },
    )
  }

  const unlockErrorCode =
    unlockMutation.isError
      ? ((unlockMutation.error as unknown as ApiError)?.statusCode ?? null)
      : null

  if (!isPreviewLoading && previewError) {
    const status = (previewError as unknown as ApiError)?.statusCode
    if (status === 404) {
      return <ErrorPage title="Link not found" message="This short link does not exist or has been disabled." />
    }
    if (status === 410) {
      return <ErrorPage title="Link expired" message="This short link has expired and can no longer be accessed." icon={<Clock size={20} style={{ color: 'var(--destructive)' }} />} />
    }
    if (status === 429) {
      return <ErrorPage title="Too many requests" message="You are being rate-limited. Please wait a moment and try again." />
    }
  }

  if (!isPreviewLoading && preview && !preview.is_password_protected) {
    return (
      <div
        className="min-h-screen flex flex-col"
        style={{ background: 'var(--bg)', color: 'var(--text)' }}
      >
        <header className="flex items-center justify-between px-6 h-12">
          <div className="flex items-center gap-1.5">
            <Link2 size={16} style={{ color: 'var(--primary)' }} strokeWidth={2.5} />
            <span className="text-sm font-semibold tracking-tight">FatURL</span>
          </div>
          <ThemeToggle />
        </header>
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center max-w-sm px-4">
            <p className="text-sm mb-3" style={{ color: 'var(--text-muted)' }}>
              This link is not password-protected.
            </p>
            <a
              href={`/${safeCode}`}
              className="text-sm font-medium no-underline hover:underline"
              style={{ color: 'var(--primary)' }}
            >
              Visit link
            </a>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ background: 'var(--bg)', color: 'var(--text)' }}
    >
      <header className="flex items-center justify-between px-6 h-12">
        <div className="flex items-center gap-1.5">
          <Link2 size={16} style={{ color: 'var(--primary)' }} strokeWidth={2.5} />
          <span className="text-sm font-semibold tracking-tight">FatURL</span>
        </div>
        <ThemeToggle />
      </header>

      <div className="flex-1 flex items-center justify-center px-4">
        <div className="w-full max-w-sm animate-fade-up">
          <div
            className="rounded-[var(--radius-lg)] border p-8"
            style={{
              background: 'var(--surface)',
              borderColor: 'var(--border)',
              boxShadow: 'var(--shadow-md)',
            }}
          >
            <div className="mb-6">
              <div
                className="inline-flex items-center justify-center w-10 h-10 rounded-[var(--radius-md)] mb-4"
                style={{ background: 'var(--surface-hover)', border: '1px solid var(--border)' }}
              >
                <Lock size={18} style={{ color: 'var(--text-muted)' }} />
              </div>
              <h1 className="text-lg font-semibold tracking-tight mb-1">
                Password protected
              </h1>
              {isPreviewLoading ? (
                <LoadingSpinner fullPage={false} size="sm" label="" />
              ) : preview ? (
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Created {formatDate(preview.created_at)} — enter the password to continue.
                </p>
              ) : null}
            </div>

            <UnlockForm
              onSubmit={handleSubmit}
              isSubmitting={unlockMutation.isPending}
              errorStatusCode={unlockErrorCode}
            />
          </div>
        </div>
      </div>
    </div>
  )
}
