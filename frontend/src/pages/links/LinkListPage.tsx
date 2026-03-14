import { useState } from 'react'
import { toast } from 'sonner'
import { Link as RouterLink, useSearchParams } from 'react-router-dom'
import { Plus, Trash2, Search, Tag } from 'lucide-react'
import { useLinks, useDeleteLink } from '../../hooks/useLinks'
import { useBatchClickCounts } from '../../hooks/useAnalytics'
import { LinkStatus, SortField, SortOrder } from '../../types'
import type { LinkListParams } from '../../types'
import LoadingSpinner from '../../components/common/LoadingSpinner'
import ErrorMessage from '../../components/common/ErrorMessage'
import EmptyState from '../../components/common/EmptyState'
import LinkList from '../../components/links/LinkList'
import Button from '../../components/ui/Button'
import Input from '../../components/ui/Input'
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
      if (key !== 'page') next.set('page', '1')
      return next
    })
  }

  const handleDelete = (code: string) => {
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
    <div className="flex flex-col gap-5 animate-fade-up">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-base font-semibold tracking-tight">My Links</h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
            {pagination.total_items.toLocaleString()} link{pagination.total_items !== 1 ? 's' : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <RouterLink to="/app/links/bin" style={{ textDecoration: 'none' }}>
            <Button variant="ghost" size="sm" className="gap-1.5">
              <Trash2 size={13} />
              Bin
            </Button>
          </RouterLink>
          <RouterLink to="/app/links/new" style={{ textDecoration: 'none' }}>
            <Button variant="primary" size="sm" className="gap-1.5">
              <Plus size={13} />
              New link
            </Button>
          </RouterLink>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <div className="flex-1 min-w-[180px]">
          <Input
            type="search"
            placeholder="Search by URL or code…"
            value={params.q ?? ''}
            onChange={(e) => updateParam('q', e.target.value || undefined)}
            aria-label="Search links"
            leftIcon={<Search size={13} />}
          />
        </div>
        <div className="min-w-[140px]">
          <Input
            type="text"
            placeholder="Filter by tag"
            value={params.tag ?? ''}
            onChange={(e) => updateParam('tag', e.target.value || undefined)}
            aria-label="Filter by tag"
            leftIcon={<Tag size={13} />}
          />
        </div>
        <div className="min-w-[120px]">
          <Select
            value={params.status}
            onChange={(e) => updateParam('status', e.target.value)}
            aria-label="Filter by status"
          >
            <option value={LinkStatus.Active}>Active</option>
            <option value={LinkStatus.Disabled}>Disabled</option>
            <option value={LinkStatus.Expired}>Expired</option>
            <option value={LinkStatus.All}>All</option>
          </Select>
        </div>
        <div className="min-w-[160px]">
          <Select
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
          </Select>
        </div>
      </div>

      {links.length === 0 ? (
        <EmptyState
          message="No links found"
          description={params.q ? `No results for "${params.q}"` : 'Create your first short link to get started.'}
          action={
            <RouterLink to="/app/links/new" style={{ textDecoration: 'none' }}>
              <Button variant="primary" size="sm" className="gap-1.5">
                <Plus size={13} />
                New link
              </Button>
            </RouterLink>
          }
        />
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
                  disabled={pagination.page <= 1}
                  onClick={() => updateParam('page', String(pagination.page - 1))}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pagination.page >= pagination.total_pages}
                  onClick={() => updateParam('page', String(pagination.page + 1))}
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
