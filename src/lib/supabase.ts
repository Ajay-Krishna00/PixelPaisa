import { createClient } from "@supabase/supabase-js";

/**
 * Same Supabase project as SafeBite (see safeBite/lib/supabase.ts), so
 * `auth.users` — and every account — is shared between the two apps.
 *
 * Two deliberate differences from SafeBite's client:
 *
 *   db.schema      PixelPaisa's tables live in their own `pixelpaisa` schema
 *                  rather than `public`, so SafeBite's tables stay untouched.
 *                  Requires `pixelpaisa` to be listed under
 *                  Settings -> API -> Exposed schemas in the dashboard.
 *
 *   detectSessionInUrl  true here (false in the RN app) so email-confirmation
 *                       and recovery links land correctly in a browser.
 */

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!url || !anonKey) {
  throw new Error(
    "Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY. Copy .env.example to .env.local.",
  );
}

export const supabase = createClient(url, anonKey, {
  db: { schema: "pixelpaisa" },
  auth: {
    storage: window.localStorage,
    storageKey: "pixelpaisa.auth",
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true,
  },
});
