import {
  useLayoutEffect,
  useRef,
  useState,
  useCallback,
} from "react"

import {
  Outlet,
  Navigate,
  useLocation,
} from "react-router-dom"

import { useAuth } from "@/contexts/AuthContext"
import { useShop } from "@/contexts/ShopContext"

import { Sidebar } from "./Sidebar"
import { Header } from "./Header"

/* =========================================================
   WORKSPACE LOADER
========================================================= */

function WorkspaceLoader() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading KhaataPro"
      className="
        flex min-h-[100dvh] w-full
        items-center justify-center
        overflow-hidden
        bg-[#f5f6f3]
        dark:bg-[#171a19]
      "
    >
      <div className="kp-loader-content flex flex-col items-center">

        {/* Logo and rotating ring */}

        <div className="relative flex h-[88px] w-[88px] items-center justify-center">

          <div
            className="
              absolute inset-0 rounded-full
              border-2 border-[#dfe5d9]
              dark:border-[#343d35]
            "
          />

          <div
            className="
              kp-loader-ring
              absolute inset-0 rounded-full
              border-2 border-transparent
              border-t-[#607b36]
              dark:border-t-[#b6d28e]
            "
          />

          <div className="flex h-[72px] w-[72px] items-center justify-center overflow-hidden rounded-full bg-white">
            <img
              src="/Logo/hh.png"
              alt="KhaataPro"
              draggable={false}
              className="h-full w-full select-none object-cover"
            />
          </div>

        </div>

        {/* Brand name */}

        <h1
          className="
            mt-5 select-none
            text-[19px] font-bold
            tracking-[0.10em]
            text-[#35432b]
            dark:text-[#e2e9dc]
          "
        >
          KHAATAPRO
        </h1>

      </div>

      <style>{`
        .kp-loader-content {
          animation: kp-loader-enter 350ms
            cubic-bezier(0.22, 1, 0.36, 1) both;
        }

        .kp-loader-ring {
          animation: kp-loader-rotate 1.2s
            linear infinite;
          will-change: transform;
        }

        @keyframes kp-loader-enter {
          from {
            opacity: 0;
            transform: scale(0.96);
          }

          to {
            opacity: 1;
            transform: scale(1);
          }
        }

        @keyframes kp-loader-rotate {
          to {
            transform: rotate(360deg);
          }
        }

        @media (prefers-reduced-motion: reduce) {
          .kp-loader-content,
          .kp-loader-ring {
            animation: none;
          }
        }
      `}</style>
    </div>
  )
}

/* =========================================================
   APP LAYOUT
========================================================= */

export function AppLayout() {
  const { user, loading: authLoading } = useAuth()
  const { loading: shopLoading } = useShop()

  const location = useLocation()
  const mainRef = useRef(null)

  const [sidebarOpen, setSidebarOpen] = useState(false)

  /* =======================================================
     SIDEBAR CONTROLS
  ======================================================= */

  const openSidebar = useCallback(() => {
    setSidebarOpen(true)
  }, [])

  const closeSidebar = useCallback(() => {
    setSidebarOpen(false)
  }, [])

  /* =======================================================
     RESET SCROLL ON PAGE NAVIGATION
  ======================================================= */

  useLayoutEffect(() => {
    const main = mainRef.current

    if (main) {
      main.scrollTop = 0
      main.scrollLeft = 0
    }

    setSidebarOpen(false)
  }, [
    location.pathname,
    authLoading,
    shopLoading,
  ])

  /* =======================================================
     AUTHENTICATION
  ======================================================= */

  if (authLoading) {
    return <WorkspaceLoader />
  }

  if (!user) {
    return <Navigate to="/login" replace />
  }

  if (shopLoading) {
    return <WorkspaceLoader />
  }

  /* =======================================================
     WORKSPACE
  ======================================================= */

  return (
    <div
      className="
        relative flex h-[100dvh] w-full
        overflow-hidden
        bg-[#f5f6f3]
        text-slate-900
        dark:bg-[#171a19]
        dark:text-[#edf0ed]
      "
    >
      {/* SIDEBAR */}

      <Sidebar
        open={sidebarOpen}
        onClose={closeSidebar}
      />

      {/* WORKSPACE CONTENT */}

      <div
        className="
          relative flex
          min-h-0 min-w-0
          flex-1 flex-col
          overflow-hidden
        "
      >
        {/* HEADER */}

        <div
          className="
            relative z-30 shrink-0
            border-b border-[#e2e5df]
            bg-white
            dark:border-[#303632]
            dark:bg-[#1c201e]
          "
        >
          <Header onMenuClick={openSidebar} />
        </div>

        {/* MAIN SCROLLABLE CONTENT */}

        <main
          ref={mainRef}
          id="workspace-content"
          className="
            min-h-0 min-w-0 flex-1
            overflow-x-hidden
            overflow-y-auto
            overscroll-y-contain
            bg-[#f5f6f3]
            dark:bg-[#171a19]
          "
        >
          <div
            className="
              mx-auto min-h-full w-full
              max-w-[1800px]
              px-2.5 py-3
              sm:px-3 sm:py-4
              lg:px-4
              xl:px-6 xl:py-5
            "
          >
            <Outlet />
          </div>
        </main>
      </div>

      {/* WORKSPACE STYLES */}

      <style>{`
        #workspace-content {
          scrollbar-width: thin;
          scrollbar-color: #c8cec5 transparent;
          scroll-behavior: auto;
        }

        #workspace-content::-webkit-scrollbar {
          width: 5px;
          height: 5px;
        }

        #workspace-content::-webkit-scrollbar-track {
          background: transparent;
        }

        #workspace-content::-webkit-scrollbar-thumb {
          background: #c8cec5;
          border-radius: 999px;
        }

        #workspace-content::-webkit-scrollbar-thumb:hover {
          background: #a9b3a5;
        }

        .dark #workspace-content {
          scrollbar-color: #414943 transparent;
        }

        .dark #workspace-content::-webkit-scrollbar-thumb {
          background: #414943;
        }

        .dark #workspace-content::-webkit-scrollbar-thumb:hover {
          background: #59645c;
        }

        @media (max-width: 640px) {
          #workspace-content::-webkit-scrollbar {
            width: 3px;
          }
        }
      `}</style>
    </div>
  )
}