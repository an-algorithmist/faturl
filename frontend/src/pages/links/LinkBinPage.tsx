/**
 * LinkBinPage.tsx
 * Route          : /links/bin
 * Responsibility : Displays soft-deleted links; supports restore, permanent delete, and empty bin
 * API calls      : useLinks (status=deleted), useRestoreLink, usePermanentDeleteLink, useEmptyBin
 * Auth required  : Yes
 */

import { useState } from 'react'
import toast from 'react-hot-toast'
import { Link as RouterLink, useSearchParams } from 'react-router-dom'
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
    if (
      !window.confirm(
        'Permanently delete all links in the bin? This cannot be undone.',
      )
    ) {
      return
    }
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
    <main>
      <header style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '16px' }}>
        <h1>Recycle Bin</h1>
        <div style={{ display: 'flex', gap: '8px' }}>
          <RouterLink to="/app/links">← My Links</RouterLink>
          <button
            type="button"
            onClick={handleEmptyBin}
            disabled={emptyBinMutation.isPending || links.length === 0}
          >
            {emptyBinMutation.isPending ? 'Emptying…' : 'Empty Bin'}
          </button>
        </div>
      </header>

      <p>
        Links in the bin are auto-purged 7 days after deletion. Restore a link to make it active
        again.
      </p>

      {emptyBinMutation.isError && (
        <p role="alert">
          Failed to empty bin: {(emptyBinMutation.error as unknown as ApiError)?.message}
        </p>
      )}

      {links.length === 0 ? (
        <EmptyState message="The bin is empty." />
      ) : (
        <>
          <LinkBinList
            items={links}
            onRestore={handleRestore}
            onPermanentDelete={handlePermanentDelete}
            pendingCode={pendingCode}
          />
          <nav
            style={{ display: 'flex', gap: '8px', alignItems: 'center', marginTop: '16px' }}
            aria-label="Pagination"
          >
            <button
              type="button"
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
            </button>
            <span>
              Page {pagination.page} of {pagination.total_pages} ({pagination.total_items} total)
            </span>
            <button
              type="button"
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
            </button>
          </nav>
        </>
      )}
    </main>
  )
}
