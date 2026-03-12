/**
 * clipboard.ts
 * Responsibility : Copy text to clipboard with toast feedback
 * Dependencies   : react-hot-toast
 */

import toast from 'react-hot-toast'

export const copyToClipboard = async (text: string): Promise<void> => {
  try {
    await navigator.clipboard.writeText(text)
    toast.success('Copied to clipboard')
  } catch {
    toast.error('Failed to copy')
  }
}
