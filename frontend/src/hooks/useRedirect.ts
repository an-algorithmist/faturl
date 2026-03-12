/**
 * useRedirect.ts
 * Responsibility : React Query wrappers for redirect-service public endpoints
 * Pattern used   : Query/Mutation hooks
 * Dependencies   : @tanstack/react-query, api/redirect.api
 */

import { useMutation, useQuery } from '@tanstack/react-query'
import { getPreview, unlockLink } from '../api/redirect.api'
import type { UnlockRequest } from '../types'

/**
 * Fetches public link preview metadata.
 * Used by UnlockPage to show link context (creation date, password-protected status)
 * and to detect if the link has been disabled or expired before prompting for a password.
 */
export const usePreview = (code: string) =>
  useQuery({
    queryKey: ['preview', code],
    queryFn: () => getPreview(code),
    enabled: !!code,
    retry: false,
  })

/**
 * Submits the password for a password-protected short link.
 * On success the caller must handle browser navigation to response.redirect_url.
 */
export const useUnlockLink = (code: string) =>
  useMutation({
    mutationFn: (dto: UnlockRequest) => unlockLink(code, dto),
  })
