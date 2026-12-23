import { input, password } from "@inquirer/prompts";
import { client, save, forget } from "./auth.mjs";

async function login() {
  if (process.argv.includes("--forget")) {
    forget();
    console.log("UFUK session removed from this Mac.");
    return;
  }
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw Error("Interactive terminal required");
  console.log("UFUK AL-BASRA  •  Codex MCP\nSign in with your ufukalbasra.com account.");
  console.log("Your password goes only to UFUK's Supabase Auth. Your session is saved in macOS Keychain.");
  const email = (await input({ message: "UFUK email", required: true })).trim();
  const db = client();
  const { data, error } = await db.auth.signInWithPassword({
    email, password: await password({ message: "UFUK password (hidden)" }),
  });
  if (error || !data.session) {
    console.error("Sign-in failed. Check your UFUK account and connection, then reopen UFUK Login.command.");
    process.exitCode = 1;
    return;
  }
  save(data.session);
  console.log("Signed in. You can close this window and return to Codex.");
}
login().catch(() => { console.error("Login cancelled or Keychain unavailable."); process.exitCode = 1; });
