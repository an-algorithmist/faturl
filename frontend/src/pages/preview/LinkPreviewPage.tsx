/**
 * LinkPreviewPage.tsx
 * Route          : /app/preview/:code
 * Responsibility : Public page — shows where a short link points before the user visits it;
 *                  uses GET /preview/{code} so no click is counted on this page view.
 *                  Routed here via gateway /app/* → frontend:80.
 * API calls      : usePreview
 * Auth required  : No
 */

import { useParams, Link as RouterLink } from 'react-router-dom'
import { usePreview } from '../../hooks/useRedirect'
import { formatDate } from '../../lib/utils'
import type { ApiError } from '../../types'
import LoadingSpinner from '../../components/common/LoadingSpinner'

export default function LinkPreviewPage() {
  const { code } = useParams<{ code: string }>()
  const safeCode = code ?? ''

  const { data: preview, isLoading, isError, error } = usePreview(safeCode)

  if (isLoading) return <LoadingSpinner />

  if (isError) {
    const status = (error as unknown as ApiError)?.statusCode

    if (status === 404) {
      return (
        <main style={{ textAlign: 'center', marginTop: '64px' }}>
          <h1>Link not found</h1>
          <p>This short link does not exist or has been disabled.</p>
        </main>
      )
    }

    if (status === 410) {
      return (
        <main style={{ textAlign: 'center', marginTop: '64px' }}>
          <h1>Link expired</h1>
          <p>This short link has expired and can no longer be accessed.</p>
        </main>
      )
    }

    if (status === 429) {
      return (
        <main style={{ textAlign: 'center', marginTop: '64px' }}>
          <h1>Too many requests</h1>
          <p>You are being rate-limited. Please wait a moment and try again.</p>
        </main>
      )
    }

    return (
      <main style={{ textAlign: 'center', marginTop: '64px' }}>
        <h1>Something went wrong</h1>
        <p>{(error as unknown as ApiError)?.message ?? 'Unable to load link preview.'}</p>
      </main>
    )
  }

  if (!preview) return null

  return (
    <main style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginTop: '64px' }}>
      <h1>Link Preview</h1>
      <p>Inspect where this short link goes before you visit it.</p>

      <dl style={{ marginTop: '24px', textAlign: 'left' }}>
        <dt>Short code</dt>
        <dd>
          <code>{preview.code}</code>
        </dd>

        <dt>Destination</dt>
        <dd>
          {preview.is_password_protected ? (
            <em>Hidden — this link is password-protected.</em>
          ) : (
            <span style={{ wordBreak: 'break-all' }}>{preview.destination_url}</span>
          )}
        </dd>

        <dt>Password protected</dt>
        <dd>{preview.is_password_protected ? 'Yes' : 'No'}</dd>

        <dt>Created at</dt>
        <dd>{formatDate(preview.created_at)}</dd>
      </dl>

      <div style={{ display: 'flex', gap: '12px', marginTop: '24px' }}>
        {preview.is_password_protected ? (
          <RouterLink to={`/app/unlock/${preview.code}`}>
            Unlock and visit →
          </RouterLink>
        ) : (
          <a href={`/${preview.code}`}>
            Visit link (counts as a click) →
          </a>
        )}
      </div>
    </main>
  )
}
