import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL ?? "";
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY ?? "";

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

// Fallback values keep the app bootable so it can show a setup message.
// Real requests only work when the two VITE_ variables above are set.
export const supabase = createClient(
  supabaseUrl || "https://placeholder.supabase.co",
  supabaseAnonKey || "placeholder-anon-key",
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  },
);

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL ||
  `${supabaseUrl || "https://placeholder.supabase.co"}/functions/v1/api`
).replace(/\/+$/, "");
