import { Sun, Moon } from 'lucide-react'
import useThemeStore from '../../store/theme.store'
import Button from '../ui/Button'

export default function ThemeToggle() {
  const { theme, toggle } = useThemeStore()

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={toggle}
      aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
      title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
    >
      {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
    </Button>
  )
}
