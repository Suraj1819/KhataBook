import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useMemo,
  useRef,
} from "react"

import { supabase } from "@/lib/supabase"

const AuthContext = createContext(null)

/* =========================================================
   CONFIGURATION
========================================================= */

const PROFILE_CACHE_DURATION = 5 * 60 * 1000

const profileCache = new Map()
const pendingRequests = new Map()
const profileVersions = new Map()

/* =========================================================
   CACHE HELPERS
========================================================= */

function getCachedProfile(userId) {
  return profileCache.get(userId) || null
}

function isCacheFresh(cache) {
  return Boolean(
    cache &&
    Date.now() - cache.timestamp < PROFILE_CACHE_DURATION
  )
}

function getProfileVersion(userId) {
  return profileVersions.get(userId) || 0
}

function saveProfileCache(userId, profile) {
  if (!userId) return

  profileVersions.set(
    userId,
    getProfileVersion(userId) + 1
  )

  profileCache.set(userId, {
    profile,
    timestamp: Date.now(),
  })
}

function clearProfileCache(userId) {
  if (!userId) return

  profileVersions.set(
    userId,
    getProfileVersion(userId) + 1
  )

  profileCache.delete(userId)
  pendingRequests.delete(userId)
}

/* =========================================================
   PROFILE REQUEST
========================================================= */

async function requestProfile(userId) {
  if (pendingRequests.has(userId)) {
    return pendingRequests.get(userId)
  }

  const version = getProfileVersion(userId)

  const request = (async () => {
    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", userId)
      .maybeSingle()

    if (error) throw error

    // Prevent stale requests from overwriting newer data.

    if (version !== getProfileVersion(userId)) {
      return getCachedProfile(userId)?.profile || null
    }

    saveProfileCache(userId, data)

    return data
  })()

  pendingRequests.set(userId, request)

  try {
    return await request
  } finally {
    if (pendingRequests.get(userId) === request) {
      pendingRequests.delete(userId)
    }
  }
}

/* =========================================================
   AUTH PROVIDER
========================================================= */

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)

  const [profileState, setProfileState] = useState({
    userId: null,
    data: null,
  })

  const [loading, setLoading] = useState(true)
  const [profileLoading, setProfileLoading] = useState(false)
  const [error, setError] = useState(null)

  const mountedRef = useRef(false)
  const activeUserRef = useRef(null)
  const requestIdRef = useRef(0)
  const authGenerationRef = useRef(0)

  /* =======================================================
     DERIVED USER STATE
  ======================================================= */

  const user = session?.user || null
  const userId = user?.id || null

  const profile =
    profileState.userId === userId
      ? profileState.data
      : null

  const isAuthenticated = Boolean(user)

  /* =======================================================
     USER VALIDATION
  ======================================================= */

  const isCurrentUser = useCallback(
    (id, generation) => {
      return (
        mountedRef.current &&
        activeUserRef.current === id &&
        (
          generation === undefined ||
          authGenerationRef.current === generation
        )
      )
    },
    []
  )

  /* =======================================================
     FETCH PROFILE
  ======================================================= */

  const fetchProfile = useCallback(
    async (
      id = activeUserRef.current,
      { force = true, silent = false } = {}
    ) => {
      if (!id || !isCurrentUser(id)) {
        return null
      }

      const generation = authGenerationRef.current
      const requestId = ++requestIdRef.current

      const cached = getCachedProfile(id)

      const canApply = () =>
        isCurrentUser(id, generation) &&
        requestIdRef.current === requestId

      setError(null)

      /* Restore cached profile immediately */

      if (cached && canApply()) {
        setProfileState({
          userId: id,
          data: cached.profile,
        })
      }

      /* Skip unnecessary database requests */

      if (!force && isCacheFresh(cached)) {
        setProfileLoading(false)

        return cached.profile
      }

      if (!silent || !cached) {
        setProfileLoading(true)
      }

      try {
        const data = await requestProfile(id)

        if (!canApply()) {
          return null
        }

        setProfileState({
          userId: id,
          data,
        })

        return data
      } catch (fetchError) {
        if (canApply()) {
          setError(
            fetchError.message ||
            "Unable to load profile."
          )

          console.error(
            "Profile fetch error:",
            fetchError
          )
        }

        return getCachedProfile(id)?.profile || null
      } finally {
        if (canApply()) {
          setProfileLoading(false)
        }
      }
    },
    [isCurrentUser]
  )

  /* =======================================================
     APPLY AUTH SESSION
  ======================================================= */

  const applySession = useCallback((nextSession) => {
    if (!mountedRef.current) return

    const nextUserId =
      nextSession?.user?.id || null

    const previousUserId =
      activeUserRef.current

    const userChanged =
      previousUserId !== nextUserId

    activeUserRef.current = nextUserId

    setSession(nextSession || null)

    /* Handle account changes safely */

    if (userChanged) {
      requestIdRef.current += 1
      authGenerationRef.current += 1

      setError(null)

      if (previousUserId) {
        clearProfileCache(previousUserId)
      }

      const cached = nextUserId
        ? getCachedProfile(nextUserId)
        : null

      setProfileState({
        userId: nextUserId,
        data: cached?.profile || null,
      })

      setProfileLoading(
        Boolean(nextUserId && !isCacheFresh(cached))
      )
    }

    /* Clear profile when logged out */

    if (!nextUserId) {
      setProfileState({
        userId: null,
        data: null,
      })

      setProfileLoading(false)
    }

    setLoading(false)
  }, [])

  /* =======================================================
     INITIALIZE AUTHENTICATION
  ======================================================= */

  useEffect(() => {
    mountedRef.current = true

    let disposed = false

    /*
      Supabase INITIAL_SESSION restores the saved session.

      TOKEN_REFRESHED updates authentication without
      sending another profile database request.

      Database requests are kept outside this callback.
    */

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => {
        if (disposed) return

        applySession(nextSession)
      }
    )

    return () => {
      disposed = true
      mountedRef.current = false

      requestIdRef.current += 1

      subscription.unsubscribe()
    }
  }, [applySession])

  /* =======================================================
     LOAD PROFILE ON USER CHANGE
  ======================================================= */

  useEffect(() => {
    if (!userId) return

    fetchProfile(userId, {
      force: false,
      silent: false,
    })

    return () => {
      requestIdRef.current += 1
    }
  }, [userId, fetchProfile])

  /* =======================================================
     SIGN UP
  ======================================================= */

  const signUp = useCallback(
    async ({
      email,
      password,
      fullName,
      mobile,
    }) => {
      setError(null)

      try {
        const { data, error } =
          await supabase.auth.signUp({
            email: email.trim(),
            password,

            options: {
              data: {
                full_name: fullName,
                mobile,
              },
            },
          })

        if (error) throw error

        return data
      } catch (signUpError) {
        if (mountedRef.current) {
          setError(
            signUpError.message ||
            "Unable to create account."
          )
        }

        throw signUpError
      }
    },
    []
  )

  /* =======================================================
     SIGN IN
  ======================================================= */

  const signIn = useCallback(
    async ({ email, password }) => {
      setError(null)

      try {
        const { data, error } =
          await supabase.auth.signInWithPassword({
            email: email.trim(),
            password,
          })

        if (error) throw error

        return data
      } catch (signInError) {
        if (mountedRef.current) {
          setError(
            signInError.message ||
            "Unable to sign in."
          )
        }

        throw signInError
      }
    },
    []
  )

  /* =======================================================
     SIGN OUT
  ======================================================= */

  const signOut = useCallback(async () => {
    const previousUserId =
      activeUserRef.current

    const generation =
      authGenerationRef.current

    setError(null)

    try {
      const { error } =
        await supabase.auth.signOut()

      if (error) throw error

      /*
        SIGNED_OUT normally clears the session.
        This also handles cases where the event
        has not yet been processed.
      */

      if (
        mountedRef.current &&
        activeUserRef.current === previousUserId &&
        authGenerationRef.current === generation
      ) {
        applySession(null)
      }
    } catch (signOutError) {
      if (mountedRef.current) {
        setError(
          signOutError.message ||
          "Unable to sign out."
        )
      }

      throw signOutError
    }
  }, [applySession])

  /* =======================================================
     UPDATE PROFILE
  ======================================================= */

  const updateProfile = useCallback(
    async (updates) => {
      const currentUserId =
        activeUserRef.current

      const generation =
        authGenerationRef.current

      if (!currentUserId) {
        throw new Error(
          "You must be signed in to update your profile."
        )
      }

      setError(null)

      /*
        Prevent accidental updates to protected fields.
        Database permissions must also enforce this.
      */

      const safeUpdates = { ...updates }

      delete safeUpdates.id
      delete safeUpdates.role
      delete safeUpdates.created_at

      try {
        const { data, error } = await supabase
          .from("profiles")
          .update(safeUpdates)
          .eq("id", currentUserId)
          .select("*")
          .single()

        if (error) throw error

        if (
          isCurrentUser(
            currentUserId,
            generation
          )
        ) {
          requestIdRef.current += 1

          saveProfileCache(
            currentUserId,
            data
          )

          setProfileState({
            userId: currentUserId,
            data,
          })

          setProfileLoading(false)
        }

        return data
      } catch (updateError) {
        if (
          isCurrentUser(
            currentUserId,
            generation
          )
        ) {
          setError(
            updateError.message ||
            "Unable to update profile."
          )
        }

        throw updateError
      }
    },
    [isCurrentUser]
  )

  /* =======================================================
     REFRESH PROFILE
  ======================================================= */

  const refreshProfile = useCallback(() => {
    return fetchProfile(
      activeUserRef.current,
      {
        force: true,
        silent: true,
      }
    )
  }, [fetchProfile])

  /* =======================================================
     CLEAR ERROR
  ======================================================= */

  const clearError = useCallback(() => {
    setError(null)
  }, [])

  /* =======================================================
     MEMOIZED CONTEXT
  ======================================================= */

  const contextValue = useMemo(
    () => ({
      // Authentication state

      user,
      profile,
      session,

      loading,
      profileLoading,
      isAuthenticated,
      error,

      // Authentication actions

      signUp,
      signIn,
      signOut,

      // Profile actions

      updateProfile,
      fetchProfile,
      refreshProfile,

      // Utilities

      clearError,
    }),
    [
      user,
      profile,
      session,

      loading,
      profileLoading,
      isAuthenticated,
      error,

      signUp,
      signIn,
      signOut,

      updateProfile,
      fetchProfile,
      refreshProfile,

      clearError,
    ]
  )

  /* =======================================================
     PROVIDER
  ======================================================= */

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  )
}

/* =========================================================
   AUTH HOOK
========================================================= */

export function useAuth() {
  const context = useContext(AuthContext)

  if (context === null) {
    throw new Error(
      "useAuth must be used within AuthProvider"
    )
  }

  return context
}