/**
 * Button.tsx
 * Responsibility : Minimal button variants using design tokens (shadcn-compatible contrast)
 * Dependencies   : lib/utils
 */

import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { cn } from '../../lib/utils'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'destructive' | 'outline'
export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  loading?: boolean
  children?: ReactNode
}

const base = [
  'inline-flex items-center justify-center gap-2',
  'font-medium text-sm select-none',
  'rounded-[var(--radius)]',
  'border border-transparent',
  'transition-colors duration-[var(--transition-fast)]',
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--background)]',
  'disabled:pointer-events-none disabled:opacity-50',
  'cursor-pointer',
].join(' ')

const variants: Record<ButtonVariant, string> = {
  primary: [
    'bg-[var(--primary)] text-[var(--primary-foreground)]',
    'hover:bg-[var(--primary-hover)]',
    'active:scale-[0.98]',
    'shadow-[var(--shadow-sm)]',
  ].join(' '),

  secondary: [
    'bg-[var(--secondary)] text-[var(--secondary-foreground)]',
    'border-[var(--border)]',
    'hover:bg-[var(--surface-hover)]',
    'active:scale-[0.98]',
    'shadow-[var(--shadow-sm)]',
  ].join(' '),

  outline: [
    'border-[var(--border)] bg-[var(--background)] text-[var(--foreground)]',
    'hover:bg-[var(--accent)] hover:text-[var(--accent-foreground)]',
    'active:scale-[0.98]',
  ].join(' '),

  ghost: [
    'text-[var(--foreground)]',
    'hover:bg-[var(--accent)] hover:text-[var(--accent-foreground)]',
    'active:scale-[0.98]',
  ].join(' '),

  destructive: [
    'bg-[var(--destructive)] text-[var(--destructive-foreground)]',
    'hover:bg-[var(--destructive-hover)]',
    'active:scale-[0.98]',
    'shadow-[var(--shadow-sm)]',
  ].join(' '),
}

const sizes: Record<ButtonSize, string> = {
  sm:   'h-7 px-2.5 text-xs',
  md:   'h-8 px-3.5 text-sm',
  lg:   'h-10 px-5 text-sm',
  icon: 'h-8 w-8 p-0',
}

export function buttonClassName({
  variant = 'secondary',
  size = 'md',
  className,
}: {
  variant?: ButtonVariant
  size?: ButtonSize
  className?: string
} = {}): string {
  return cn(base, variants[variant], sizes[size], className)
}

const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = 'secondary', size = 'md', loading = false, className, children, disabled, ...props }, ref) => {
    return (
      <button
        ref={ref}
        className={buttonClassName({ variant, size, className })}
        disabled={disabled || loading}
        {...props}
      >
        {loading ? (
          <>
            <span
              className="inline-block size-3 shrink-0 rounded-full border-2 border-current border-t-transparent motion-safe:animate-spin"
              aria-hidden
            />
            {children}
          </>
        ) : (
          children
        )}
      </button>
    )
  },
)

Button.displayName = 'Button'
export default Button
