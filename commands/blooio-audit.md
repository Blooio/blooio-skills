---
name: blooio-audit
description: Audit this codebase's Blooio integration against Blooio's published messaging, webhook, and line-health practices. Read-only.
---

You are auditing a codebase that integrates with the Blooio v4 API (iMessage, SMS, RCS, WhatsApp, WhatsApp Business, Apple Messages for Business, Twilio, voice, RCS Business, Find My, and 10DLC). This is read-only. Do not change code unless asked.

This command needs no credentials. It checks the code. To see whether a specific line is actually limited right now, use the `blooio-health` skill at the end. That skill needs the Blooio MCP server or an API key.

Step 1 — Load the checklist. Use the `blooio-best-practices` skill. Audit every section: Conversation limits, Number safety, Sender selection, Line type, Webhooks, Idempotency and retries, Content and protocol, Opt-in, Contact cards, Groups, and Capability lookups.

Step 2 — Ground the checks in current docs. If the Blooio MCP server is connected, read the tool schema for each call the code makes (`send_message`, `create_webhook`, `get_channel_health`) before judging parameters. Otherwise start at https://docs.blooio.com/llms.txt and fetch Messaging safety limits and recovery, Verify webhook signatures, Webhooks, Errors, Message fields reference (v4), and Number Pools. If you cannot fetch these and the MCP server is unavailable, stop and say so.

Step 3 — Locate the integration. Search for `api.blooio.com`, `mcp.blooio.com`, `BLOOIO_API_KEY`, `X-Blooio-Signature`, `Idempotency-Key`, and imports of `@blooio/sdk`. Note any `v2/api` path. v4 is the current surface. A call that still posts to `/v2/api` is a finding unless the file is an explicit legacy adapter.

Step 4 — Audit. For each checklist item, confirm whether the code does it, and cite file and line. If you cannot tell, mark it unknown.

Step 5 — Report:

1. A table: Check | Status (pass / gap / n/a / unknown) | Where (file:line) | Fix.
2. A short action list, highest deliverability and compliance risk first.
3. Call out `@blooio/sdk` usage. Published `0.0.2` does not speak v4 webhooks or chats. If the lockfile pins that generation, say which calls are uncovered.

Step 6 — When a gap is in Conversation limits, Number safety, or Sender selection, say the user can run `blooio-health` against a specific line (a `ch_…` id or E.164) to see the live safety action and the reason behind it.
