import { createClient } from "@supabase/supabase-js"

/* =========================================================
   ENVIRONMENT CONFIGURATION
========================================================= */

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim()
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()

/* =========================================================
   ENVIRONMENT VALIDATION
========================================================= */

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    "Missing Supabase configuration. Please check VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your .env file."
  )
}

/* =========================================================
   SUPABASE CLIENT
========================================================= */

export const supabase = createClient(
  supabaseUrl,
  supabaseAnonKey,
  {
    auth: {
      // Restore login after browser refresh or reopen.
      persistSession: true,

      // Automatically refresh expired access tokens.
      autoRefreshToken: true,

      // Handle authentication callback URLs.
      detectSessionInUrl: true,

      // Secure authentication exchange.
      flowType: "pkce",
    },

    realtime: {
      params: {
        eventsPerSecond: 5,
      },
    },
  }
)