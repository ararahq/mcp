# AraraHQ MCP

Official WhatsApp MCP server (Model Context Protocol) for AraraHQ. It connects an AI agent to your company WhatsApp: talk to your whole base, see what came back, answer who replied.

AraraHQ: WhatsApp for Brazilian companies. Team inbox with AI, campaigns and systems connected through the API.

Node.js is the only implementation, OAuth is the authentication boundary, and both the npm scope and public repository are owned by AraraHQ: [`@ararahq/mcp`](https://www.npmjs.com/package/@ararahq/mcp) and [`ararahq/mcp`](https://github.com/ararahq/mcp).

## What it exposes

Nine everyday tools, on purpose. An agent works better with a few actions that accept what a person knows by heart (a name, a phone in any format) and resolve the rest.

The **directory connector** (the hosted server, and any install with `ARARA_TOOL_SURFACE=public`) leaves `broadcast` out and does not register operator tools. Mass send comes back with `ARARA_ENABLE_BROADCAST=true`, without a code change. The table below is the full local list. Stdio keeps that list when `ARARA_TOOL_SURFACE` is unset, so existing local clients do not lose a tool. See [docs/directory-submission](docs/directory-submission/README.md).

| Tool                | What it does                                                                                                          |
| ------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `whoami`            | Who is authenticated, which organization sends, plan and wallet balance.                                              |
| `send_whatsapp`     | One message to one person: free text inside the 24h window, or an approved template with variables any time.          |
| `broadcast`         | One approved template to up to 1000 people as a campaign. Dry run by default (preview and cost), and scheduling.      |
| `campaign_report`   | Recent campaigns, or the full report of one: sent, delivered, read, clicked, replied, converted, blocked, cost.       |
| `check_status`      | Did it arrive, and at what second was it sent, delivered and read? Is the 24h window open? Was the template approved? |
| `create_template`   | Submit a template for Meta approval, with header, footer, samples and up to 2 buttons.                                |
| `save_contacts`     | Create or update up to 1000 contacts so you can message by name.                                                      |
| `opt_out`           | Record that someone asked to stop. Every later send to them is blocked.                                               |
| `read_conversation` | The raw message timeline with one person, newest first, with the exact time of each send, delivery and read.          |

Automations (flows that react to a trigger and send on their own) add eight more:

| Tool                        | What it does                                                                                                  |
| --------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `list_automations`          | Every automation with trigger, steps, active state, cost per run and run stats.                               |
| `get_automation`            | One automation in full.                                                                                       |
| `list_automation_templates` | Approved templates a step may use, with unit price and charge button, plus the price of a session message.    |
| `create_automation`         | Create a flow (message, wait, condition, tag, question, wait_payment). Always born inactive; never activates. |
| `update_automation`         | Replace the whole definition of a flow. Does not change whether it is active.                                 |
| `set_automation_active`     | Turn a flow on or off. Turning on is a dry run by default: flow and cost first, `dryRun=false` to go live.    |
| `delete_automation`         | Permanently delete a flow. Dry run by default.                                                                |
| `list_automation_runs`      | Who went through a flow, or the event trail of one run ("why did this person stop here?").                    |

The rest of the dashboard comes in 27 more tools. They reach routes that take the OAuth sign-in or an ADMIN API key; a narrower key gets `ADMIN_ACCESS_REQUIRED` with what to change. Only a signed-in person can invite, change, remove or revoke in the team, and manage API keys: with an API key, `ADMIN` included, the API refuses these and the team tools answer `SIGN_IN_REQUIRED`.

| Area                  | Tools                                                                                                                                                                                                    |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Inbox and attendance  | `list_conversations`, `assign_conversation`, `close_conversation`, `list_attendance_queues`, `save_attendance_queue`, `delete_attendance_queue`, `get_attendance_settings`, `update_attendance_settings` |
| Appointment reminders | `schedule_reminders`, `list_reminders`, `cancel_reminder`, `get_reminder_rules`, `set_reminder_rules`                                                                                                    |
| Team                  | `list_team`, `invite_members`, `change_member_role`, `remove_member`, `revoke_invitation`                                                                                                                |
| Tracked links         | `list_links`, `get_link`, `create_short_link`, `link_audience`                                                                                                                                           |
| WhatsApp numbers      | `list_numbers`, `connect_own_number`, `request_new_number`, `number_connection_status`, `finish_number_connection`                                                                                       |

Account ownership stays in the dashboard: no tool changes the profile, password or MFA, hands the account over or deletes it, and the API refuses those routes to agent tokens too. `request_new_number` is marked destructive and open-world because the carrier charges the line when it is reserved. `connect_own_number` returns a Meta sign-up link that a person has to open.

Resources (`arara://organization`, `arara://templates/approved`, `arara://campaigns/recent`, `arara://channels`) give read-only context without a tool call. Prompts `plan_broadcast`, `campaign_review` and `reply_to_responses` package the three everyday flows and always stop for approval before a write. `plan_broadcast` is registered only when `broadcast` is.

Every tool returns both human-readable content and stable structured content. Write tools carry MCP safety annotations. Credentials never appear in tool inputs or output.

Operator tools (`create_api_key`, `list_api_keys`, `revoke_api_key`, `list_templates`, `delete_template`, `template_health`, `list_failures`, `get_balance`, `add_credit`, `remove_credit`, `list_transactions`) exist for the AraraHQ team only. The full surface registers them, and an e-mail allowlist (`ARARA_OPERATOR_EMAILS`) still refuses every call from anyone else. The directory connector does not register them unless `ARARA_ENABLE_OPERATOR_TOOLS=true`.

Every tool has a human-readable `title`. Hints follow the tool: a WhatsApp send is `destructiveHint: true` and `openWorldHint: true`; a read of the account is `readOnlyHint: true` and `openWorldHint: false`.

## Sales CRM (AraraHQ team only)

Four tools let someone who sells for AraraHQ work the sales CRM from the conversation. They are registered only when `GET /v1/admin/staff/crm/eu` answers 200 for the signed-in person, so customers never see them; the API also refuses every CRM route to anyone outside the team. If that check fails or takes more than 1.5s, the tools are absent and the rest of the connector is unchanged.

| Tool                 | What it does                                                                                               |
| -------------------- | ---------------------------------------------------------------------------------------------------------- |
| `crm_list_accounts`  | Accounts with owner, stage, situation and next action; filter by text, date or missing next action.        |
| `crm_get_account`    | One account by name or id: people, next action and recent history.                                         |
| `crm_set_next_steps` | Set the next action of up to 100 accounts. Dry run by default; without `text` only the date changes.       |
| `crm_log_activity`   | Record a contact or note on an account, never in the future. It does not recalculate the next action date. |

A name that fits more than one record returns the options. Writes accept an id or the full name. Nothing here deletes, marks as lost, changes owner, values or commission.

## Panels (MCP Apps)

Four tools ship an interactive panel that hosts with MCP Apps support (Claude Desktop, claude.ai, ChatGPT, VS Code) render inline. Every panel reads the same structured content the text fallback uses, so clients without panel support lose nothing.

| Tool                | Panel                                                                                        |
| ------------------- | -------------------------------------------------------------------------------------------- |
| `campaign_report`   | Funnel with animated bars, headline numbers, block reasons, live refresh while sending.      |
| `broadcast`         | Phone mockup of the rendered message, audience and cost, approve button, then live delivery. |
| `check_status`      | Delivery timeline (accepted, sent, delivered, read) that polls until a final state.          |
| `read_conversation` | Chat thread with an inline reply box that calls `send_whatsapp`.                             |

Panels are single-file HTML bundles (about 15 KB each) built by `scripts/build-ui.mjs` into `build/ui/` and served as `ui://arara/<panel>.html` resources with the `text/html;profile=mcp-app` MIME type. They speak the MCP Apps protocol through a small postMessage bridge of their own (`src/ui/app/bridge.ts`), call tools through the host and hand follow-ups back to the chat; they never hold credentials.

## Local installation

Requires Node.js 20 or newer.

```bash
npx -y @ararahq/mcp login
npx -y @ararahq/mcp status
```

The device authorization flow opens AraraHQ in the browser. Access and refresh tokens are stored in the operating-system keychain, never in a project file or client configuration.

Configure an MCP client with stdio:

```json
{
  "mcpServers": {
    "ararahq": {
      "command": "npx",
      "args": ["-y", "@ararahq/mcp", "--stdio"]
    }
  }
}
```

That block is the full local surface. The directory connector (no mass send, no operator tools) is the same command with `ARARA_TOOL_SURFACE=public`, which is what `.mcp.json`, `mcp.json` and the Cursor deeplink install:

[Add the public connector to Cursor](cursor://anysphere.cursor-deeplink/mcp/install?name=ararahq&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsIkBhcmFyYWhxL21jcCIsIi0tc3RkaW8iXSwiZW52Ijp7IkFSQVJBX1RPT0xfU1VSRkFDRSI6InB1YmxpYyJ9fQ%3D%3D)

The hosted URL for Claude and ChatGPT is `https://mcp.ararahq.com/mcp` (OAuth). A Cursor install of that remote endpoint is [this deeplink](cursor://anysphere.cursor-deeplink/mcp/install?name=ararahq&config=eyJ1cmwiOiJodHRwczovL21jcC5hcmFyYWhxLmNvbS9tY3AifQ%3D%3D). Browser origins other than claude.ai and chatgpt.com are still refused; desktop clients that omit `Origin` are not.

Useful diagnostics:

```bash
npx -y @ararahq/mcp doctor
npx -y @ararahq/mcp tools
npx -y @ararahq/mcp logout
```

## Hosted transport

The hosted server uses stateless MCP Streamable HTTP at `POST /mcp`. It accepts OAuth bearer tokens only in the `Authorization` header. Query-string credentials, API-key tool arguments, legacy SSE endpoints, permissive CORS and debug endpoints do not exist.

One Web Standard handler (`src/transports/web.ts`) serves the hosted runtime: host and origin allowlists, the OAuth challenge, the protected resource metadata and the panel assets. The bearer is resolved to an identity once per minute per token (Cache API on Workers; only a token fingerprint and the name and e-mail are stored), and rate limits are counted per authenticated user, not per IP. `ARARA_TOOL_SURFACE=public` in `wrangler.jsonc` is the directory tool list. Unset, the hosted fallback is still `public`.

**Cloudflare Workers** is the production target. `wrangler.jsonc` declares the assets binding for the panels, a rate limiter and the public variables; the native keychain module is aliased to a stub so it never enters the bundle. A merge on `main` deploys through `.github/workflows/deploy.yml` once `CLOUDFLARE_API_TOKEN` exists.

```bash
npm run cf:dev      # wrangler dev on http://127.0.0.1:8787
npm run cf:deploy   # build + wrangler deploy to mcp.ararahq.com (and the workers.dev fallback)
```

For local runs of the hosted mode, use `npm run cf:dev`: it is the same Worker, on your machine.

Protected Resource Metadata is served at:

- `/.well-known/oauth-protected-resource`
- `/.well-known/oauth-protected-resource/mcp`

AraraHQ currently issues installed-client OAuth tokens through its device authorization flow. Hosted clients must supply a valid AraraHQ OAuth bearer token; the MCP does not proxy credentials or mint tokens.

## Behavior worth knowing

- `to` accepts a phone in any spelling or a saved contact name. Brazilian numbers get `+55` and the ninth digit when missing. An ambiguous name fails with the candidates instead of guessing.
- Free text outside the 24h window is refused by Meta. `send_whatsapp` turns that refusal into a list of your approved templates.
- `broadcast` never drops recipients silently: names that do not resolve are returned next to the campaign id.
- Message acceptance means queued, not delivered. Delivery is checked with `check_status`.
- Message sends, campaigns and single appointments carry an `Idempotency-Key`, so a retry does not send twice. Other writes are not retried unless repeating them has the same effect. A limit that asks for a long wait is handed back instead of retried.
- A send can be accepted and still wait for wallet balance or for the number's messaging limit; `send_whatsapp` says so.
- `set_automation_active` (when turning on) and `delete_automation` follow the same dry-run contract as `broadcast`: nothing happens until `dryRun` is false. `create_automation` cannot activate a flow.
- Automation payloads are checked locally for shape (lowercase wire values, step types, at most two branching levels); business rules stay with the API, whose refusal sentence is returned as is. A bare 403 becomes `AUTOMATIONS_PERMISSION_REQUIRED` with where to enable the permission.
- `broadcast` is a dry run unless `dryRun` is false. The preview resolves names, renders the template with the first contact's variables and calls the cost estimator, so approval happens with the real numbers.

## Development

```bash
npm ci
npm run check
npm audit --omit=dev
npm pack --dry-run
```

The npm package runs over stdio. Streamable HTTP is the hosted Worker (`npm run cf:dev` locally). Override the API only for controlled environments with `ARARA_API_URL`.

The former unscoped package `ararahq-mcp` is the frozen v4 distribution. Version 5 was an Atendimento-oriented rewrite that never matched the product; version 6 introduced the broadcast-first server described here.

## Security

- OAuth tokens remain server-side and are redacted by design.
- External HTTP requests have explicit timeouts.
- Retries are limited to safe methods or requests carrying an idempotency key and honor `Retry-After`.
- All consumed API payloads are validated before fields are used.
- Hosted requests are rate-limited and checked against explicit host and origin allowlists.
- Automation trigger URLs carry a token and are never returned by any tool.
- No telemetry is collected by this package.

Report vulnerabilities privately to `security@ararahq.com`.

## License

MIT © AraraHQ
