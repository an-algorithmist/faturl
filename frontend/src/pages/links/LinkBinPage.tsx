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
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between mb-6">
        <h1 className="text-2xl font-bold tracking-tight">Recycle Bin</h1>
        <div className="flex gap-2">
          <RouterLink to="/app/links" className="btn-ghost">
            ← My Links
          </RouterLink>
          <button
            type="button"
            onClick={handleEmptyBin}
            disabled={emptyBinMutation.isPending || links.length === 0}
            className="btn-danger"
          >
            {emptyBinMutation.isPending ? 'Emptying…' : 'Empty Bin'}
          </button>
        </div>
      </header>

      <p className="text-sm text-[rgb(var(--color-text-muted))] mb-6">
        Links in the bin are auto-purged 7 days after deletion. Restore a link to make it active
        again.
      </p>

      {emptyBinMutation.isError && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 mb-4 dark:border-red-900 dark:bg-red-950" role="alert">
          <p className="text-sm text-red-700 dark:text-red-400">
            Failed to empty bin: {(emptyBinMutation.error as unknown as ApiError)?.message}
          </p>
        </div>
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
            className="flex items-center justify-between gap-4 mt-6"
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
              className="btn-ghost"
            >
              ← Previous
            </button>
            <span className="text-sm text-[rgb(var(--color-text-muted))]">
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
              className="btn-ghost"
            >
              Next →
            </button>
          </nav>
        </>
      )}
    </main>
  )
}
