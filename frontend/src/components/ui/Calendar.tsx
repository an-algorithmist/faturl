/**
 * Calendar.tsx
 * Responsibility : Month-view calendar built on react-day-picker v9, styled to design tokens
 * Pattern used   : Thin wrapper — passes all DayPicker props through, overrides classNames
 * Dependencies   : react-day-picker, lucide-react, cn utility
 */

import { DayPicker } from 'react-day-picker'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '../../lib/utils'

export type CalendarProps = React.ComponentProps<typeof DayPicker>

const chevronSvg =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%2371717a' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")"

const selectBase = cn(
  'cursor-pointer appearance-none rounded-md',
  'bg-transparent text-sm font-semibold text-[var(--text)]',
  'border border-[var(--border)]',
  'py-1.5 pl-2.5 pr-7',
  'bg-no-repeat',
  'hover:bg-[var(--surface-hover)]',
  'focus:outline-none focus:ring-1 focus:ring-[rgb(var(--color-primary))]',
  'transition-colors',
)

export default function Calendar({ className, classNames, showOutsideDays = true, ...props }: CalendarProps) {
  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      className={cn('relative p-4', className)}
      classNames={{
        months: 'flex flex-col gap-4',
        month: 'flex flex-col gap-4',
        month_caption: 'flex items-center justify-center h-10',
        caption_label: 'sr-only',
        nav: 'absolute top-4 inset-x-4 z-10 flex items-center justify-between pointer-events-none h-10',
        button_previous: cn(
          'pointer-events-auto inline-flex size-9 items-center justify-center rounded-lg',
          'text-[var(--text-muted)] hover:text-[var(--text)]',
          'hover:bg-[var(--surface-hover)] transition-colors',
          'disabled:opacity-30 disabled:pointer-events-none',
        ),
        button_next: cn(
          'pointer-events-auto inline-flex size-9 items-center justify-center rounded-lg',
          'text-[var(--text-muted)] hover:text-[var(--text)]',
          'hover:bg-[var(--surface-hover)] transition-colors',
          'disabled:opacity-30 disabled:pointer-events-none',
        ),
        dropdowns: 'flex items-center gap-2',
        dropdown: selectBase,
        month_grid: 'w-full border-collapse',
        weekdays: 'flex',
        weekday: cn(
          'flex size-10 items-center justify-center',
          'text-[var(--text-muted)] text-xs font-medium',
        ),
        week: 'flex w-full',
        day: 'relative p-0.5 text-center text-sm focus-within:relative focus-within:z-20',
        day_button: cn(
          'inline-flex size-10 items-center justify-center rounded-lg',
          'text-sm text-[var(--text)]',
          'hover:bg-[var(--surface-hover)]',
          'transition-colors duration-150',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(var(--color-primary))]',
          'disabled:opacity-30 disabled:pointer-events-none',
          'aria-selected:bg-[rgb(var(--color-primary))] aria-selected:text-[rgb(var(--color-primary-text))]',
          'aria-selected:hover:bg-[rgb(var(--color-primary-hover))]',
          'aria-selected:font-semibold',
        ),
        range_start: 'day-range-start',
        range_end: 'day-range-end',
        selected:
          '[&>button]:bg-[rgb(var(--color-primary))] [&>button]:text-[rgb(var(--color-primary-text))] [&>button]:font-semibold [&>button]:hover:bg-[rgb(var(--color-primary-hover))]',
        today: '[&>button]:ring-1 [&>button]:ring-[rgb(var(--color-primary))] [&>button]:font-semibold',
        outside: '[&>button]:text-[var(--text-muted)] [&>button]:opacity-40',
        disabled: '[&>button]:opacity-30 [&>button]:pointer-events-none',
        hidden: 'invisible',
        ...classNames,
      }}
      styles={{
        dropdown: {
          backgroundImage: chevronSvg,
          backgroundPosition: 'right 0.4rem center',
          backgroundSize: '0.75rem',
        },
      }}
      components={{
        Chevron: ({ orientation }) =>
          orientation === 'left' ? (
            <ChevronLeft className="size-4" />
          ) : (
            <ChevronRight className="size-4" />
          ),
      }}
      {...props}
    />
  )
}
