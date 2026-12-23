import { Entry } from "@napi-rs/keyring";
import { createClient } from "@supabase/supabase-js";
import lockfile from "proper-lockfile";
import { fileURLToPath } from "node:url";

const entry = new Entry("com.ufukalbasra.codex", "maintenance-session");
const missing = "سجّل دخولك من UFUK Login.command على جهازك، ثم أعد المحاولة. لا ترسل كلمة المرور في المحادثة.";
export function client() {
  return createClient(UFUK_URL, UFUK_PUBLIC_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export function save(session) {
  const { access_token, refresh_token, expires_at } = session;
  entry.setPassword(JSON.stringify({ access_token, refresh_token, expires_at }));
}

export function forget() {
  entry.deletePassword();
}

export async function context() {
  // A single refresh across all simultaneous Codex processes.
  const release = await lockfile.lock(fileURLToPath(new URL(".", import.meta.url)), {
    retries: { retries: 12, minTimeout: 100, maxTimeout: 1000 }, stale: 30000,
  });
  try {
    const stored = entry.getPassword();
    if (!stored) throw Error(missing);
    let session = JSON.parse(stored);
    const db = client();
    if (!session.expires_at || session.expires_at < Date.now() / 1000 + 120) {
      const { data, error } = await db.auth.refreshSession({ refresh_token: session.refresh_token });
      if (error || !data.session) throw Error(missing);
      session = data.session;
      save(session);
    }
    const { data, error } = await db.auth.getUser(session.access_token);
    if (error || !data.user) throw Error(missing);
    return {
      getUserId: () => data.user.id, getToken: () => session.access_token, isAuthenticated: () => true,
    };
  } finally { await release(); }
}
