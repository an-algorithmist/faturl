import { toast } from 'sonner'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { useLink, useCreateLink, useUpdateLink } from '../../hooks/useLinks'
import { type CreateLinkDto, type UpdateLinkDto, type ApiError } from '../../types'
import LoadingSpinner from '../../components/common/LoadingSpinner'
import ErrorMessage from '../../components/common/ErrorMessage'
import LinkForm from '../../components/links/LinkForm'
import Button from '../../components/ui/Button'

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
    <div className="flex flex-col gap-5 animate-fade-up">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" onClick={() => navigate(-1)} aria-label="Go back">
          <ArrowLeft size={15} />
        </Button>
        <div>
          <h1 className="text-base font-semibold tracking-tight">
            {isEditMode ? 'Edit Link' : 'Create New Link'}
          </h1>
          {isEditMode && code && (
            <p className="text-xs mt-0.5 font-mono" style={{ color: 'var(--text-muted)' }}>
              {code}
            </p>
          )}
        </div>
      </div>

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
    </div>
  )
}
