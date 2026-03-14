import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Link2, ArrowRight } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import Button from '../components/ui/Button'
import ThemeToggle from '../components/common/ThemeToggle'

export default function LoginPage() {
  const { isAuthenticated, isInitialized, login } = useAuth()
  const navigate = useNavigate()

  useEffect(() => {
    if (isInitialized && isAuthenticated) {
      navigate('/app/links', { replace: true })
    }
  }, [isInitialized, isAuthenticated, navigate])

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ background: 'var(--bg)', color: 'var(--text)' }}
    >
      <header className="flex items-center justify-between px-6 h-12">
        <div className="flex items-center gap-1.5">
          <Link2 size={16} style={{ color: 'var(--accent)' }} strokeWidth={2.5} />
          <span className="text-sm font-semibold tracking-tight">FatURL</span>
        </div>
        <ThemeToggle />
      </header>

      <div className="flex-1 flex items-center justify-center px-4">
        <div className="w-full max-w-sm animate-fade-up">
          <div
            className="rounded-[var(--radius-lg)] border p-8"
            style={{
              background: 'var(--surface)',
              borderColor: 'var(--border)',
              boxShadow: 'var(--shadow-md)',
            }}
          >
            <div className="mb-8">
              <div
                className="inline-flex items-center justify-center w-10 h-10 rounded-[var(--radius-md)] mb-4"
                style={{ background: 'var(--accent-subtle)', border: '1px solid var(--accent)' }}
              >
                <Link2 size={18} style={{ color: 'var(--accent)' }} strokeWidth={2} />
              </div>
              <h1 className="text-xl font-semibold tracking-tight mb-1">
                Sign in to FatURL
              </h1>
              <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
                Manage and track your short links.
              </p>
            </div>

            <Button
              variant="primary"
              size="lg"
              onClick={login}
              className="w-full justify-between"
            >
              <span>Continue with Keycloak</span>
              <ArrowRight size={15} />
            </Button>

            <p className="text-xs text-center mt-6" style={{ color: 'var(--text-subtle)' }}>
              Secured by Keycloak OIDC
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
