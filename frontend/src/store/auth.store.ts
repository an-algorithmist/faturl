/**
 * auth.store.ts
 * Responsibility : Zustand auth store — manages Keycloak session, access token in memory only
 * Pattern used   : Singleton store (Zustand) wrapping keycloak-js OIDC PKCE flow
 * Dependencies   : keycloak-js, zustand, config/env
 */

import Keycloak from 'keycloak-js'
import { create } from 'zustand'
import { config } from '../config/env'
import type { AuthUser } from '../types'

// Keycloak singleton — shared with api/client.ts for token injection
export const keycloak = new Keycloak({
  url: config.KEYCLOAK_URL,
  realm: config.KEYCLOAK_REALM,
  clientId: config.KEYCLOAK_CLIENT_ID,
})

interface AuthState {
  user: AuthUser | null
  accessToken: string | null
  isAuthenticated: boolean
  /** False until initialize() resolves — ProtectedRoute blocks rendering until true */
  isInitialized: boolean
  /** Redirects to Keycloak login page (PKCE Auth Code flow) */
  login: () => void
  logout: () => Promise<void>
  /** Called once on app start — silently checks existing Keycloak session */
  initialize: () => Promise<void>
}

const useAuthStore = create<AuthState>((set) => ({
  user: null,
  accessToken: null,
  isAuthenticated: false,
  isInitialized: false,

  login: () => {
    keycloak.login()
  },

  logout: async () => {
    await keycloak.logout({ redirectUri: window.location.origin + '/login' })
    set({ user: null, accessToken: null, isAuthenticated: false })
  },

  initialize: async () => {
    const authenticated = await keycloak.init({
      onLoad: 'check-sso',
      silentCheckSsoRedirectUri: window.location.origin + '/silent-check-sso.html',
      pkceMethod: 'S256',
    })

    if (authenticated) {
      const parsed = keycloak.tokenParsed
      const user: AuthUser = {
        id: parsed?.sub ?? '',
        email: (parsed?.email as string | undefined) ?? '',
        name: parsed?.name as string | undefined,
      }
      set({
        user,
        accessToken: keycloak.token ?? null,
        isAuthenticated: true,
        isInitialized: true,
      })

      // Keep the in-memory token in sync when keycloak refreshes it automatically
      keycloak.onTokenExpired = () => {
        keycloak
          .updateToken(60)
          .then(() => set({ accessToken: keycloak.token ?? null }))
          .catch(() => set({ user: null, accessToken: null, isAuthenticated: false }))
      }
    } else {
      set({ isInitialized: true })
    }
  },
}))

export default useAuthStore
