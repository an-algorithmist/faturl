import { useState } from 'react'
import { toast } from 'sonner'
import { Link as RouterLink, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Trash2 } from 'lucide-react'
import {
  useLinks,
  useRestoreLink,
  usePermanentDeleteLink,
  useEmptyBin,
} from '../../hooks/useLinks'
import { LinkStatus, SortField, SortOrder } from '../../types'
import type { ApiError } from '../../types'
import LoadingSpinner from '../../components/common/LoadingSpinner'
import ErrorMessage from '../../components/common/ErrorMessage'
import EmptyState from '../../components/common/EmptyState'
import LinkBinList from '../../components/links/LinkBinList'
import Button from '../../components/ui/Button'

export default function LinkBinPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [pendingCode, setPendingCode] = useState<string | null>(null)

  const page = Number(searchParams.get('page') ?? '1')

  const { data, isLoading, isError, error } = useLinks({
    status: LinkStatus.Deleted,
    page,
    size: 20,
    sort: SortField.CreatedAt,
    order: SortOrder.Desc,
  })

  const restoreMutation = useRestoreLink()
  const permanentDeleteMutation = usePermanentDeleteLink()
  const emptyBinMutation = useEmptyBin()

  const handleRestore = (code: string) => {
    setPendingCode(code)
    restoreMutation.mutate(code, {
      onSuccess: () => toast.success(`Link ${code} restored`),
      onError: () => toast.error('Failed to restore link'),
      onSettled: () => setPendingCode(null),
    })
  }

  const handlePermanentDelete = (code: string) => {
    setPendingCode(code)
    permanentDeleteMutation.mutate(code, {
      onSuccess: () => toast.success(`Link ${code} permanently deleted`),
      onError: () => toast.error('Failed to delete link'),
      onSettled: () => setPendingCode(null),
    })
  }

  const handleEmptyBin = () => {
    if (!window.confirm('Permanently delete all links in the bin? This cannot be undone.')) return
    emptyBinMutation.mutate(undefined, {
      onSuccess: () => toast.success('Bin emptied'),
      onError: () => toast.error('Failed to empty bin'),
    })
  }

  if (isLoading) return <LoadingSpinner />
  if (isError) return <ErrorMessage message={(error as unknown as ApiError)?.message} />

  const { data: links, pagination } = data ?? {
    data: [],
    pagination: { page: 1, total_pages: 1, total_items: 0, size: 20 },
  }

  return (
    <div className="flex flex-col gap-5 animate-fade-up">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <RouterLink to="/app/links" style={{ textDecoration: 'none' }}>
            <Button variant="ghost" size="icon" aria-label="Back to My Links">
              <ArrowLeft size={15} />
            </Button>
          </RouterLink>
          <div>
            <h1 className="text-base font-semibold tracking-tight">Recycle Bin</h1>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              Links auto-purge 7 days after deletion
            </p>
          </div>
        </div>

        <Button
          variant="destructive"
          size="sm"
          onClick={handleEmptyBin}
          loading={emptyBinMutation.isPending}
          disabled={emptyBinMutation.isPending || links.length === 0}
          className="gap-1.5"
        >
          <Trash2 size={13} />
          Empty Bin
        </Button>
      </div>

      {emptyBinMutation.isError && (
        <ErrorMessage
          message={(emptyBinMutation.error as unknown as ApiError)?.message ?? 'Failed to empty bin'}
        />
      )}

      {links.length === 0 ? (
        <EmptyState
          message="Bin is empty"
          description="Deleted links will appear here for 7 days before being permanently removed."
          icon={<Trash2 size={18} />}
        />
      ) : (
        <>
          <LinkBinList
            items={links}
            onRestore={handleRestore}
            onPermanentDelete={handlePermanentDelete}
            pendingCode={pendingCode}
          />
          {pagination.total_pages > 1 && (
            <nav
              className="flex items-center justify-between pt-2"
              style={{ borderTop: '1px solid var(--border)' }}
              aria-label="Pagination"
            >
              <p className="text-xs" style={{ color: 'var(--text-subtle)' }}>
                Page {pagination.page} of {pagination.total_pages}
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() =>
                    setSearchParams((prev) => {
                      const next = new URLSearchParams(prev)
                      next.set('page', String(page - 1))
                      return next
                    })
                  }
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pagination.page >= pagination.total_pages}
                  onClick={() =>
                    setSearchParams((prev) => {
                      const next = new URLSearchParams(prev)
                      next.set('page', String(page + 1))
                      return next
                    })
                  }
                >
                  Next
                </Button>
              </div>
            </nav>
          )}
        </>
      )}
    </div>
  )
}
