/**
 * utils.ts
 * Responsibility : Shared utility functions and the React Query client singleton
 * Pattern used   : Singleton (queryClient)
 * Dependencies   : @tanstack/react-query
 */

import { QueryClient } from '@tanstack/react-query'
import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
    },
  },
})

/**
 * Formats an ISO datetime string to a human-readable local date+time.
 * Returns an em-dash for null/undefined values.
 */
export const formatDate = (iso: string | null | undefined): string => {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/**
 * Converts an ISO datetime string to the format required by <input type="datetime-local">.
 * Returns an empty string for null/undefined values.
 */
export const toDatetimeLocalValue = (iso: string | null | undefined): string => {
  if (!iso) return ''
  return iso.substring(0, 16)
}

/**
 * Converts a datetime-local input value back to a full ISO 8601 string.
 * Returns null for empty strings.
 */
export const fromDatetimeLocalValue = (value: string): string | null => {
  if (!value) return null
  return new Date(value).toISOString()
}

/**
 * Truncates a URL for display purposes, preserving the domain.
 */
export const truncateUrl = (url: string, maxLength = 60): string => {
  if (url.length <= maxLength) return url
  return url.substring(0, maxLength) + '…'
}
