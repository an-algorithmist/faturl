import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from 'react-router-dom'
import { Toaster } from 'sonner'
import { queryClient } from './lib/utils'
import { router } from './router'
import useAuthStore from './store/auth.store'
import useThemeStore from './store/theme.store'
import './index.css'

const rootElement = document.getElementById('root')
if (!rootElement) {
  throw new Error('Root element #root not found in index.html')
}

// Apply persisted theme before first render to avoid flash
const { theme } = useThemeStore.getState()
document.documentElement.setAttribute('data-theme', theme)

useAuthStore
  .getState()
  .initialize()
  .then(() => {
    createRoot(rootElement).render(
      <StrictMode>
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
          <Toaster
            position="top-right"
            toastOptions={{
              style: {
                background: 'var(--surface)',
                border: '1px solid var(--border)',
                color: 'var(--text)',
                fontSize: '13px',
                borderRadius: 'var(--radius)',
                boxShadow: 'var(--shadow-md)',
              },
            }}
          />
        </QueryClientProvider>
      </StrictMode>,
    )
  })
  .catch((err: unknown) => {
    const { theme: t } = useThemeStore.getState()
    document.documentElement.setAttribute('data-theme', t)

    createRoot(rootElement).render(
      <main
        style={{
          padding: '32px',
          fontFamily: 'DM Sans, system-ui, sans-serif',
          background: 'var(--bg)',
          color: 'var(--text)',
          minHeight: '100vh',
        }}
      >
        <h1 style={{ fontSize: '18px', fontWeight: 600, marginBottom: '8px' }}>
          Authentication service unavailable
        </h1>
        <p style={{ color: 'var(--text-muted)', fontSize: '14px', marginBottom: '16px' }}>
          Could not connect to Keycloak. Please check your configuration and try again.
        </p>
        <pre
          style={{
            fontSize: '12px',
            padding: '12px',
            borderRadius: '6px',
            background: 'var(--surface)',
            border: '1px solid var(--border)',
            color: 'var(--destructive)',
            overflow: 'auto',
          }}
        >
          {err instanceof Error ? err.message : String(err)}
        </pre>
      </main>,
    )
  })
