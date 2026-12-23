# UFUK for Codex on macOS

The local stdio server shares the 27 store tools and 10 maintenance tools from
`src/lib/mcp/index.ts` with the hosted MCP. It adds local PDF export. It does
not use the legacy `mcp-server` service-role implementation.

## Setup

Use Node 24, npm and Google Chrome. From the repository root run

```sh
npm ci
cd codex-mcp
npm ci
npm run build
npm run login
codex mcp add ufuk-al-basra -- "$(command -v node)" "$PWD/dist/server.mjs"
node check.mjs
```

Use a stable directory for the runtime. To run independently of the checkout,
copy `dist/`, `package.json`, `package-lock.json`, `check.mjs` and
`UFUK Login.command` into a private directory and run `npm ci` there before
registering that path. The double-click launcher assumes Node at /usr/local/bin/node.
Rebuild after changes. Start a fresh Codex session to pick up the tool list.

The interactive sign-in uses the public UFUK Supabase client on this Mac.
Only session tokens and expiry are stored in the user's macOS Keychain. Never
supply passwords to MCP tools. Calls authenticate the session with Supabase
and database access uses the caller's token. Refresh is serialized between
processes. To disconnect, use `codex mcp remove ufuk-al-basra` and run
`node dist/login.mjs --forget` to clear the local credential. Use account
session management to revoke active sessions server-side.

## Tools

Use `maintenance_summary` for totals and `list_maintenance_devices` for
filtered, paginated searches. Look up an exact device and its timeline with
`get_maintenance_device`. A receipt is recorded once by the database on
`create_maintenance_device`. Use `record_maintenance_event` for movements
and status. Use `update_maintenance_device` for corrections. Deletion through
`delete_maintenance_device` requires explicit confirmation. Pass the exact
updated_at for edits and deletions. Read `list_maintenance_changes` before
`restore_maintenance_change`. The database retains only the last ten changes.

Reports take 1–100 distinct device IDs in print order.
`get_maintenance_report_data` returns the selected rows. The local
`export_maintenance_pdf` tool uses the website's PDF code in an offline Chrome
page and writes a new private file under Documents/UFUK Reports. Supported
kinds are in, out, sent, received, custom (title required, up to 120 characters),
summary and timeline. PDF generation does not move devices. The local
datasheet tool accepts storage uploads or base64 rather than fetching arbitrary URLs.

## Hosted build

The dashboard build generates `supabase/functions/mcp/index.ts`.
Refresh the manifest with `node_modules/.bin/lovable-mcp-extract-manifest .`
from the repository root. For the Supabase editor run
`node codex-mcp/build-edge.mjs` from the root and use
`codex-mcp/dist/edge.js` as the source of function mcp. The self-contained
build uses the same definition and the project OAuth issuer. No keys are
included. The hosted handler requires an OAuth access token with a client
claim and enforces maintenance permissions on each call. The local connection
is independent of the hosted OAuth client setup.
