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
      navigate('/app/links', { replace: true })
    }
  }, [isInitialized, isAuthenticated, navigate])

  return (
    <main style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginTop: '64px' }}>
      <h1>FatURL</h1>
      <p>Sign in to manage your short links.</p>
      <button type="button" onClick={login}>
        Sign in with Keycloak
      </button>
    </main>
  )
}
