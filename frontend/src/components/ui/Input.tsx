import { forwardRef, type InputHTMLAttributes, type ReactNode } from 'react'
import { cn } from '../../lib/utils'

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string
  error?: string
  hint?: string
  leftIcon?: ReactNode
  rightElement?: ReactNode
}

const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, hint, leftIcon, rightElement, className, id, ...props }, ref) => {
    const inputId = id ?? label?.toLowerCase().replace(/\s+/g, '-')

    return (
      <div className="flex flex-col gap-1.5">
        {label && (
          <label
            htmlFor={inputId}
            className="text-xs font-medium"
            style={{ color: 'var(--text-muted)' }}
          >
            {label}
          </label>
        )}
        <div className="relative flex items-center">
          {leftIcon && (
            <span
              className="absolute left-2.5 flex items-center pointer-events-none"
              style={{ color: 'var(--text-subtle)' }}
            >
              {leftIcon}
            </span>
          )}
          <input
            ref={ref}
            id={inputId}
            className={cn(
              'w-full h-8 px-3 text-sm',
              'rounded-[var(--radius)] border border-[var(--border)]',
              'bg-[var(--surface)] text-[var(--text)]',
              'placeholder:text-[var(--text-subtle)]',
              'transition-all duration-[var(--transition-fast)]',
              'hover:border-[var(--text-subtle)]',
              'focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]',
              'disabled:opacity-40 disabled:cursor-not-allowed',
              error && 'border-[var(--destructive)] focus:border-[var(--destructive)] focus:ring-[var(--destructive)]',
              leftIcon && 'pl-8',
              rightElement && 'pr-10',
              className,
            )}
            {...props}
          />
          {rightElement && (
            <span className="absolute right-2 flex items-center">
              {rightElement}
            </span>
          )}
        </div>
        {error && (
          <p className="text-xs" style={{ color: 'var(--destructive)' }} role="alert">
            {error}
          </p>
        )}
        {hint && !error && (
          <p className="text-xs" style={{ color: 'var(--text-subtle)' }}>
            {hint}
          </p>
        )}
      </div>
    )
  },
)

Input.displayName = 'Input'
export default Input
