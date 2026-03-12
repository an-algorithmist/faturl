/**
 * ProtectedRoute.tsx
 * Responsibility : Gate routes behind authentication and optional Keycloak realm-role check
 * Pattern used   : Route guard
 * Dependencies   : hooks/useAuth, react-router-dom
 */

import type { ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { keycloak } from '../../store/auth.store'
import { useAuth } from '../../hooks/useAuth'
import LoadingSpinner from './LoadingSpinner'

interface ProtectedRouteProps {
  children: ReactNode
  /** Keycloak realm role required to access this route (e.g. 'admin') */
  requiredRole?: string
}

export default function ProtectedRoute({ children, requiredRole }: ProtectedRouteProps) {
  const { isAuthenticated, isInitialized } = useAuth()

  if (!isInitialized) {
    return <LoadingSpinner />
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />
  }

  if (requiredRole && !keycloak.hasRealmRole(requiredRole)) {
    return <Navigate to="/app/links" replace />
  }

  return <>{children}</>
}
