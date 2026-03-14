import { NavLink, Outlet } from 'react-router-dom'
import { Link2, Trash2, LogOut, User } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import ThemeToggle from '../common/ThemeToggle'
import Button from '../ui/Button'
import Separator from '../ui/Separator'

export default function AppLayout() {
  const { user, logout } = useAuth()

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ background: 'var(--bg)', color: 'var(--text)' }}
    >
      <header
        className="sticky top-0 z-40 flex items-center justify-between px-5 h-12"
        style={{
          background: 'var(--bg)',
          borderBottom: '1px solid var(--border)',
          backdropFilter: 'blur(8px)',
        }}
      >
        <div className="flex items-center gap-5">
          <NavLink
            to="/app/links"
            className="flex items-center gap-1.5 no-underline"
            style={{ color: 'var(--text)' }}
          >
            <Link2 size={16} style={{ color: 'var(--accent)' }} strokeWidth={2.5} />
            <span className="text-sm font-semibold tracking-tight">FatURL</span>
          </NavLink>

          <Separator orientation="vertical" className="h-4" />

          <nav className="flex items-center gap-1">
            <NavLink
              to="/app/links"
              end
              className={({ isActive }) =>
                [
                  'flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--radius)] text-xs font-medium no-underline',
                  'transition-all duration-[var(--transition-fast)]',
                  isActive
                    ? 'bg-[var(--accent-subtle)] text-[var(--accent)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)]',
                ].join(' ')
              }
            >
              <Link2 size={13} />
              My Links
            </NavLink>
            <NavLink
              to="/app/links/bin"
              className={({ isActive }) =>
                [
                  'flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--radius)] text-xs font-medium no-underline',
                  'transition-all duration-[var(--transition-fast)]',
                  isActive
                    ? 'bg-[var(--accent-subtle)] text-[var(--accent)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)]',
                ].join(' ')
              }
            >
              <Trash2 size={13} />
              Bin
            </NavLink>
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <ThemeToggle />

          {user && (
            <div
              className="flex items-center gap-1.5 px-2 py-1 rounded-[var(--radius)]"
              style={{ background: 'var(--surface-hover)', color: 'var(--text-muted)' }}
            >
              <User size={12} />
              <span className="text-xs font-medium max-w-[120px] truncate">
                {user.name ?? user.email}
              </span>
            </div>
          )}

          <Button
            variant="ghost"
            size="sm"
            onClick={() => void logout()}
            className="gap-1.5"
          >
            <LogOut size={13} />
            Sign out
          </Button>
        </div>
      </header>

      <main className="flex-1 px-5 py-6 max-w-6xl mx-auto w-full">
        <Outlet />
      </main>
    </div>
  )
}
