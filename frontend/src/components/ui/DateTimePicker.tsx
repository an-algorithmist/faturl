/**
 * DateTimePicker.tsx
 * Responsibility : Controlled date + time picker — calendar popover with scroll-drum time selectors
 * Pattern used   : Controlled component; Popover + Calendar + scroll-drum columns + segmented toggle
 * Dependencies   : Popover, Calendar, date-fns, lucide-react
 */

import { useState, useRef, useEffect, useCallback, useMemo } from 'react'
import { format, setHours, setMinutes, getHours, getMinutes, startOfDay, startOfMonth, addYears } from 'date-fns'
import { CalendarIcon, Clock, X } from 'lucide-react'
import { cn } from '../../lib/utils'
import { Popover, PopoverContent, PopoverTrigger } from './Popover'
import Calendar from './Calendar'

interface DateTimePickerProps {
  value?: Date | null
  onChange: (date: Date | null) => void
  placeholder?: string
  disabled?: boolean
  minDate?: Date
  id?: string
  'aria-invalid'?: boolean
}

const HOURS = Array.from({ length: 12 }, (_, i) => i + 1)
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5)

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

const ITEM_H = 40

function ScrollDrum({
  items,
  selected,
  onSelect,
  formatItem,
}: {
  items: number[]
  selected: number
  onSelect: (v: number) => void
  formatItem: (v: number) => string
}) {
  const listRef = useRef<HTMLDivElement>(null)

  const scrollTo = useCallback(
    (value: number, behavior: ScrollBehavior = 'smooth') => {
      const idx = items.indexOf(value)
      if (idx === -1 || !listRef.current) return
      listRef.current.scrollTo({ top: idx * ITEM_H, behavior })
    },
    [items],
  )

  useEffect(() => {
    scrollTo(selected, 'instant')
  }, [selected, scrollTo])

  return (
    <div className="relative w-16 overflow-hidden rounded-lg bg-[rgb(var(--color-bg))]">
      <div
        ref={listRef}
        className="flex flex-col overflow-y-auto"
        style={{
          height: ITEM_H * 5,
          scrollSnapType: 'y mandatory',
          scrollbarWidth: 'none',
          msOverflowStyle: 'none',
        }}
      >
        {items.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => {
              onSelect(item)
              scrollTo(item)
            }}
            style={{ minHeight: ITEM_H, height: ITEM_H, scrollSnapAlign: 'start' }}
            className={cn(
              'flex w-full shrink-0 items-center justify-center text-sm select-none transition-colors duration-100',
              item === selected
                ? 'bg-[rgb(var(--color-primary))] text-[rgb(var(--color-primary-text))] font-semibold rounded-md'
                : 'text-[var(--text)] hover:bg-[var(--surface-hover)]',
            )}
          >
            {formatItem(item)}
          </button>
        ))}
      </div>

      {/* Fade edges */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-10 rounded-t-lg"
        style={{ background: 'linear-gradient(to bottom, rgb(var(--color-bg)), transparent)' }}
      />
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-10 rounded-b-lg"
        style={{ background: 'linear-gradient(to top, rgb(var(--color-bg)), transparent)' }}
      />
    </div>
  )
}

export default function DateTimePicker({
  value,
  onChange,
  placeholder = 'Pick a date & time',
  disabled = false,
  minDate,
  id,
  'aria-invalid': ariaInvalid,
}: DateTimePickerProps) {
  const [open, setOpen] = useState(false)

  const today = useMemo(() => startOfDay(new Date()), [])
  const calendarStart = useMemo(() => startOfMonth(today), [today])
  const calendarEnd = useMemo(() => addYears(today, 10), [today])

  const selectedDate = value ?? null
  const rawHour = selectedDate ? getHours(selectedDate) : 12
  const hour12 = rawHour === 0 ? 12 : rawHour > 12 ? rawHour - 12 : rawHour
  const period: 'AM' | 'PM' = rawHour < 12 ? 'AM' : 'PM'
  const rawMinute = selectedDate ? getMinutes(selectedDate) : 0
  const snappedMinute = Math.round(rawMinute / 5) * 5

  const applyTime = (base: Date, h12: number, min: number, per: 'AM' | 'PM'): Date => {
    let h24 = h12 % 12
    if (per === 'PM') h24 += 12
    return setMinutes(setHours(base, h24), min)
  }

  const handleDaySelect = (day: Date | undefined) => {
    if (!day) {
      onChange(null)
      return
    }
    onChange(applyTime(day, hour12, snappedMinute, period))
  }

  const handleHourChange = (h: number) => {
    const base = selectedDate ?? new Date()
    onChange(applyTime(base, h, snappedMinute, period))
  }

  const handleMinuteChange = (m: number) => {
    const base = selectedDate ?? new Date()
    onChange(applyTime(base, hour12, m, period))
  }

  const handlePeriodChange = (p: 'AM' | 'PM') => {
    if (p === period) return
    const base = selectedDate ?? new Date()
    onChange(applyTime(base, hour12, snappedMinute, p))
  }

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation()
    onChange(null)
  }

  const displayValue = selectedDate ? format(selectedDate, 'MMM d, yyyy  h:mm aa') : null

  return (
    <Popover open={open} onOpenChange={disabled ? undefined : setOpen}>
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          disabled={disabled}
          aria-invalid={ariaInvalid}
          aria-haspopup="dialog"
          aria-expanded={open}
          className={cn(
            'group flex h-9 w-full items-center justify-between gap-2 rounded-[var(--radius)] border px-3 text-sm',
            'bg-[var(--surface)] text-left',
            'border-[var(--border)]',
            'transition-all duration-[var(--transition-fast)]',
            'hover:border-[var(--text-subtle)]',
            'focus:outline-none focus:border-[var(--ring)] focus:ring-1 focus:ring-[var(--ring)]',
            'disabled:opacity-40 disabled:cursor-not-allowed',
            ariaInvalid && 'border-[var(--destructive)] focus:border-[var(--destructive)] focus:ring-[var(--destructive)]',
          )}
        >
          <span className={cn('flex items-center gap-2 truncate', !displayValue && 'text-[var(--text-subtle)]')}>
            <CalendarIcon className="size-4 shrink-0 text-[var(--text-muted)]" />
            {displayValue ?? placeholder}
          </span>
          {selectedDate && !disabled && (
            <X
              className="size-3.5 shrink-0 text-[var(--text-muted)] opacity-0 transition-opacity group-hover:opacity-100"
              onClick={handleClear}
              aria-label="Clear date"
            />
          )}
        </button>
      </PopoverTrigger>

      <PopoverContent align="center" className="w-auto p-0">
        <div className="flex flex-col sm:flex-row">
          {/* Calendar side */}
          <Calendar
            mode="single"
            captionLayout="dropdown"
            startMonth={calendarStart}
            endMonth={calendarEnd}
            selected={selectedDate ?? undefined}
            onSelect={handleDaySelect}
            disabled={minDate ? (day) => day < startOfDay(minDate) : undefined}
            initialFocus
          />

          {/* Time side */}
          <div className="flex flex-col border-t border-[var(--border)] sm:border-t-0 sm:border-l">
            {/* Time header */}
            <div className="flex items-center gap-2 px-5 pt-4 pb-3">
              <Clock className="size-4 text-[var(--text-muted)]" />
              <span className="text-xs font-semibold uppercase tracking-widest text-[var(--text-muted)]">
                Time
              </span>
            </div>

            {/* Scroll drums */}
            <div className="flex items-center gap-2 px-4 pb-3">
              <ScrollDrum
                items={HOURS}
                selected={hour12}
                onSelect={handleHourChange}
                formatItem={String}
              />
              <span className="text-lg font-light text-[var(--text-muted)]">:</span>
              <ScrollDrum
                items={MINUTES}
                selected={snappedMinute}
                onSelect={handleMinuteChange}
                formatItem={pad}
              />
            </div>

            {/* AM / PM segmented control */}
            <div className="px-4 pb-4">
              <div className="flex gap-1 rounded-lg bg-[rgb(var(--color-bg))] p-1">
                {(['AM', 'PM'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => handlePeriodChange(p)}
                    className={cn(
                      'flex-1 rounded-md py-2 text-xs font-semibold transition-all duration-150',
                      p === period
                        ? 'bg-[rgb(var(--color-primary))] text-[rgb(var(--color-primary-text))] shadow-sm'
                        : 'text-[var(--text-muted)] hover:text-[var(--text)]',
                    )}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}
