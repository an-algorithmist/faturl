/**
 * LinkForm.tsx
 * Responsibility : Controlled form for creating and editing links — no API calls
 * Props          : initialValues, isPasswordProtected (edit mode only), onSubmit, isSubmitting, submitError
 * Dependencies   : types, lib/utils
 */

import { useState, type FormEvent } from 'react'
import type { ApiError, CreateLinkDto, UpdateLinkDto } from '../../types'
import { fromDatetimeLocalValue, toDatetimeLocalValue } from '../../lib/utils'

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
  expires_at: string
  max_clicks: string
  password: string
  remove_password: boolean
  is_active: boolean
  tags: string
}

const toFormState = (
  initial: Partial<CreateLinkDto> | undefined,
): FormState => ({
  long_url: initial?.long_url ?? '',
  expires_at: toDatetimeLocalValue(initial?.expires_at),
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

  const set = (field: keyof FormState, value: string | boolean) =>
    setForm((prev) => ({ ...prev, [field]: value }))

  const validate = (): boolean => {
    const errs: Partial<Record<keyof FormState, string>> = {}
    if (!isEditMode && !form.long_url.trim()) {
      errs.long_url = 'Destination URL is required.'
    }
    if (form.long_url.trim() && !/^https?:\/\/.+/.test(form.long_url.trim())) {
      errs.long_url = 'Must be a valid HTTP or HTTPS URL.'
    }
    if (form.max_clicks !== '' && (isNaN(Number(form.max_clicks)) || Number(form.max_clicks) < 1)) {
      errs.max_clicks = 'Must be a positive integer.'
    }
    if (form.expires_at) {
      const expiry = new Date(form.expires_at)
      if (!isEditMode && expiry <= new Date()) {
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

    const tags = form.tags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)

    if (isEditMode) {
      const dto: UpdateLinkDto = {}
      if (form.long_url.trim()) dto.long_url = form.long_url.trim()
      dto.expires_at = fromDatetimeLocalValue(form.expires_at)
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
      if (form.expires_at) dto.expires_at = fromDatetimeLocalValue(form.expires_at)
      if (form.max_clicks !== '') dto.max_clicks = Number(form.max_clicks)
      if (form.password) dto.password = form.password
      onSubmit(dto)
    }
  }

  return (
    <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div>
        <label htmlFor="long_url">
          Destination URL {!isEditMode && <span aria-hidden="true">*</span>}
        </label>
        <br />
        <input
          id="long_url"
          type="url"
          value={form.long_url}
          onChange={(e) => set('long_url', e.target.value)}
          placeholder="https://example.com/very/long/path"
          style={{ width: '100%' }}
          disabled={isSubmitting}
        />
        {validationErrors.long_url && (
          <p role="alert" style={{ marginTop: '4px' }}>
            {validationErrors.long_url}
          </p>
        )}
      </div>

      <div>
        <label htmlFor="expires_at">Expires at (optional)</label>
        <br />
        <input
          id="expires_at"
          type="datetime-local"
          value={form.expires_at}
          onChange={(e) => set('expires_at', e.target.value)}
          disabled={isSubmitting}
        />
        {validationErrors.expires_at && (
          <p role="alert" style={{ marginTop: '4px' }}>
            {validationErrors.expires_at}
          </p>
        )}
      </div>

      <div>
        <label htmlFor="max_clicks">Max clicks (optional)</label>
        <br />
        <input
          id="max_clicks"
          type="number"
          min={1}
          value={form.max_clicks}
          onChange={(e) => set('max_clicks', e.target.value)}
          placeholder="Unlimited"
          disabled={isSubmitting}
        />
        {validationErrors.max_clicks && (
          <p role="alert" style={{ marginTop: '4px' }}>
            {validationErrors.max_clicks}
          </p>
        )}
      </div>

      <div>
        <label htmlFor="password">
          {isEditMode ? 'New password (leave blank to keep current)' : 'Password (optional)'}
        </label>
        <br />
        <input
          id="password"
          type="password"
          value={form.password}
          onChange={(e) => set('password', e.target.value)}
          placeholder={isPasswordProtected ? 'Enter new password to change' : 'Protect with a password'}
          disabled={isSubmitting || form.remove_password}
        />
      </div>

      {isEditMode && isPasswordProtected && (
        <div>
          <label>
            <input
              type="checkbox"
              checked={form.remove_password}
              onChange={(e) => {
                set('remove_password', e.target.checked)
                if (e.target.checked) set('password', '')
              }}
              disabled={isSubmitting}
            />
            {' '}Remove password protection
          </label>
        </div>
      )}

      <div>
        <label htmlFor="tags">Tags (comma-separated, optional)</label>
        <br />
        <input
          id="tags"
          type="text"
          value={form.tags}
          onChange={(e) => set('tags', e.target.value)}
          placeholder="marketing, q1-campaign"
          disabled={isSubmitting}
        />
        {validationErrors.tags && (
          <p role="alert" style={{ marginTop: '4px' }}>
            {validationErrors.tags}
          </p>
        )}
      </div>

      <div>
        <label>
          <input
            type="checkbox"
            checked={form.is_active}
            onChange={(e) => set('is_active', e.target.checked)}
            disabled={isSubmitting}
          />
          {' '}Active
        </label>
      </div>

      {submitError && (
        <p role="alert">
          {submitError.statusCode === 409 && (submitError as ApiError & { existing_code?: string }).existing_code
            ? `This URL is already shortened as ${(submitError as ApiError & { existing_code?: string }).existing_code}.`
            : submitError.statusCode === 409 && (submitError as ApiError & { current_click_count?: number }).current_click_count != null
              ? `Cannot set max clicks below the current count (${(submitError as ApiError & { current_click_count?: number }).current_click_count}).`
              : submitError.message}
          {submitError.errors &&
            Object.entries(submitError.errors).map(([field, msgs]) => (
              <span key={field}> {field}: {msgs.join(', ')}</span>
            ))}
        </p>
      )}

      <div>
        <button type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Saving…' : isEditMode ? 'Save changes' : 'Create link'}
        </button>
      </div>
    </form>
  )
}
