import { forwardRef, type SelectHTMLAttributes } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '../../lib/utils'

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string
  error?: string
}

const Select = forwardRef<HTMLSelectElement, SelectProps>(
  ({ label, error, className, id, children, ...props }, ref) => {
    const selectId = id ?? label?.toLowerCase().replace(/\s+/g, '-')

    return (
      <div className="flex flex-col gap-1.5">
        {label && (
          <label
            htmlFor={selectId}
            className="text-xs font-medium"
            style={{ color: 'var(--text-muted)' }}
          >
            {label}
          </label>
        )}
        <div className="relative flex items-center">
          <select
            ref={ref}
            id={selectId}
            className={cn(
              'w-full h-8 pl-3 pr-8 text-sm appearance-none',
              'rounded-[var(--radius)] border border-[var(--border)]',
              'bg-[var(--surface)] text-[var(--text)]',
              'transition-all duration-[var(--transition-fast)]',
              'hover:border-[var(--text-subtle)]',
              'focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]',
              'disabled:opacity-40 disabled:cursor-not-allowed',
              'cursor-pointer',
              error && 'border-[var(--destructive)]',
              className,
            )}
            {...props}
          >
            {children}
          </select>
          <ChevronDown
            size={14}
            className="absolute right-2.5 pointer-events-none"
            style={{ color: 'var(--text-subtle)' }}
          />
        </div>
        {error && (
          <p className="text-xs" style={{ color: 'var(--destructive)' }} role="alert">
            {error}
          </p>
        )}
      </div>
    )
  },
)

Select.displayName = 'Select'
export default Select
