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
  'font-medium select-none',
  'rounded-[var(--radius)]',
  'border border-transparent',
  'transition-all duration-[var(--transition-fast)]',
  'focus-visible:outline-2 focus-visible:outline-[var(--accent)] focus-visible:outline-offset-2',
  'disabled:opacity-40 disabled:cursor-not-allowed disabled:pointer-events-none',
  'cursor-pointer',
].join(' ')

const variants: Record<ButtonVariant, string> = {
  primary: [
    'bg-[var(--accent)] text-[var(--accent-text)]',
    'hover:bg-[var(--accent-hover)]',
    'active:bg-[var(--accent-active)] active:scale-[0.98]',
    'shadow-[var(--shadow-sm)]',
  ].join(' '),

  secondary: [
    'bg-[var(--surface)] text-[var(--text)]',
    'border-[var(--border)]',
    'hover:bg-[var(--surface-hover)] hover:border-[var(--text-subtle)]',
    'active:scale-[0.98]',
    'shadow-[var(--shadow-sm)]',
  ].join(' '),

  outline: [
    'bg-transparent text-[var(--text)]',
    'border-[var(--border)]',
    'hover:bg-[var(--surface-hover)]',
    'active:scale-[0.98]',
  ].join(' '),

  ghost: [
    'bg-transparent text-[var(--text-muted)]',
    'hover:bg-[var(--surface-hover)] hover:text-[var(--text)]',
    'active:scale-[0.98]',
  ].join(' '),

  destructive: [
    'bg-[var(--destructive)] text-white',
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

const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = 'secondary', size = 'md', loading = false, className, children, disabled, ...props }, ref) => {
    return (
      <button
        ref={ref}
        className={cn(base, variants[variant], sizes[size], className)}
        disabled={disabled || loading}
        {...props}
      >
        {loading ? (
          <>
            <span className="spinner" style={{ width: '12px', height: '12px', borderWidth: '1.5px' }} />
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
