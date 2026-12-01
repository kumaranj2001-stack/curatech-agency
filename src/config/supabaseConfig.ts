/* ── Supabase Configuration ────────────────────────────────────────────────
   Backend URL & Publishable API Key configuration.
   Can be set via environment variables (VITE_SUPABASE_* / NEXT_PUBLIC_SUPABASE_*)
   or saved/modified in the local browser via localStorage.                   */

export interface SupabaseConfig {
  url: string;
  publishableKey: string;
}

export const SUPABASE_STORAGE_KEY = "guru_pharma_supabase_config";

export const DEFAULT_SUPABASE_URL = "https://doacmjtzpdjeynnpsfxk.supabase.co";
export const DEFAULT_SUPABASE_KEY = "sb_publishable_Gfc3LUpvyT0SWqQqAf0e8w_J_P2vKXg";

export const EMPTY_SUPABASE_CONFIG: SupabaseConfig = {
  url: DEFAULT_SUPABASE_URL,
  publishableKey: DEFAULT_SUPABASE_KEY,
};

/**
 * Retrieves the current Supabase configuration stored in the local browser
 * or environment variables, falling back to the configured project credentials.
 */
export function getStoredSupabaseConfig(): SupabaseConfig {
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      const raw = localStorage.getItem(SUPABASE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          return {
            url: String(parsed.url || DEFAULT_SUPABASE_URL).trim(),
            publishableKey: String(parsed.publishableKey || DEFAULT_SUPABASE_KEY).trim(),
          };
        }
      }
    } catch (e) {
      console.error("[Guru] Failed to read Supabase credentials from browser localStorage", e);
    }
  }

  const env = (import.meta as unknown as { env?: Record<string, string> }).env || {};
  return {
    url: String(env.VITE_SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL || DEFAULT_SUPABASE_URL).trim(),
    publishableKey: String(env.VITE_SUPABASE_ANON_KEY || env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || DEFAULT_SUPABASE_KEY).trim(),
  };
}

/**
 * Saves Supabase configuration to the browser's localStorage.
 */
export function saveStoredSupabaseConfig(config: Partial<SupabaseConfig>): SupabaseConfig {
  const current = getStoredSupabaseConfig();
  const next: SupabaseConfig = {
    url: String(config.url !== undefined ? config.url : current.url).trim(),
    publishableKey: String(config.publishableKey !== undefined ? config.publishableKey : current.publishableKey).trim(),
  };

  if (typeof window !== "undefined" && window.localStorage) {
    try {
      localStorage.setItem(SUPABASE_STORAGE_KEY, JSON.stringify(next));
    } catch (e) {
      console.error("[Guru] Failed to save Supabase config to browser localStorage", e);
    }
  }
  return next;
}

/**
 * Resets Supabase credentials back to default project keys.
 */
export function clearStoredSupabaseConfig(): void {
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      localStorage.removeItem(SUPABASE_STORAGE_KEY);
    } catch {
      /* ignore */
    }
  }
}

/**
 * Checks whether Supabase is configured with valid URL & Key.
 */
export function isSupabaseConfigured(config?: SupabaseConfig): boolean {
  const cfg = config || getStoredSupabaseConfig();
  return Boolean(
    cfg.url &&
    cfg.url.startsWith("https://") &&
    cfg.publishableKey &&
    cfg.publishableKey.length > 10
  );
}

export const supabaseConfig: SupabaseConfig = getStoredSupabaseConfig();

/**
 * SQL Setup script to initialize the sync table in Supabase SQL editor.
 */
export const SUPABASE_SQL_SETUP = `-- =======================================================
-- Guru Pharma Agency ERP — Supabase Database Setup Script
-- Safe to run repeatedly (100% idempotent)
-- =======================================================

CREATE TABLE IF NOT EXISTS public.agency_sync (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable full replica identity for realtime broadcasting
ALTER TABLE public.agency_sync REPLICA IDENTITY FULL;

-- Enable Row Level Security (RLS)
ALTER TABLE public.agency_sync ENABLE ROW LEVEL SECURITY;

-- Allow public read & write access for authenticated & anonymous users
DROP POLICY IF EXISTS "Allow anon all on agency_sync" ON public.agency_sync;
CREATE POLICY "Allow anon all on agency_sync"
  ON public.agency_sync
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- Safe idempotent Realtime publication enrollment (prevents ERROR 42710)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'agency_sync'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.agency_sync;
  END IF;
END $$;
`;
