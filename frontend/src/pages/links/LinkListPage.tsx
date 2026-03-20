/**
 * LinkListPage.tsx
 * Route          : /links
 * Responsibility : Lists authenticated user's links with search, status filter, and pagination
 * API calls      : useLinks
 * Auth required  : Yes
 */

import { useState } from 'react'
import toast from 'react-hot-toast'
import { Link as RouterLink, useSearchParams } from 'react-router-dom'
import { useLinks, useDeleteLink } from '../../hooks/useLinks'
import { useBatchClickCounts } from '../../hooks/useAnalytics'
import { LinkStatus, SortField, SortOrder } from '../../types'
import type { LinkListParams } from '../../types'
import LoadingSpinner from '../../components/common/LoadingSpinner'
import ErrorMessage from '../../components/common/ErrorMessage'
import EmptyState from '../../components/common/EmptyState'
import LinkList from '../../components/links/LinkList'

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
      // Reset to page 1 only when changing filters or sort — not when paginating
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

  const { data: links, pagination } = data ?? { data: [], pagination: { page: 1, total_pages: 1, total_items: 0, size: 20 } }

  return (
    <main>
      <header style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '16px' }}>
        <h1>My Links</h1>
        <div style={{ display: 'flex', gap: '8px' }}>
          <RouterLink to="/app/links/new">+ New link</RouterLink>
          <RouterLink to="/app/links/bin">Bin</RouterLink>
        </div>
      </header>

      <section style={{ display: 'flex', gap: '8px', marginBottom: '16px', flexWrap: 'wrap' }}>
        <input
          type="search"
          placeholder="Search by URL or code…"
          value={params.q ?? ''}
          onChange={(e) => updateParam('q', e.target.value || undefined)}
          aria-label="Search links"
        />
        <input
          type="text"
          placeholder="Filter by tag"
          value={params.tag ?? ''}
          onChange={(e) => updateParam('tag', e.target.value || undefined)}
          aria-label="Filter by tag"
        />
        <select
          value={params.status}
          onChange={(e) => updateParam('status', e.target.value)}
          aria-label="Filter by status"
        >
          <option value={LinkStatus.Active}>Active</option>
          <option value={LinkStatus.Disabled}>Disabled</option>
          <option value={LinkStatus.Expired}>Expired</option>
          <option value={LinkStatus.All}>All</option>
        </select>
        <select
          value={`${params.sort}:${params.order}`}
          onChange={(e) => {
            const [sort, order] = e.target.value.split(':')
            updateParam('sort', sort)
            updateParam('order', order)
          }}
          aria-label="Sort"
        >
          <option value="created_at:desc">Newest first</option>
          <option value="created_at:asc">Oldest first</option>
          <option value="updated_at:desc">Recently updated</option>
        </select>
      </section>

      {links.length === 0 ? (
        <EmptyState message="No links found. Create your first short link!" />
      ) : (
        <>
          <LinkList
            items={links}
            clickCounts={clickCounts}
            onDelete={handleDelete}
            pendingDeleteCode={pendingDeleteCode}
          />
          <nav
            style={{ display: 'flex', gap: '8px', alignItems: 'center', marginTop: '16px' }}
            aria-label="Pagination"
          >
            <button
              type="button"
              disabled={pagination.page <= 1}
              onClick={() => updateParam('page', String(pagination.page - 1))}
            >
              Previous
            </button>
            <span>
              Page {pagination.page} of {pagination.total_pages} ({pagination.total_items} total)
            </span>
            <button
              type="button"
              disabled={pagination.page >= pagination.total_pages}
              onClick={() => updateParam('page', String(pagination.page + 1))}
            >
              Next
            </button>
          </nav>
        </>
      )}
    </main>
  )
}
