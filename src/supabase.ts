import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  supabaseConfig,
  isSupabaseConfigured,
  getStoredSupabaseConfig,
  saveStoredSupabaseConfig,
  clearStoredSupabaseConfig,
  SUPABASE_STORAGE_KEY,
  SUPABASE_SQL_SETUP,
  type SupabaseConfig,
} from "./config/supabaseConfig";

let client: SupabaseClient | null = null;

if (isSupabaseConfigured(supabaseConfig)) {
  try {
    client = createClient(supabaseConfig.url, supabaseConfig.publishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    });
  } catch (err) {
    console.error("[Guru] Supabase initialization error:", err);
  }
}

export const supabase = client;

export {
  supabaseConfig,
  isSupabaseConfigured,
  getStoredSupabaseConfig,
  saveStoredSupabaseConfig,
  clearStoredSupabaseConfig,
  SUPABASE_STORAGE_KEY,
  SUPABASE_SQL_SETUP,
  type SupabaseConfig,
};
