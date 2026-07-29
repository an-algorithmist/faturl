/**
 * LinkFormPage.tsx
 * Route          : /links/:code/edit (edit only)
 * Responsibility : Renders LinkForm pre-populated for editing; navigates on success
 * API calls      : useLink, useUpdateLink
 * Auth required  : Yes
 */

import toast from 'react-hot-toast'
import { Link as RouterLink, Navigate, useNavigate, useParams } from 'react-router-dom'
import { useLink, useUpdateLink } from '../../hooks/useLinks'
import { type UpdateLinkDto, type ApiError } from '../../types'
import LoadingSpinner from '../../components/common/LoadingSpinner'
import ErrorMessage from '../../components/common/ErrorMessage'
import LinkForm from '../../components/links/LinkForm'
import Card, { CardHeader, CardTitle } from '../../components/ui/Card'

export default function LinkFormPage() {
  const { code } = useParams<{ code: string }>()
  const navigate = useNavigate()

  // This page is edit-only; redirect if no code
  if (!code) return <Navigate to="/app" replace />

  const {
    data: existingLink,
    isLoading: isLinkLoading,
    isError: isLinkError,
    error: linkError,
  } = useLink(code)

  const updateMutation = useUpdateLink()

  if (isLinkLoading) return <LoadingSpinner />
  if (isLinkError) {
    return <ErrorMessage message={(linkError as unknown as ApiError)?.message} />
  }

  const handleSubmit = (dto: UpdateLinkDto) => {
    updateMutation.mutate(
      { code, dto },
      {
        onSuccess: () => {
          toast.success('Link updated')
          navigate(`/app/links/${code}`)
        },
        onError: () => toast.error('Failed to update link'),
      },
    )
  }

  return (
    <main>
      <div className="mb-4">
        <RouterLink
          to={`/app/links/${code}`}
          className="btn-ghost text-sm inline-flex items-center gap-1"
        >
          ← Back
        </RouterLink>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Edit Link</CardTitle>
        </CardHeader>
        <div>
          <LinkForm
            key={code}
            initialValues={
              existingLink
                ? {
                    long_url: existingLink.long_url,
                    expires_at: existingLink.expires_at,
                    max_clicks: existingLink.max_clicks,
                    is_active: existingLink.is_active,
                    tags: existingLink.tags,
                  }
                : undefined
            }
            isPasswordProtected={existingLink?.is_password_protected ?? false}
            onSubmit={(dto) => handleSubmit(dto as UpdateLinkDto)}
            isSubmitting={updateMutation.isPending}
            submitError={updateMutation.isError ? (updateMutation.error as unknown as ApiError) : null}
          />
        </div>
      </Card>
    </main>
  )
}
