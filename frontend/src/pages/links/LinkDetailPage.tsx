/**
 * LinkDetailPage.tsx
 * Route          : /links/:code
 * Responsibility : Fetches a single link by code and renders its full details
 * API calls      : useLink
 * Auth required  : Yes
 */

import { useParams } from 'react-router-dom'
import { useLink } from '../../hooks/useLinks'
import { useBatchClickCounts } from '../../hooks/useAnalytics'
import LoadingSpinner from '../../components/common/LoadingSpinner'
import ErrorMessage from '../../components/common/ErrorMessage'
import LinkDetail from '../../components/links/LinkDetail'
import type { ApiError } from '../../types'

export default function LinkDetailPage() {
  const { code } = useParams<{ code: string }>()
  const safeCode = code ?? ''
  const { data, isLoading, isError, error } = useLink(safeCode)

  const { data: clickCountsData } = useBatchClickCounts(safeCode ? [safeCode] : [])
  const clickCount = clickCountsData?.click_counts[safeCode]?.total ?? null

  if (isLoading) return <LoadingSpinner />
  if (isError) return <ErrorMessage message={(error as unknown as ApiError)?.message} />
  if (!data) return <ErrorMessage message="Link not found." />

  return (
    <main>
      <h1 className="text-2xl font-bold tracking-tight mb-6">Link Details</h1>
      <LinkDetail item={data} clickCount={clickCount} />
    </main>
  )
}
