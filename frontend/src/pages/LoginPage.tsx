/**
 * LoginPage.tsx
 * Route          : /login
 * Responsibility : Entry point for unauthenticated users — triggers Keycloak OIDC PKCE redirect
 * API calls      : None (auth is handled via Keycloak redirect)
 * Auth required  : No
 */

import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'

export default function LoginPage() {
  const { isAuthenticated, isInitialized, login } = useAuth()
  const navigate = useNavigate()

  // Redirect authenticated users away from the login page
  useEffect(() => {
    if (isInitialized && isAuthenticated) {
      navigate('/app', { replace: true })
    }
  }, [isInitialized, isAuthenticated, navigate])

  return (
    <div className="flex min-h-screen items-center justify-center bg-[rgb(var(--color-bg))] px-4">
      <main className="flex w-full max-w-sm flex-col items-center animate-fade-in">
        <h1 className="text-3xl font-bold tracking-tight">FatURL</h1>
        <p className="mt-2 text-sm text-[rgb(var(--color-text-muted))]">
          Sign in to manage your short links.
        </p>
        <button type="button" onClick={login} className="btn-primary mt-8 w-full">
          Sign in with Keycloak
        </button>
      </main>
    </div>
  )
}
