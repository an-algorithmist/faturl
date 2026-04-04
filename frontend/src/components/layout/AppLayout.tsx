/**
 * AppLayout.tsx
 * Responsibility : Persistent navigation shell for authenticated pages — navbar, user info, logout
 * Dependencies   : react-router-dom, hooks/useAuth
 */

import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'
import ThemeToggle from '../common/ThemeToggle'
import Separator from '../ui/Separator'

export default function AppLayout() {
  const { user, logout } = useAuth()
  const handleSignOut = () => {
    const confirmed = window.confirm('Are you sure you want to sign out?')
    if (confirmed) {
      void logout()
    }
  }

  return (
    <div className="min-h-screen bg-[rgb(var(--color-bg))] transition-colors duration-300">
      <nav className="sticky top-0 z-30 border-b bg-[rgb(var(--color-bg))]/90 backdrop-blur-md">
        <div className="mx-auto max-w-6xl px-6 py-3 flex items-center">
          {/* Left — brand */}
          <div className="flex-1">
            <NavLink
              to="/app"
              className="text-lg font-bold tracking-tight text-[rgb(var(--color-text))] transition-colors hover:text-[rgb(var(--color-primary))]"
            >
              FatURL
            </NavLink>
          </div>

          {/* Center — navigation */}
          <div className="flex items-center gap-1">
            <NavLink
              to="/app/links"
              end
              className={({ isActive }) =>
                `px-4 py-1.5 rounded-full text-sm font-medium transition-all duration-200 ${
                  isActive
                    ? 'bg-[rgb(var(--color-primary))]/15 text-[rgb(var(--color-primary))]'
                    : 'text-[rgb(var(--color-text-muted))] hover:text-[rgb(var(--color-text))] hover:bg-[rgb(var(--color-surface))]'
                }`
              }
            >
              My Links
            </NavLink>
            <NavLink
              to="/app/links/bin"
              className={({ isActive }) =>
                `px-4 py-1.5 rounded-full text-sm font-medium transition-all duration-200 ${
                  isActive
                    ? 'bg-[rgb(var(--color-primary))]/15 text-[rgb(var(--color-primary))]'
                    : 'text-[rgb(var(--color-text-muted))] hover:text-[rgb(var(--color-text))] hover:bg-[rgb(var(--color-surface))]'
                }`
              }
            >
              Bin
            </NavLink>
          </div>

          {/* Right — user actions */}
          <div className="flex-1 flex items-center justify-end gap-3">
            <ThemeToggle />
            {user && (
              <>
                <Separator orientation="vertical" className="h-4" />
                <span className="text-sm text-[rgb(var(--color-text-muted))]">
                  {user.name ?? user.email}
                </span>
              </>
            )}
            <button type="button" onClick={handleSignOut} className="btn-ghost text-xs">
              Sign out
            </button>
          </div>
        </div>
      </nav>

      <div className="mx-auto max-w-6xl px-6 py-8 animate-fade-in">
        <Outlet />
      </div>
    </div>
  )
}
