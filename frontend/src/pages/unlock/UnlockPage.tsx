/**
 * UnlockPage.tsx
 * Route          : /app/unlock/:code
 * Responsibility : Password gate for password-protected short links; on success redirects browser
 * API calls      : usePreview, useUnlockLink
 * Auth required  : No (password is the auth mechanism)
 */

import { useParams } from 'react-router-dom'
import { usePreview, useUnlockLink } from '../../hooks/useRedirect'
import { formatDate } from '../../lib/utils'
import type { ApiError } from '../../types'
import LoadingSpinner from '../../components/common/LoadingSpinner'
import UnlockForm from '../../components/unlock/UnlockForm'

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
          // External navigation to destination URL — intentional, not React Router
          window.location.href = redirect_url
        },
      },
    )
  }

  const unlockErrorCode =
    unlockMutation.isError
      ? ((unlockMutation.error as unknown as ApiError)?.statusCode ?? null)
      : null

  // Resolve terminal error states from the preview call before rendering the form
  if (!isPreviewLoading && previewError) {
    const status = (previewError as unknown as ApiError)?.statusCode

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

    // Rate-limited before the form could even render
    if (status === 429) {
      return (
        <main style={{ textAlign: 'center', marginTop: '64px' }}>
          <h1>Too many requests</h1>
          <p>You are being rate-limited. Please wait a moment and try again.</p>
        </main>
      )
    }
  }

  // Defensive: someone navigated directly to /app/unlock/:code for a non-password-protected link.
  // This cannot happen via normal flow (redirect-service only sends here for password-protected
  // links), but guard against direct URL access or stale bookmarks.
  if (!isPreviewLoading && preview && !preview.is_password_protected) {
    return (
      <main style={{ textAlign: 'center', marginTop: '64px' }}>
        <h1>No password required</h1>
        <p>This link is not password-protected.</p>
        <a href={`/${safeCode}`}>Visit link →</a>
      </main>
    )
  }

  return (
    <main style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginTop: '64px' }}>
      <h1>This link is password-protected</h1>

      {isPreviewLoading && <LoadingSpinner />}

      {preview && (
        <p>
          Created {formatDate(preview.created_at)} — enter the password to continue.
        </p>
      )}

      <section style={{ width: '320px', marginTop: '24px' }}>
        <UnlockForm
          onSubmit={handleSubmit}
          isSubmitting={unlockMutation.isPending}
          errorStatusCode={unlockErrorCode}
        />
      </section>
    </main>
  )
}
