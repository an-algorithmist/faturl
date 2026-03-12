/**
 * main.tsx
 * Responsibility : Application entry point — Keycloak init, React tree mount
 * Pattern used   : Init-before-render (ensures isInitialized before first render)
 * Dependencies   : react-dom, @tanstack/react-query, react-router-dom, store/auth.store, lib/utils
 */

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import { queryClient } from './lib/utils'
import { router } from './router'
import useAuthStore from './store/auth.store'

const rootElement = document.getElementById('root')
if (!rootElement) {
  throw new Error('Root element #root not found in index.html')
}

// Initialize Keycloak before mounting so ProtectedRoute always has a resolved isInitialized state
useAuthStore
  .getState()
  .initialize()
  .then(() => {
    createRoot(rootElement).render(
      <StrictMode>
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
          <Toaster position="bottom-right" />
        </QueryClientProvider>
      </StrictMode>,
    )
  })
  .catch((err: unknown) => {
    // Keycloak init failed (network error, misconfiguration) — render a minimal error screen
    createRoot(rootElement).render(
      <main style={{ padding: '32px' }}>
        <h1>Authentication service unavailable</h1>
        <p>Could not connect to Keycloak. Please check your configuration and try again.</p>
        <pre>{err instanceof Error ? err.message : String(err)}</pre>
      </main>,
    )
  })
