# Blooio

Rules, skills, a command, and MCP access for building on [Blooio](https://blooio.com): iMessage, SMS, RCS, WhatsApp, WhatsApp Business, Apple Messages for Business, Twilio, voice, RCS Business, Find My, and 10DLC. Install it once and the agent knows how the v4 API works.

The same repo loads in Cursor, Grok Build, Grok Bot, Claude Code, and Codex.

## What you get

| Component | What it does |
| --- | --- |
| `blooio` rule | v4 send shape, webhook verification, messaging-safety codes, line types, and the errors worth recognizing. Cursor and Grok Build load it when the work is Blooio-related. The same rules are restated in the skills, because Grok Bot, Claude Code, and Codex do not load `rules/`. |
| `blooio-quickstart` skill | Sign in, see the lines on the key, and send one message to the user's own phone. |
| `blooio-build` skill | Production sends on `https://api.blooio.com/v4`, idempotency, webhook signatures, and error handling. |
| `blooio-best-practices` skill | The checklist: conversation limits, number safety, sender selection, line type, webhooks, idempotency, content, opt-in, contact cards, groups, and capability lookups. |
| `blooio-health` skill | Reads `GET /v4/channels/{channel}/health` for a line that is queued, slowed, paused, or banned, and maps each safety reason back to the checklist. Proposes the fix. Does not apply it. |
| `blooio-channels` skill | WhatsApp's 24-hour window, RCS brand and launch, Apple Messages for Business, Twilio, 10DLC, voice, Find My, and Bloobability. |
| `/blooio-audit` command | Sweeps a codebase against the checklist. No credentials. Read-only. |
| MCP server | The hosted Blooio server at `https://mcp.blooio.com/v4`. One tool per v4 operation, plus `contact_capabilities`. Source: [Blooio/blooio-mcp](https://github.com/Blooio/blooio-mcp). |

`blooio-quickstart` hands off to `blooio-build` once an account is connected. `/blooio-audit` points at `blooio-health` when a gap is in a section that drives line safety. Both read their check wording from `blooio-best-practices`.

## Install

### Cursor and Grok Build

Both read `.cursor-plugin/plugin.json`. Add this repository as a marketplace from Customize, then install `blooio`:

```text
https://github.com/Blooio/blooio-skills
```

[Cursor plugins](https://cursor.com/docs/plugins) and the [Grok Build plugin reference](https://docs.grok.com/build/agents-window/reference/plugins) describe the current install flow.

For local iteration, copy this directory into `~/.cursor/plugins/local/blooio` and reload the window. A symlink whose target sits outside that folder is rejected:

```text
loadUserLocalPlugin blooio rejected: symlink target ... is outside
/Users/you/.cursor/plugins/local
```

### Grok Bot

Grok Bot loads the Agent Plugins manifest at the repository root (`plugin.json`, `skills/`, `mcp.json`). Submit the public repo at [grok.com/marketplace/submit-a-plugin](https://grok.com/marketplace/submit-a-plugin) and select Grok Bot. Select Cursor on the same form when the listing should appear there too. `github.com/xai-org/plugin-marketplace` is not a submission destination.

Rules and the `/blooio-audit` command are editor features. Grok Bot still gets the skills and the MCP server, and the skills carry the safety rules.

### Claude Code

```text
/plugin marketplace add Blooio/blooio-skills
/plugin install blooio@blooio
```

Confirm the server with `claude mcp list`. `claude plugin details blooio` can report `MCP servers (0)` even when the server is connected. The manifest points Claude at `mcp.json` on purpose: Claude Code does not read a dot-less `mcp.json` unless the manifest names it.

### Codex

Point Codex at this repo. `.codex-plugin/plugin.json` declares the same skills and the same MCP URL.

## Authentication

The plugin does not ask for an API key, and it does not declare plugin variables. The hosted MCP server is OAuth. On first use the client opens a browser, the user signs in to Blooio, picks the organization, and approves the Blooio MCP app. Tokens refresh on their own. Revoke access from the organization's installed apps in [the dashboard](https://app.blooio.com).

A client that cannot do OAuth sends a Blooio API key (`bl_…`) or app token (`blo_…`) as `Authorization: Bearer`. Put that key in the client's own secret storage. Do not commit it, and do not add it to `mcp.json`.

Application code uses `BLOOIO_API_KEY` against `https://api.blooio.com/v4`. The published npm package `@blooio/sdk` at `0.0.2` covers an older slice of the API (`messages.send`, one `config.webhook` URL). New integrations call `/v4` directly. The `blooio-build` skill has the details.

## Publish

Plugins are reviewed before they are listed, and the repository has to be public (`https://github.com/Blooio/blooio-skills`). The logo is committed at `assets/logo.svg` (512×512 square SVG on a light plate).

1. Cursor and Grok Build: [cursor.com/marketplace/publish](https://cursor.com/marketplace/publish).
2. Grok Bot (and Cursor, if you want both from Grok's form): [grok.com/marketplace/submit-a-plugin](https://grok.com/marketplace/submit-a-plugin). Logo URL: `https://raw.githubusercontent.com/Blooio/blooio-skills/main/assets/logo.svg`.

How to test: copy the repo to `~/.cursor/plugins/local/blooio`, reload, confirm the five skills and the `blooio` MCP server appear, and sign in through the browser prompt. `npm test` and `npm run test:smoke` cover the manifests and the live server without a key. The smoke test expects `GET /v4/manifest` to list `send_message` and an unauthenticated `POST /v4` to return `401`.

## Contributing

```bash
npm ci
npm run lint         # scripts/validate.mjs and prettier --check
npm test             # offline
npm run test:smoke   # hosted MCP server, needs network
```

`scripts/validate.mjs` checks the things that fail silently at install time:

- Rules are `.mdc` with valid frontmatter and stay under 500 lines. A `.md` file in `rules/` is ignored by Cursor.
- Each skill's `name` matches its folder, and the description says when to use it.
- The root Agent Plugins manifest, Cursor, Claude, and Codex manifests agree on the plugin name. `author` has only `name` and `email`.
- `mcp.json` points at `https://mcp.blooio.com/v4` with no auth header, and the Codex manifest matches it.
- No plaintext key file, no internal hostname.

## License

[Apache 2.0](LICENSE)
