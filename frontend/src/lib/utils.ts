import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"
import { QueryClient } from '@tanstack/react-query'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

// ─── Shared React Query client ─────────────────────────────────────────────────
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
    },
  },
})

// ─── Date helpers ──────────────────────────────────────────────────────────────

/** Format an ISO date string to a human-readable format */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(iso))
}

// ─── URL helpers ───────────────────────────────────────────────────────────────

/** Truncate a URL for display */
export function truncateUrl(url: string, maxLen = 60): string {
  if (url.length <= maxLen) return url
  return url.slice(0, maxLen) + '…'
}

// ─── datetime-local helpers ────────────────────────────────────────────────────

/** Convert an ISO string (or undefined) to a value suitable for datetime-local inputs */
export function toDatetimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  // datetime-local wants YYYY-MM-DDTHH:MM
  return d.toISOString().slice(0, 16)
}

/** Convert a datetime-local input value back to an ISO string (or undefined) */
export function fromDatetimeLocalValue(value: string): string | undefined {
  if (!value) return undefined
  return new Date(value).toISOString()
}

