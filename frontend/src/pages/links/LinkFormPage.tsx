/**
 * LinkFormPage.tsx
 * Route          : /links/new (create) | /links/:code/edit (edit)
 * Responsibility : Renders LinkForm pre-populated for edit or empty for create; navigates on success
 * API calls      : useLink (edit only), useCreateLink, useUpdateLink
 * Auth required  : Yes
 */

import toast from 'react-hot-toast'
import { useNavigate, useParams } from 'react-router-dom'
import { useLink, useCreateLink, useUpdateLink } from '../../hooks/useLinks'
import { type CreateLinkDto, type UpdateLinkDto, type ApiError } from '../../types'
import LoadingSpinner from '../../components/common/LoadingSpinner'
import ErrorMessage from '../../components/common/ErrorMessage'
import LinkForm from '../../components/links/LinkForm'

export default function LinkFormPage() {
  const { code } = useParams<{ code?: string }>()
  const isEditMode = !!code
  const navigate = useNavigate()

  const {
    data: existingLink,
    isLoading: isLinkLoading,
    isError: isLinkError,
    error: linkError,
  } = useLink(code ?? '')

  const createMutation = useCreateLink()
  const updateMutation = useUpdateLink()

  // In edit mode, block render until the link is loaded
  if (isEditMode && isLinkLoading) return <LoadingSpinner />
  if (isEditMode && isLinkError) {
    return <ErrorMessage message={(linkError as unknown as ApiError)?.message} />
  }

  const handleSubmit = (dto: CreateLinkDto | UpdateLinkDto) => {
    if (isEditMode && code) {
      updateMutation.mutate(
        { code, dto: dto as UpdateLinkDto },
        {
          onSuccess: () => {
            toast.success('Link updated')
            navigate(`/app/links/${code}`)
          },
          onError: () => toast.error('Failed to update link'),
        },
      )
    } else {
      createMutation.mutate(dto as CreateLinkDto, {
        onSuccess: (created) => {
          toast.success('Link created')
          navigate(`/app/links/${created.code}`)
        },
        onError: () => toast.error('Failed to create link'),
      })
    }
  }

  const activeMutation = isEditMode ? updateMutation : createMutation

  return (
    <main>
      <h1>{isEditMode ? 'Edit Link' : 'Create New Link'}</h1>
      <LinkForm
        initialValues={
          isEditMode && existingLink
            ? {
                long_url: existingLink.long_url,
                expires_at: existingLink.expires_at,
                max_clicks: existingLink.max_clicks,
                is_active: existingLink.is_active,
                tags: existingLink.tags,
              }
            : undefined
        }
        isPasswordProtected={isEditMode ? (existingLink?.is_password_protected ?? false) : false}
        onSubmit={handleSubmit}
        isSubmitting={activeMutation.isPending}
        submitError={activeMutation.isError ? (activeMutation.error as unknown as ApiError) : null}
      />
    </main>
  )
}
