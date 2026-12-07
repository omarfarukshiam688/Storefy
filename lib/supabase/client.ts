import { createBrowserClient } from "@supabase/ssr";

import { validatePublicEnv } from "@/lib/env";

export function createClient() {
  const env = validatePublicEnv();
  return createBrowserClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}
