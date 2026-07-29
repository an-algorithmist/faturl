/**
 * LinkForm.tsx
 * Responsibility : Controlled form for creating and editing links — no API calls
 * Props          : initialValues, isPasswordProtected (edit mode only), onSubmit, isSubmitting, submitError
 * Dependencies   : types, lib/utils, ui components
 */

import { useState, type FormEvent } from 'react'
import type { ApiError, CreateLinkDto, UpdateLinkDto } from '../../types'
import Input from '../ui/Input'
import Button from '../ui/Button'
import DateTimePicker from '../ui/DateTimePicker'

interface LinkFormProps {
  /** Pre-populate fields in edit mode. Omit for create mode. */
  initialValues?: Partial<CreateLinkDto>
  /** Pass true in edit mode when the link already has a password set */
  isPasswordProtected?: boolean
  onSubmit: (dto: CreateLinkDto | UpdateLinkDto) => void
  isSubmitting: boolean
  submitError?: ApiError | null
}

interface FormState {
  long_url: string
  expires_at: Date | null
  max_clicks: string
  password: string
  remove_password: boolean
  is_active: boolean
  tags: string
}

const toFormState = (initial: Partial<CreateLinkDto> | undefined): FormState => ({
  long_url: initial?.long_url ?? '',
  expires_at: initial?.expires_at ? new Date(initial.expires_at) : null,
  max_clicks: initial?.max_clicks != null ? String(initial.max_clicks) : '',
  password: '',
  remove_password: false,
  is_active: initial?.is_active ?? true,
  tags: (initial?.tags ?? []).join(', '),
})

export default function LinkForm({
  initialValues,
  isPasswordProtected = false,
  onSubmit,
  isSubmitting,
  submitError,
}: LinkFormProps) {
  const isEditMode = initialValues !== undefined
  const [form, setForm] = useState<FormState>(() => toFormState(initialValues))
  const [validationErrors, setValidationErrors] = useState<Partial<Record<keyof FormState, string>>>({})

  const set = (field: keyof FormState, value: string | boolean | Date | null) =>
    setForm((prev) => ({ ...prev, [field]: value }))

  const validate = (): boolean => {
    const errs: Partial<Record<keyof FormState, string>> = {}
    if (!isEditMode && !form.long_url.trim()) {
      errs.long_url = 'Destination URL is required.'
    }
    if (form.long_url.trim()) {
      try {
        const url = new URL(form.long_url.trim())
        if (!['http:', 'https:'].includes(url.protocol) || !url.hostname) {
          errs.long_url = 'Must be a valid HTTP or HTTPS URL.'
        }
      } catch {
        errs.long_url = 'Must be a valid HTTP or HTTPS URL.'
      }
    }
    if (
      form.max_clicks !== '' &&
      (!Number.isInteger(Number(form.max_clicks)) || Number(form.max_clicks) < 1)
    ) {
      errs.max_clicks = 'Must be a positive integer.'
    }
    if (form.expires_at) {
      if (!isEditMode && form.expires_at <= new Date()) {
        errs.expires_at = 'Expiry must be in the future.'
      }
    }
    const parsedTags = form.tags.split(',').map((t) => t.trim()).filter(Boolean)
    if (parsedTags.length > 10) {
      errs.tags = 'Maximum 10 tags allowed.'
    } else if (parsedTags.some((t) => t.length > 50)) {
      errs.tags = 'Each tag must be 50 characters or less.'
    }
    setValidationErrors(errs)
    return Object.keys(errs).length === 0
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!validate()) return

    const tags = form.tags.split(',').map((t) => t.trim()).filter(Boolean)
    const expiresIso = form.expires_at ? form.expires_at.toISOString() : undefined

    if (isEditMode) {
      const dto: UpdateLinkDto = {}
      if (form.long_url.trim()) dto.long_url = form.long_url.trim()
      dto.expires_at = expiresIso ?? null
      dto.max_clicks = form.max_clicks !== '' ? Number(form.max_clicks) : null
      dto.is_active = form.is_active
      dto.tags = tags
      if (form.remove_password) {
        dto.password = null
      } else if (form.password) {
        dto.password = form.password
      }
      onSubmit(dto)
    } else {
      const dto: CreateLinkDto = {
        long_url: form.long_url.trim(),
        is_active: form.is_active,
        tags,
      }
      if (expiresIso) dto.expires_at = expiresIso
      if (form.max_clicks !== '') dto.max_clicks = Number(form.max_clicks)
      if (form.password) dto.password = form.password
      onSubmit(dto)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5">
      {/* Destination URL */}
      <div className="space-y-1.5">
        <label htmlFor="long_url" className="text-xs font-medium text-[rgb(var(--color-text-muted))]">
          Destination URL{' '}
          {!isEditMode && (
            <span className="text-[rgb(var(--color-danger))]" aria-hidden="true">
              *
            </span>
          )}
        </label>
        <Input
          id="long_url"
          type="url"
          value={form.long_url}
          onChange={(e) => set('long_url', e.target.value)}
          placeholder="https://example.com/very/long/path"
          disabled={isSubmitting}
          aria-invalid={!!validationErrors.long_url}
        />
        {validationErrors.long_url && (
          <p role="alert" className="text-xs text-[rgb(var(--color-danger))]">
            {validationErrors.long_url}
          </p>
        )}
      </div>

      {/* Optional fields */}
      <div className="grid grid-cols-1 gap-4">
        {/* Expiry — DateTimePicker */}
        <div className="space-y-1.5">
          <label htmlFor="expires_at" className="text-xs font-medium text-[rgb(var(--color-text-muted))]">
            Expires at (optional)
          </label>
          <DateTimePicker
            id="expires_at"
            value={form.expires_at}
            onChange={(date) => set('expires_at', date)}
            placeholder="No expiry"
            disabled={isSubmitting}
            minDate={isEditMode ? undefined : new Date()}
            aria-invalid={!!validationErrors.expires_at}
          />
          {validationErrors.expires_at && (
            <p role="alert" className="text-xs text-[rgb(var(--color-danger))]">
              {validationErrors.expires_at}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="max_clicks" className="text-xs font-medium text-[rgb(var(--color-text-muted))]">
            Max clicks (optional)
          </label>
          <Input
            id="max_clicks"
            type="number"
            min={1}
            step={1}
            value={form.max_clicks}
            onChange={(e) => set('max_clicks', e.target.value)}
            placeholder="Unlimited"
            disabled={isSubmitting}
            aria-invalid={!!validationErrors.max_clicks}
          />
          {validationErrors.max_clicks && (
            <p role="alert" className="text-xs text-[rgb(var(--color-danger))]">
              {validationErrors.max_clicks}
            </p>
          )}
        </div>
      </div>

      {/* Password */}
      <div className="space-y-1.5">
        <label htmlFor="password" className="text-xs font-medium text-[rgb(var(--color-text-muted))]">
          {isEditMode ? 'New password (leave blank to keep current)' : 'Password (optional)'}
        </label>
        <Input
          id="password"
          type="password"
          value={form.password}
          onChange={(e) => set('password', e.target.value)}
          placeholder={isPasswordProtected ? 'Enter new password to change' : 'Protect with a password'}
          disabled={isSubmitting || form.remove_password}
        />
      </div>

      {isEditMode && isPasswordProtected && (
        <label className="flex items-center gap-2 text-sm cursor-pointer select-none">
          <input
            type="checkbox"
            checked={form.remove_password}
            onChange={(e) => {
              set('remove_password', e.target.checked)
              if (e.target.checked) set('password', '')
            }}
            disabled={isSubmitting}
            className="h-4 w-4 rounded border accent-[rgb(var(--color-primary))]"
          />
          Remove password protection
        </label>
      )}

      {/* Tags */}
      <div className="space-y-1.5">
        <label htmlFor="tags" className="text-xs font-medium text-[rgb(var(--color-text-muted))]">
          Tags (comma-separated, optional)
        </label>
        <Input
          id="tags"
          type="text"
          value={form.tags}
          onChange={(e) => set('tags', e.target.value)}
          placeholder="marketing, q1-campaign"
          disabled={isSubmitting}
          aria-invalid={!!validationErrors.tags}
        />
        {validationErrors.tags && (
          <p role="alert" className="text-xs text-[rgb(var(--color-danger))]">
            {validationErrors.tags}
          </p>
        )}
      </div>

      {/* Active toggle */}
      <label className="flex items-center gap-2 text-sm cursor-pointer select-none">
        <input
          type="checkbox"
          checked={form.is_active}
          onChange={(e) => set('is_active', e.target.checked)}
          disabled={isSubmitting}
          className="h-4 w-4 rounded border accent-[rgb(var(--color-primary))]"
        />
        Active
      </label>

      {/* Submit error */}
      {submitError && (
        <div
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 dark:border-red-900 dark:bg-red-950"
          role="alert"
        >
          <p className="text-sm text-red-700 dark:text-red-400">
            {submitError.statusCode === 409 &&
            (submitError as ApiError & { existing_code?: string }).existing_code
              ? `This URL is already shortened as ${(submitError as ApiError & { existing_code?: string }).existing_code}.`
              : submitError.statusCode === 409 &&
                  (submitError as ApiError & { current_click_count?: number }).current_click_count != null
                ? `Cannot set max clicks below the current count (${(submitError as ApiError & { current_click_count?: number }).current_click_count}).`
                : submitError.message}
            {submitError.errors &&
              Object.entries(submitError.errors).map(([field, msgs]) => (
                <span key={field}>
                  {' '}
                  {field}: {msgs.join(', ')}
                </span>
              ))}
          </p>
        </div>
      )}

      <Button
        type="submit"
        variant="primary"
        size="lg"
        disabled={isSubmitting}
        className="self-end"
      >
        {isSubmitting ? 'Saving…' : isEditMode ? 'Save changes' : 'Shorten URL'}
      </Button>
    </form>
  )
}
