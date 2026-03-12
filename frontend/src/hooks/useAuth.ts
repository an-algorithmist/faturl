/**
 * useAuth.ts
 * Responsibility : Convenience selector hook over the auth Zustand store
 * Pattern used   : Store selector
 * Dependencies   : store/auth.store
 */

import useAuthStore from '../store/auth.store'

export const useAuth = () => {
  const user = useAuthStore((s) => s.user)
  const accessToken = useAuthStore((s) => s.accessToken)
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const isInitialized = useAuthStore((s) => s.isInitialized)
  const login = useAuthStore((s) => s.login)
  const logout = useAuthStore((s) => s.logout)

  return { user, accessToken, isAuthenticated, isInitialized, login, logout }
}
