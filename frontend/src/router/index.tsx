/**
 * index.tsx (router)
 * Responsibility : Central route registry — one place for all route definitions
 * Pattern used   : createBrowserRouter (React Router v6)
 * Dependencies   : react-router-dom, pages, components/common/ProtectedRoute
 *
 * Route table:
 * ┌──────────────────────────────┬──────────────────────┬───────────────┬──────────────────────────────────────┐
 * │ Path                         │ Page Component       │ Auth Required │ API calls made                       │
 * ├──────────────────────────────┼──────────────────────┼───────────────┼──────────────────────────────────────┤
 * │ /login                       │ LoginPage            │ No            │ None (Keycloak redirect)             │
 * │ /app/unlock/:code            │ UnlockPage           │ No            │ usePreview, useUnlockLink            │
 * │ /app/preview/:code           │ LinkPreviewPage      │ No            │ usePreview                           │
 * │ /app                         │ HomePage             │ Yes           │ useCreateLink                        │
 * │ /app/links                   │ LinkListPage         │ Yes           │ useLinks, useBatchClickCounts        │
 * │ /app/links/bin               │ LinkBinPage          │ Yes           │ useLinks (deleted)                   │
 * │ /app/links/:code             │ LinkDetailPage       │ Yes           │ useLink                              │
 * │ /app/links/:code/edit        │ LinkFormPage         │ Yes           │ useLink, useUpdateLink               │
 * │ /app/links/:code/analytics   │ LinkAnalyticsPage    │ Yes           │ useLink, useAnalytics*               │
 * └──────────────────────────────┴──────────────────────┴───────────────┴──────────────────────────────────────┘
 */

import { createBrowserRouter, Navigate } from 'react-router-dom'
import ProtectedRoute from '../components/common/ProtectedRoute'
import AppLayout from '../components/layout/AppLayout'
import LoginPage from '../pages/LoginPage'
import LinkListPage from '../pages/links/LinkListPage'
import LinkDetailPage from '../pages/links/LinkDetailPage'
import LinkFormPage from '../pages/links/LinkFormPage'
import LinkBinPage from '../pages/links/LinkBinPage'
import UnlockPage from '../pages/unlock/UnlockPage'
import LinkPreviewPage from '../pages/preview/LinkPreviewPage'
import LinkAnalyticsPage from '../pages/analytics/LinkAnalyticsPage'
import HomePage from '../pages/HomePage'

export const router = createBrowserRouter([
  {
    path: '/login',
    element: <LoginPage />,
  },
  // Public — password unlock page (redirect-service sends here for protected links)
  {
    path: '/app/unlock/:code',
    element: <UnlockPage />,
  },
  // Public — link preview page (shows destination before the user decides to visit)
  {
    path: '/app/preview/:code',
    element: <LinkPreviewPage />,
  },
  // Authenticated pages — wrapped in AppLayout (navbar + Outlet)
  {
    element: (
      <ProtectedRoute>
        <AppLayout />
      </ProtectedRoute>
    ),
    children: [
      {
        path: '/app',
        element: <HomePage />,
      },
      {
        path: '/app/links',
        element: <LinkListPage />,
      },
      {
        path: '/app/links/bin',
        element: <LinkBinPage />,
      },
      {
        path: '/app/links/:code',
        element: <LinkDetailPage />,
      },
      {
        path: '/app/links/:code/edit',
        element: <LinkFormPage />,
      },
      {
        path: '/app/links/:code/analytics',
        element: <LinkAnalyticsPage />,
      },
    ],
  },
  {
    path: '/',
    element: <Navigate to="/app" replace />,
  },
  {
    path: '*',
    element: <Navigate to="/app" replace />,
  },
])
