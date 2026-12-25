import {
  createContext,
  useContext,
  useLayoutEffect,
  useEffect,
  useState,
  useCallback,
  useMemo,
} from "react"

const ThemeContext = createContext(null)

const THEME_KEY = "khaatapro-theme"
const LEGACY_THEME_KEY = "khaatapro-session-theme"

const DEFAULT_THEME = "light"

/* ==================================================
   THEME HELPERS
================================================== */

function isValidTheme(value) {
  return value === "light" || value === "dark"
}

function getInitialTheme() {
  if (typeof window === "undefined") {
    return DEFAULT_THEME
  }

  try {
    const savedTheme = localStorage.getItem(THEME_KEY)

    if (isValidTheme(savedTheme)) {
      return savedTheme
    }

    // Restore theme from the previous implementation.
    const legacyTheme = sessionStorage.getItem(LEGACY_THEME_KEY)

    if (isValidTheme(legacyTheme)) {
      return legacyTheme
    }
  } catch {
    // Storage may be unavailable.
  }

  return DEFAULT_THEME
}

function applyTheme(theme) {
  const root = document.documentElement
  const isDark = theme === "dark"

  root.classList.toggle("dark", isDark)
  root.style.colorScheme = theme
  root.setAttribute("data-theme", theme)
}

/* ==================================================
   THEME PROVIDER
================================================== */

export function ThemeProvider({ children }) {
  const [theme, updateTheme] = useState(getInitialTheme)

  const isDark = theme === "dark"

  /* Apply theme before browser paint */

  useLayoutEffect(() => {
    applyTheme(theme)

    try {
      localStorage.setItem(THEME_KEY, theme)
    } catch {
      // Theme continues working without storage.
    }
  }, [theme])

  /* ==================================================
     SYNC THEME BETWEEN BROWSER TABS
  ================================================== */

  useEffect(() => {
    function handleStorage(event) {
      if (
        event.key === THEME_KEY &&
        isValidTheme(event.newValue)
      ) {
        updateTheme(event.newValue)
      }
    }

    window.addEventListener("storage", handleStorage)

    return () => {
      window.removeEventListener("storage", handleStorage)
    }
  }, [])

  /* ==================================================
     THEME ACTIONS
  ================================================== */

  const setTheme = useCallback((value) => {
    updateTheme((current) => {
      const next =
        typeof value === "function"
          ? value(current)
          : value

      return isValidTheme(next) ? next : current
    })
  }, [])

  const toggleTheme = useCallback(() => {
    updateTheme((current) =>
      current === "dark" ? "light" : "dark"
    )
  }, [])

  const resetTheme = useCallback(() => {
    updateTheme(DEFAULT_THEME)
  }, [])

  /* ==================================================
     MEMOIZED CONTEXT
  ================================================== */

  const contextValue = useMemo(
    () => ({
      theme,
      isDark,
      setTheme,
      toggleTheme,
      resetTheme,
    }),
    [theme, isDark, setTheme, toggleTheme, resetTheme]
  )

  return (
    <ThemeContext.Provider value={contextValue}>
      {children}
    </ThemeContext.Provider>
  )
}

/* ==================================================
   THEME HOOK
================================================== */

export function useTheme() {
  const context = useContext(ThemeContext)

  if (!context) {
    throw new Error(
      "useTheme must be used within ThemeProvider"
    )
  }

  return context
}