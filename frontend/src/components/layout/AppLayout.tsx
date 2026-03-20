/**
 * AppLayout.tsx
 * Responsibility : Persistent navigation shell for authenticated pages — navbar, user info, logout
 * Dependencies   : react-router-dom, hooks/useAuth
 */

import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'

export default function AppLayout() {
  const { user, logout } = useAuth()

  return (
    <>
      <nav
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '12px 24px',
          borderBottom: '1px solid #ddd',
          marginBottom: '24px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '24px' }}>
          <NavLink to="/app/links" style={{ fontWeight: 'bold', fontSize: '1.25rem', textDecoration: 'none' }}>
            FatURL
          </NavLink>
          <NavLink
            to="/app/links"
            end
            style={({ isActive }) => ({ fontWeight: isActive ? 'bold' : 'normal' })}
          >
            My Links
          </NavLink>
          <NavLink
            to="/app/links/bin"
            style={({ isActive }) => ({ fontWeight: isActive ? 'bold' : 'normal' })}
          >
            Bin
          </NavLink>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          {user && (
            <span>{user.name ?? user.email}</span>
          )}
          <button type="button" onClick={() => void logout()}>
            Sign out
          </button>
        </div>
      </nav>

      <div style={{ padding: '0 24px' }}>
        <Outlet />
      </div>
    </>
  )
}
