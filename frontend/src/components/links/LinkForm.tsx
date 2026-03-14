import { useState, type FormEvent } from 'react'
import { Link2, Calendar, MousePointerClick, Lock, Tag, ToggleLeft, AlertCircle } from 'lucide-react'
import type { ApiError, CreateLinkDto, UpdateLinkDto } from '../../types'
import { fromDatetimeLocalValue, toDatetimeLocalValue } from '../../lib/utils'
import Button from '../ui/Button'
import Input from '../ui/Input'
import Card from '../ui/Card'

interface LinkFormProps {
  initialValues?: Partial<CreateLinkDto>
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

const toFormState = (initial: Partial<CreateLinkDto> | undefined): FormState => ({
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

    const tags = form.tags.split(',').map((t) => t.trim()).filter(Boolean)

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

  const submitErrorMessage = (() => {
    if (!submitError) return null
    if (submitError.statusCode === 409 && (submitError as ApiError & { existing_code?: string }).existing_code) {
      return `This URL is already shortened as ${(submitError as ApiError & { existing_code?: string }).existing_code}.`
    }
    if (submitError.statusCode === 409 && (submitError as ApiError & { current_click_count?: number }).current_click_count != null) {
      return `Cannot set max clicks below the current count (${(submitError as ApiError & { current_click_count?: number }).current_click_count}).`
    }
    return submitError.message
  })()

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4 max-w-lg">
      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
          <span className="flex items-center gap-1.5">
            <Link2 size={12} />
            Destination URL {!isEditMode && <span aria-hidden="true" style={{ color: 'var(--destructive)' }}>*</span>}
          </span>
        </label>
        <input
          id="long_url"
          type="url"
          value={form.long_url}
          onChange={(e) => set('long_url', e.target.value)}
          placeholder="https://example.com/very/long/path"
          disabled={isSubmitting}
          className={[
            'w-full h-8 px-3 text-sm',
            'rounded-[var(--radius)] border',
            'bg-[var(--surface)] text-[var(--text)]',
            'placeholder:text-[var(--text-subtle)]',
            'transition-all duration-[var(--transition-fast)]',
            'hover:border-[var(--text-subtle)]',
            'focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]',
            'disabled:opacity-40 disabled:cursor-not-allowed',
            validationErrors.long_url ? 'border-[var(--destructive)]' : 'border-[var(--border)]',
          ].join(' ')}
        />
        {validationErrors.long_url && (
          <p className="text-xs flex items-center gap-1" style={{ color: 'var(--destructive)' }} role="alert">
            <AlertCircle size={11} />
            {validationErrors.long_url}
          </p>
        )}
      </div>

      <Card padding="md">
        <p className="text-xs font-medium mb-3" style={{ color: 'var(--text-muted)' }}>
          Optional settings
        </p>
        <div className="flex flex-col gap-4">
          <Input
            id="expires_at"
            type="datetime-local"
            label="Expires at"
            value={form.expires_at}
            onChange={(e) => set('expires_at', e.target.value)}
            disabled={isSubmitting}
            error={validationErrors.expires_at}
            leftIcon={<Calendar size={12} />}
          />

          <Input
            id="max_clicks"
            type="number"
            min={1}
            label="Max clicks"
            value={form.max_clicks}
            onChange={(e) => set('max_clicks', e.target.value)}
            placeholder="Unlimited"
            disabled={isSubmitting}
            error={validationErrors.max_clicks}
            leftIcon={<MousePointerClick size={12} />}
          />

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
              <Lock size={12} />
              {isEditMode ? 'New password (leave blank to keep current)' : 'Password (optional)'}
            </label>
            <input
              id="password"
              type="password"
              value={form.password}
              onChange={(e) => set('password', e.target.value)}
              placeholder={isPasswordProtected ? 'Enter new password to change' : 'Protect with a password'}
              disabled={isSubmitting || form.remove_password}
              className={[
                'w-full h-8 px-3 text-sm pl-8',
                'rounded-[var(--radius)] border border-[var(--border)]',
                'bg-[var(--surface)] text-[var(--text)]',
                'placeholder:text-[var(--text-subtle)]',
                'transition-all duration-[var(--transition-fast)]',
                'hover:border-[var(--text-subtle)]',
                'focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]',
                'disabled:opacity-40 disabled:cursor-not-allowed',
              ].join(' ')}
            />
          </div>

          {isEditMode && isPasswordProtected && (
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={form.remove_password}
                onChange={(e) => {
                  set('remove_password', e.target.checked)
                  if (e.target.checked) set('password', '')
                }}
                disabled={isSubmitting}
                className="w-3.5 h-3.5 accent-[var(--accent)]"
              />
              <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Remove password protection
              </span>
            </label>
          )}

          <Input
            id="tags"
            type="text"
            label="Tags (comma-separated)"
            value={form.tags}
            onChange={(e) => set('tags', e.target.value)}
            placeholder="marketing, q1-campaign"
            disabled={isSubmitting}
            error={validationErrors.tags}
            hint="Up to 10 tags, 50 characters each"
            leftIcon={<Tag size={12} />}
          />

          <label className="flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(e) => set('is_active', e.target.checked)}
              disabled={isSubmitting}
              className="w-3.5 h-3.5 accent-[var(--accent)]"
            />
            <span className="text-xs flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
              <ToggleLeft size={12} />
              Active
            </span>
          </label>
        </div>
      </Card>

      {submitError && (
        <div
          className="flex items-start gap-2 p-3 rounded-[var(--radius)] text-xs"
          style={{
            background: 'var(--destructive-subtle)',
            border: '1px solid var(--destructive)',
            color: 'var(--destructive-text)',
          }}
          role="alert"
        >
          <AlertCircle size={13} className="mt-0.5 shrink-0" style={{ color: 'var(--destructive)' }} />
          <div>
            <p>{submitErrorMessage}</p>
            {submitError.errors &&
              Object.entries(submitError.errors).map(([field, msgs]) => (
                <p key={field} className="mt-0.5">
                  {field}: {msgs.join(', ')}
                </p>
              ))}
          </div>
        </div>
      )}

      <div className="flex items-center gap-2 pt-1">
        <Button type="submit" variant="primary" size="md" loading={isSubmitting}>
          {isSubmitting ? 'Saving…' : isEditMode ? 'Save changes' : 'Create link'}
        </Button>
      </div>
    </form>
  )
}
