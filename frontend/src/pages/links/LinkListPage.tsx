/**
 * LinkListPage.tsx
 * Route          : /app/links
 * Responsibility : My Links page — links list with filters and pagination
 * API calls      : useLinks, useDeleteLink, useBatchClickCounts
 * Auth required  : Yes
 */

import { useState } from 'react'
import toast from 'react-hot-toast'
import { useSearchParams } from 'react-router-dom'
import { useLinks, useDeleteLink } from '../../hooks/useLinks'
import { useBatchClickCounts } from '../../hooks/useAnalytics'
import { LinkStatus, SortField, SortOrder } from '../../types'
import type { LinkListParams } from '../../types'
import LoadingSpinner from '../../components/common/LoadingSpinner'
import ErrorMessage from '../../components/common/ErrorMessage'
import LinkList from '../../components/links/LinkList'
import Input from '../../components/ui/Input'
import Button from '../../components/ui/Button'
import Select from '../../components/ui/Select'

export default function LinkListPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [pendingDeleteCode, setPendingDeleteCode] = useState<string | null>(null)

  const params: LinkListParams = {
    q: searchParams.get('q') ?? undefined,
    tag: searchParams.get('tag') ?? undefined,
    status: (searchParams.get('status') as LinkStatus | null) ?? LinkStatus.Active,
    page: Number(searchParams.get('page') ?? '1'),
    size: Number(searchParams.get('size') ?? '20'),
    sort: (searchParams.get('sort') as SortField | null) ?? SortField.CreatedAt,
    order: (searchParams.get('order') as SortOrder | null) ?? SortOrder.Desc,
  }

  const { data, isLoading, isError, error } = useLinks(params)
  const deleteMutation = useDeleteLink()

  // Parallel analytics call — fires after the links list resolves; failures are silent
  const codes = (data?.data ?? []).map((l) => l.code)
  const { data: clickCountsData } = useBatchClickCounts(codes)
  const clickCounts = clickCountsData?.click_counts ?? {}

  const updateParam = (key: string, value: string | undefined) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      if (value) {
        next.set(key, value)
      } else {
        next.delete(key)
      }
      if (key !== 'page') {
        next.set('page', '1')
      }
      return next
    })
  }

  const handleDelete = (code: string) => {
    if (!window.confirm(`Move link ${code} to the bin?`)) return
    setPendingDeleteCode(code)
    deleteMutation.mutate(code, {
      onSuccess: () => toast.success(`Link ${code} moved to bin`),
      onError: () => toast.error('Failed to delete link'),
      onSettled: () => setPendingDeleteCode(null),
    })
  }

  if (isLoading) return <LoadingSpinner />
  if (isError) return <ErrorMessage message={(error as { message?: string })?.message} />

  const { data: links, pagination } = data ?? {
    data: [],
    pagination: { page: 1, total_pages: 1, total_items: 0, size: 20 },
  }

  return (
    <main>
      <section aria-label="Your links">
        <div className="mb-6 space-y-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">My Links</h1>
            {pagination.total_items > 0 && (
              <p className="text-sm text-[rgb(var(--color-text-muted))]">
                {pagination.total_items} link{pagination.total_items !== 1 ? 's' : ''}
              </p>
            )}
          </div>

          {/* Filters — single row, scroll horizontally on very small screens */}
          <div className="flex flex-nowrap items-center gap-2 overflow-x-auto pb-1">
            <Input
              type="search"
              placeholder="Search by URL or code…"
              value={params.q ?? ''}
              onChange={(e) => updateParam('q', e.target.value || undefined)}
              aria-label="Search links"
              className="h-8 w-48 text-xs"
            />
            <Input
              type="text"
              placeholder="Filter by tag"
              value={params.tag ?? ''}
              onChange={(e) => updateParam('tag', e.target.value || undefined)}
              aria-label="Filter by tag"
              className="h-8 w-32 text-xs"
            />
            <Select
              value={params.status}
              onChange={(e) => updateParam('status', e.target.value)}
              aria-label="Filter by status"
              className="text-xs"
            >
              <option value={LinkStatus.Active}>Active</option>
              <option value={LinkStatus.Disabled}>Disabled</option>
              <option value={LinkStatus.Expired}>Expired</option>
              <option value={LinkStatus.All}>All</option>
            </Select>
            <Select
              value={`${params.sort}:${params.order}`}
              onChange={(e) => {
                const [sort, order] = e.target.value.split(':')
                updateParam('sort', sort)
                updateParam('order', order)
              }}
              aria-label="Sort"
              className="text-xs"
            >
              <option value="created_at:desc">Newest first</option>
              <option value="created_at:asc">Oldest first</option>
              <option value="updated_at:desc">Recently updated</option>
            </Select>
          </div>
        </div>

        {links.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed py-14 text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-[rgb(var(--color-surface))]">
              <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="text-[rgb(var(--color-text-muted))]" aria-hidden="true">
                <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/>
                <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>
              </svg>
            </div>
            <p className="font-medium text-[rgb(var(--color-text-muted))]">No links yet</p>
            <p className="mt-1 text-sm text-[rgb(var(--color-text-muted))]">
              Create a short link from the Home page
            </p>
          </div>
        ) : (
          <>
            <LinkList
              items={links}
              clickCounts={clickCounts}
              onDelete={handleDelete}
              pendingDeleteCode={pendingDeleteCode}
            />
            {pagination.total_pages > 1 && (
              <nav
                className="flex items-center justify-between gap-4 mt-6"
                aria-label="Pagination"
              >
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pagination.page <= 1}
                  onClick={() => updateParam('page', String(pagination.page - 1))}
                >
                  ← Previous
                </Button>
                <span className="text-sm text-[rgb(var(--color-text-muted))]">
                  Page {pagination.page} of {pagination.total_pages}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pagination.page >= pagination.total_pages}
                  onClick={() => updateParam('page', String(pagination.page + 1))}
                >
                  Next →
                </Button>
              </nav>
            )}
          </>
        )}
      </section>
    </main>
  )
}
