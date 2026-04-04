/**
 * HomePage.tsx
 * Route          : /app
 * Responsibility : Home page for authenticated users — create a new short link
 * API calls      : useCreateLink
 * Auth required  : Yes
 */

import toast from 'react-hot-toast'
import { useNavigate } from 'react-router-dom'
import { useCreateLink } from '../hooks/useLinks'
import type { ApiError, CreateLinkDto } from '../types'
import LinkForm from '../components/links/LinkForm'

export default function HomePage() {
  const navigate = useNavigate()
  const createMutation = useCreateLink()

  const handleSubmit = (dto: CreateLinkDto) => {
    createMutation.mutate(dto, {
      onSuccess: (createdLink) => {
        toast.success(`Short link created: ${createdLink.code}`)
        navigate('/app/links')
      },
      onError: () => {
        toast.error('Failed to create link')
      },
    })
  }

  return (
    <main className="flex flex-col items-center py-4">
      <section aria-label="Create new short link" className="w-full max-w-lg">
        <div className="mb-6 text-center">
          <h1 className="text-2xl font-bold tracking-tight">Create Link</h1>
          <p className="mt-1 text-sm text-[rgb(var(--color-text-muted))]">
            Shorten any URL and share it instantly.
          </p>
        </div>

        <div className="rounded-xl border bg-[rgb(var(--color-surface))] p-6">
          <LinkForm
            onSubmit={(dto) => handleSubmit(dto as CreateLinkDto)}
            isSubmitting={createMutation.isPending}
            submitError={createMutation.isError ? (createMutation.error as unknown as ApiError) : null}
          />
        </div>
      </section>
    </main>
  )
}
