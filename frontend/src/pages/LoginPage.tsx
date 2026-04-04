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
import useThemeStore from '../store/theme.store'
import Button from '../components/ui/Button'
import ThemeToggle from '../components/common/ThemeToggle'
import TextPressure from '../components/ui/TextPressure'
import LightRays from '../components/ui/LightRays'

export default function LoginPage() {
  const { isAuthenticated, isInitialized, login } = useAuth()
  const navigate = useNavigate()
  const theme = useThemeStore((s) => s.theme)

  useEffect(() => {
    if (isInitialized && isAuthenticated) {
      navigate('/app', { replace: true })
    }
  }, [isInitialized, isAuthenticated, navigate])

  const isDark = theme === 'dark'

  // Ray color: lime-green tint in dark, soft warm-white in light
  const raysColor = isDark ? '#a3e635' : '#84cc16'

  // TextPressure title color tracks the theme foreground token exactly
  const titleColor = isDark ? '#fafafa' : '#18181b'

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[rgb(var(--color-bg))] transition-colors duration-300">

      {/* LightRays background — fills the full viewport */}
      <div className="absolute inset-0 z-0">
        <LightRays
          raysOrigin="top-center"
          raysColor={raysColor}
          raysSpeed={0.6}
          lightSpread={1.2}
          rayLength={1.8}
          pulsating={true}
          fadeDistance={1.2}
          saturation={1.0}
          followMouse={true}
          mouseInfluence={0.08}
          noiseAmount={0.05}
          distortion={0.05}
        />
      </div>

      {/* Theme toggle — top-right, consistent with AppLayout */}
      <div className="absolute top-4 right-4 z-20">
        <ThemeToggle />
      </div>

      {/* Content */}
      <main className="relative z-10 flex w-full max-w-md flex-col items-center px-6 animate-fade-in">

        {/* Interactive TextPressure title */}
        <div className="mb-3 h-24 w-full sm:h-28">
          <TextPressure
            text="FatURL"
            fontFamily="Compressa VF"
            fontUrl="https://res.cloudinary.com/dr6lvwubh/raw/upload/v1529908256/CompressaPRO-GX.woff2"
            textColor={titleColor}
            width={true}
            weight={true}
            italic={false}
            flex={true}
            stroke={false}
            alpha={false}
            scale={false}
            minFontSize={48}
          />
        </div>

        <p className="mb-8 text-center text-sm text-[rgb(var(--color-text-muted))]">
          Shorten, manage, and track your links in one place.
        </p>

        {/* Sign-in card */}
        <div className="w-full max-w-xs rounded-xl border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface))]/85 p-6 shadow-[var(--shadow-md)] backdrop-blur-md">
          <Button
            type="button"
            variant="primary"
            size="lg"
            onClick={login}
            className="w-full"
          >
            Sign in
          </Button>
          <p className="mt-3 text-center text-xs text-[rgb(var(--color-text-muted))]">
            You will be redirected to sign in securely.
          </p>
        </div>

      </main>
    </div>
  )
}
