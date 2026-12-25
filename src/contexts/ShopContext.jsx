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
import { useAuth } from "./AuthContext"

const ShopContext = createContext(null)

/* =========================================================
   CONFIGURATION
========================================================= */

const STORAGE_KEY = "khaatapro-current-shop"
const CACHE_DURATION = 5 * 60 * 1000

const shopCache = new Map()
const pendingRequests = new Map()
const cacheVersions = new Map()

/* =========================================================
   STORAGE HELPERS
========================================================= */

function getStorageKey(userId) {
  return `${STORAGE_KEY}:${userId}`
}

function readSavedShopId(userId) {
  if (!userId) return null

  try {
    return (
      localStorage.getItem(getStorageKey(userId)) ||
      localStorage.getItem("currentShopId")
    )
  } catch {
    return null
  }
}

function saveShopId(userId, id) {
  if (!userId) return

  try {
    const key = getStorageKey(userId)

    if (id) {
      localStorage.setItem(key, String(id))
    } else {
      localStorage.removeItem(key)
    }

    localStorage.removeItem("currentShopId")
  } catch {
    // Storage failure should not interrupt the workspace.
  }
}

/* =========================================================
   CACHE HELPERS
========================================================= */

function getCachedShops(userId) {
  if (!userId) return null

  return shopCache.get(userId) || null
}

function isCacheFresh(cache) {
  return Boolean(
    cache &&
    Date.now() - cache.timestamp < CACHE_DURATION
  )
}

function getCacheVersion(userId) {
  return cacheVersions.get(userId) || 0
}

function writeCache(userId, shops) {
  cacheVersions.set(
    userId,
    getCacheVersion(userId) + 1
  )

  shopCache.set(userId, {
    shops,
    timestamp: Date.now(),
  })
}

function clearCache(userId) {
  if (!userId) return

  shopCache.delete(userId)
  pendingRequests.delete(userId)

  cacheVersions.set(
    userId,
    getCacheVersion(userId) + 1
  )
}

function sameId(first, second) {
  return (
    first != null &&
    second != null &&
    String(first) === String(second)
  )
}

function resolveSelectedShop(shops, selectedId) {
  return (
    shops.find((shop) =>
      sameId(shop.id, selectedId)
    ) ||
    shops[0] ||
    null
  )
}

/* =========================================================
   DATABASE REQUEST
========================================================= */

async function requestShops(userId) {
  // Reuse an existing request instead of sending duplicates.

  if (pendingRequests.has(userId)) {
    return pendingRequests.get(userId)
  }

  const version = getCacheVersion(userId)

  const request = (async () => {
    const { data, error } = await supabase
      .from("shops")
      .select("*")
      .eq("owner_id", userId)
      .eq("is_active", true)
      .order("created_at", { ascending: true })

    if (error) throw error

    const shops = data || []

    // Do not overwrite newer mutations with stale results.
    if (version === getCacheVersion(userId)) {
      writeCache(userId, shops)
      return shops
    }

    return getCachedShops(userId)?.shops || []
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
   SHOP PROVIDER
========================================================= */

export function ShopProvider({ children }) {
  const {
    user,
    loading: authLoading,
  } = useAuth()

  const userId = user?.id || null

  const [workspace, setWorkspace] = useState(() => {
    const cached = getCachedShops(userId)
    const initialShops = cached?.shops || []

    return {
      ownerId: userId,
      shops: initialShops,
      selectedId: resolveSelectedShop(
        initialShops,
        readSavedShopId(userId)
      )?.id || null,
    }
  })

  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState(null)

  const requestId = useRef(0)
  const mountedRef = useRef(false)
  const activeUserRef = useRef(userId)
  const previousUserRef = useRef(null)

  activeUserRef.current = userId

  /* =======================================================
     OWNER-SCOPED WORKSPACE
  ======================================================= */

  const shops = useMemo(() => {
    return workspace.ownerId === userId
      ? workspace.shops
      : []
  }, [workspace, userId])

  const currentShop = useMemo(() => {
    if (workspace.ownerId !== userId) {
      return null
    }

    return (
      workspace.shops.find((shop) =>
        sameId(shop.id, workspace.selectedId)
      ) || null
    )
  }, [workspace, userId])

  const isCurrentUser = useCallback((ownerId) => {
    return (
      mountedRef.current &&
      activeUserRef.current === ownerId
    )
  }, [])

  /* =======================================================
     COMPONENT LIFECYCLE
  ======================================================= */

  useEffect(() => {
    mountedRef.current = true

    return () => {
      mountedRef.current = false
      requestId.current += 1
    }
  }, [])

  /* =======================================================
     SAVE SELECTED SHOP
  ======================================================= */

  useEffect(() => {
    if (
      userId &&
      workspace.ownerId === userId &&
      !loading
    ) {
      saveShopId(userId, workspace.selectedId)
    }
  }, [
    userId,
    workspace.ownerId,
    workspace.selectedId,
    loading,
  ])

  /* =======================================================
     FETCH SHOPS
  ======================================================= */

  const fetchShops = useCallback(
    async ({ force = true, silent = false } = {}) => {
      const ownerId = userId
      const currentRequest = ++requestId.current

      if (!ownerId) {
        setWorkspace({
          ownerId: null,
          shops: [],
          selectedId: null,
        })

        setLoading(false)
        setRefreshing(false)
        setError(null)

        return []
      }

      const cached = getCachedShops(ownerId)

      const canApply = () =>
        isCurrentUser(ownerId) &&
        requestId.current === currentRequest

      setError(null)

      if (cached) {
        setWorkspace((previous) => {
          const selectedId =
            previous.ownerId === ownerId
              ? previous.selectedId
              : readSavedShopId(ownerId)

          return {
            ownerId,
            shops: cached.shops,
            selectedId: resolveSelectedShop(
              cached.shops,
              selectedId
            )?.id || null,
          }
        })

        setLoading(false)
      }

      // Fresh cache: no additional database request.

      if (!force && isCacheFresh(cached)) {
        setRefreshing(false)
        return cached.shops
      }

      if (cached || silent) {
        setRefreshing(true)
      } else {
        setLoading(true)
      }

      try {
        const shopList = await requestShops(ownerId)

        if (!canApply()) return []

        setWorkspace((previous) => {
          const selectedId =
            previous.ownerId === ownerId
              ? previous.selectedId ||
                readSavedShopId(ownerId)
              : readSavedShopId(ownerId)

          return {
            ownerId,
            shops: shopList,
            selectedId: resolveSelectedShop(
              shopList,
              selectedId
            )?.id || null,
          }
        })

        return shopList
      } catch (fetchError) {
        if (canApply()) {
          setError(
            fetchError.message ||
            "Unable to load shops."
          )

          console.error(
            "Fetch shops error:",
            fetchError
          )
        }

        // Preserve available shops on network failure.
        return getCachedShops(ownerId)?.shops || []
      } finally {
        if (canApply()) {
          setLoading(false)
          setRefreshing(false)
        }
      }
    },
    [userId, isCurrentUser]
  )

  /* =======================================================
     INITIALIZE WORKSPACE
  ======================================================= */

  useEffect(() => {
    if (authLoading) return

    const previousUser = previousUserRef.current

    if (
      previousUser &&
      previousUser !== userId
    ) {
      clearCache(previousUser)
    }

    previousUserRef.current = userId

    fetchShops({
      force: false,
    })

    return () => {
      requestId.current += 1
    }
  }, [userId, authLoading, fetchShops])

  /* =======================================================
     SELECT SHOP
  ======================================================= */

  const selectShop = useCallback(
    (shopOrId) => {
      if (!userId) return null

      if (!shopOrId) {
        setWorkspace((previous) => {
          if (previous.ownerId !== userId) {
            return previous
          }

          return {
            ...previous,
            selectedId: null,
          }
        })

        saveShopId(userId, null)

        return null
      }

      const requestedId =
        typeof shopOrId === "object"
          ? shopOrId.id
          : shopOrId

      const selectedShop = shops.find((shop) =>
        sameId(shop.id, requestedId)
      )

      if (!selectedShop) {
        console.warn(
          "Invalid shop selection:",
          requestedId
        )

        return null
      }

      setWorkspace((previous) => {
        if (previous.ownerId !== userId) {
          return previous
        }

        return {
          ...previous,
          selectedId: selectedShop.id,
        }
      })

      saveShopId(userId, selectedShop.id)

      return selectedShop
    },
    [userId, shops]
  )

  /* =======================================================
     CREATE SHOP
  ======================================================= */

  const createShop = useCallback(
    async (shopData) => {
      const ownerId = userId

      if (!ownerId) {
        throw new Error(
          "You must be signed in to create a shop."
        )
      }

      const { data, error } = await supabase
        .from("shops")
        .insert({
          ...shopData,
          owner_id: ownerId,
          is_active: true,
        })
        .select("*")
        .single()

      if (error) throw error

      if (!isCurrentUser(ownerId)) {
        return data
      }

      const cached = getCachedShops(ownerId)
      const previousShops = cached?.shops || []

      const nextShops = [
        ...previousShops.filter(
          (shop) => !sameId(shop.id, data.id)
        ),
        data,
      ]

      writeCache(ownerId, nextShops)

      setWorkspace((previous) => {
        if (previous.ownerId !== ownerId) {
          return previous
        }

        return {
          ownerId,
          shops: nextShops,
          selectedId: resolveSelectedShop(
            nextShops,
            previous.selectedId
          )?.id || null,
        }
      })

      return data
    },
    [userId, isCurrentUser]
  )

  /* =======================================================
     UPDATE SHOP
  ======================================================= */

  const updateShop = useCallback(
    async (id, updates) => {
      const ownerId = userId

      if (!ownerId) {
        throw new Error(
          "You must be signed in to update a shop."
        )
      }

      // Prevent accidental changes to ownership.

      const safeUpdates = { ...updates }

      delete safeUpdates.id
      delete safeUpdates.owner_id
      delete safeUpdates.created_at

      const { data, error } = await supabase
        .from("shops")
        .update(safeUpdates)
        .eq("id", id)
        .eq("owner_id", ownerId)
        .eq("is_active", true)
        .select("*")
        .single()

      if (error) throw error

      if (!isCurrentUser(ownerId)) {
        return data
      }

      const cached = getCachedShops(ownerId)

      const nextShops = (cached?.shops || [])
        .map((shop) =>
          sameId(shop.id, id) ? data : shop
        )
        .filter((shop) => shop.is_active !== false)

      writeCache(ownerId, nextShops)

      setWorkspace((previous) => {
        if (previous.ownerId !== ownerId) {
          return previous
        }

        return {
          ownerId,
          shops: nextShops,
          selectedId: resolveSelectedShop(
            nextShops,
            previous.selectedId
          )?.id || null,
        }
      })

      return data
    },
    [userId, isCurrentUser]
  )

  /* =======================================================
     DELETE SHOP — SOFT DELETE
  ======================================================= */

  const deleteShop = useCallback(
    async (id) => {
      const ownerId = userId

      if (!ownerId) {
        throw new Error(
          "You must be signed in to delete a shop."
        )
      }

      const { error } = await supabase
        .from("shops")
        .update({
          is_active: false,
        })
        .eq("id", id)
        .eq("owner_id", ownerId)

      if (error) throw error

      if (!isCurrentUser(ownerId)) {
        return true
      }

      const cached = getCachedShops(ownerId)

      const remainingShops = (
        cached?.shops || []
      ).filter(
        (shop) => !sameId(shop.id, id)
      )

      writeCache(ownerId, remainingShops)

      setWorkspace((previous) => {
        if (previous.ownerId !== ownerId) {
          return previous
        }

        return {
          ownerId,
          shops: remainingShops,
          selectedId: resolveSelectedShop(
            remainingShops,
            previous.selectedId
          )?.id || null,
        }
      })

      return true
    },
    [userId, isCurrentUser]
  )

  /* =======================================================
     BACKGROUND REFRESH
  ======================================================= */

  const refreshShops = useCallback(() => {
    return fetchShops({
      force: true,
      silent: true,
    })
  }, [fetchShops])

  /* =======================================================
     COMPUTED STATE
  ======================================================= */

  const hasShops = shops.length > 0

  const isLoading = Boolean(
    authLoading ||
    loading ||
    (userId && workspace.ownerId !== userId)
  )

  /* =======================================================
     MEMOIZED CONTEXT
  ======================================================= */

  const contextValue = useMemo(
    () => ({
      shops,
      currentShop,

      loading: isLoading,
      refreshing,
      error,

      hasShops,
      shopCount: shops.length,

      selectShop,

      // Backward compatibility.
      setCurrentShop: selectShop,

      createShop,
      updateShop,
      deleteShop,

      fetchShops,
      refreshShops,
    }),
    [
      shops,
      currentShop,
      isLoading,
      refreshing,
      error,
      hasShops,
      selectShop,
      createShop,
      updateShop,
      deleteShop,
      fetchShops,
      refreshShops,
    ]
  )

  return (
    <ShopContext.Provider value={contextValue}>
      {children}
    </ShopContext.Provider>
  )
}

/* =========================================================
   SHOP HOOK
========================================================= */

export function useShop() {
  const context = useContext(ShopContext)

  if (context === null) {
    throw new Error(
      "useShop must be used within ShopProvider"
    )
  }

  return context
}