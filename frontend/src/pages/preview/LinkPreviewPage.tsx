import { useParams, Link as RouterLink } from 'react-router-dom'
import { Link2, ExternalLink, Lock, Calendar, ArrowRight, AlertTriangle, Clock } from 'lucide-react'
import { usePreview } from '../../hooks/useRedirect'
import { formatDate } from '../../lib/utils'
import type { ApiError } from '../../types'
import LoadingSpinner from '../../components/common/LoadingSpinner'
import ThemeToggle from '../../components/common/ThemeToggle'
import { buttonClassName } from '../../components/ui/Button'
import Card from '../../components/ui/Card'

interface ErrorPageProps {
  title: string
  message: string
  icon?: React.ReactNode
}

function ErrorPage({ title, message, icon }: ErrorPageProps) {
  return (
    <div className="min-h-screen flex flex-col" style={{ background: 'var(--bg)', color: 'var(--text)' }}>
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

export default function LinkPreviewPage() {
  const { code } = useParams<{ code: string }>()
  const safeCode = code ?? ''

  const { data: preview, isLoading, isError, error } = usePreview(safeCode)

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'var(--bg)' }}>
        <LoadingSpinner />
      </div>
    )
  }

  if (isError) {
    const status = (error as unknown as ApiError)?.statusCode
    if (status === 404) return <ErrorPage title="Link not found" message="This short link does not exist or has been disabled." />
    if (status === 410) return <ErrorPage title="Link expired" message="This short link has expired and can no longer be accessed." icon={<Clock size={20} style={{ color: 'var(--destructive)' }} />} />
    if (status === 429) return <ErrorPage title="Too many requests" message="You are being rate-limited. Please wait a moment and try again." />
    return <ErrorPage title="Something went wrong" message={(error as unknown as ApiError)?.message ?? 'Unable to load link preview.'} />
  }

  if (!preview) return null

  return (
    <div className="min-h-screen flex flex-col" style={{ background: 'var(--bg)', color: 'var(--text)' }}>
      <header className="flex items-center justify-between px-6 h-12">
        <div className="flex items-center gap-1.5">
          <Link2 size={16} style={{ color: 'var(--primary)' }} strokeWidth={2.5} />
          <span className="text-sm font-semibold tracking-tight">FatURL</span>
        </div>
        <ThemeToggle />
      </header>

      <div className="flex-1 flex items-center justify-center px-4">
        <div className="w-full max-w-sm animate-fade-up">
          <Card padding="lg">
            <div className="mb-5">
              <div
                className="inline-flex items-center justify-center w-10 h-10 rounded-[var(--radius-md)] mb-4"
                style={{ background: 'var(--accent-subtle)', border: '1px solid var(--primary)' }}
              >
                <Link2 size={18} style={{ color: 'var(--primary)' }} />
              </div>
              <h1 className="text-lg font-semibold tracking-tight mb-1">Link Preview</h1>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Inspect this short link before visiting.
              </p>
            </div>

            <div className="flex flex-col gap-3 mb-6">
              <div className="flex flex-col gap-1">
                <span className="text-xs" style={{ color: 'var(--text-subtle)' }}>Short code</span>
                <span className="text-sm font-medium font-mono" style={{ color: 'var(--text)' }}>
                  {preview.code}
                </span>
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-xs" style={{ color: 'var(--text-subtle)' }}>Destination</span>
                {preview.is_password_protected ? (
                  <div className="flex items-center gap-1.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                    <Lock size={12} />
                    Hidden — password protected
                  </div>
                ) : (
                  <span className="text-xs break-all" style={{ color: 'var(--text)' }}>
                    {preview.destination_url}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-4">
                <div className="flex flex-col gap-1">
                  <span className="text-xs" style={{ color: 'var(--text-subtle)' }}>Password</span>
                  <div className="flex items-center gap-1 text-xs">
                    <Lock size={11} style={{ color: preview.is_password_protected ? 'var(--primary)' : 'var(--text-subtle)' }} />
                    <span style={{ color: preview.is_password_protected ? 'var(--primary)' : 'var(--text-subtle)' }}>
                      {preview.is_password_protected ? 'Required' : 'None'}
                    </span>
                  </div>
                </div>
                <div className="flex flex-col gap-1">
                  <span className="text-xs" style={{ color: 'var(--text-subtle)' }}>Created</span>
                  <div className="flex items-center gap-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                    <Calendar size={11} />
                    {formatDate(preview.created_at)}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              {preview.is_password_protected ? (
                <RouterLink
                  to={`/app/unlock/${preview.code}`}
                  className={buttonClassName({ variant: 'primary', size: 'lg', className: 'w-full justify-between' })}
                >
                  <span>Unlock and visit</span>
                  <ArrowRight size={15} />
                </RouterLink>
              ) : (
                <a
                  href={`/${preview.code}`}
                  className={buttonClassName({ variant: 'primary', size: 'lg', className: 'w-full justify-between' })}
                >
                  <span className="flex items-center gap-1.5">
                    <ExternalLink size={14} />
                    Visit link
                  </span>
                  <span className="text-xs opacity-70">(counts as a click)</span>
                </a>
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}
