---
name: blooio-quickstart
description: Send a first Blooio message from a new or freshly connected account — sign in, see the lines on the key, and text the user's own phone. Use when the user has no Blooio account yet, wants to try Blooio, or asks to send their first iMessage, SMS, RCS, WhatsApp, or Apple Messages for Business message, or place a call.
---

# Blooio quickstart

A first live message. Application code, webhooks, and production safety limits are the `blooio-build` skill. Channel-specific setup (WhatsApp templates, RCS launch, Apple Messages for Business, voice, 10DLC) is the `blooio-channels` skill.

## First: is this account already connected?

If the Blooio MCP server is connected, call `me`. A successful result means they already have an organization and a credential. Keep going only for the first message itself. For anything that writes an app, switch to `blooio-build`.

If `me` fails because the server is not signed in, stop and connect it:

1. The plugin's MCP server is `https://mcp.blooio.com/v4` (Streamable HTTP).
2. The client opens a browser. The user signs in to Blooio, picks the organization, and approves the Blooio MCP app. Access can be revoked later from that organization's installed apps in https://app.blooio.com.
3. Clients that cannot do OAuth send `Authorization: Bearer` with a Blooio API key (`bl_…`) or app token (`blo_…`). Keys are created in the dashboard. Put the key in the user's secret store or `BLOOIO_API_KEY`. Never write it into a file in the repo.

There is no official Blooio CLI in this plugin. Do not invent `blooio login` or shell commands that persist a token.

`GET /v4/me` is the same check over HTTP:

```bash
curl -s https://api.blooio.com/v4/me \
  -H "Authorization: Bearer $BLOOIO_API_KEY"
```

## What they are sending from

Call `list_numbers` and `list_channels` (or `GET /v4/me/numbers` and `GET /v4/channels`).

- `status` on a number is `active`, `suspended`, or `banned`. A ban wins when both apply. `is_active` is false when the line is banned, suspended, or the underlying account is blocked. Banned and suspended numbers stay in the list.
- `GET /v4/me/numbers` includes `type`: `shared`, `dedicated`, `inbound`, `trial`, or `2fa`.
- An `inbound` line cannot start a conversation. The first outbound to a recipient who has never messaged that number returns `403` `inbound_only_no_prior_inbound`. The same rule applies per group, keyed by `group_id`. Have them text the inbound number first, or send the demo from a dedicated or shared line that is allowed to open chats.
- Shared and trial lines do not support `GET /v4/channels/{channel}/health` (`403` `health_unsupported_for_line_type`). That is a monitoring limit, not a reason to avoid them for a single demo text.

Tell the user which number will show up on their phone before you send. If several lines are active, omit `from` and let the key's default priority choose, then read the returned `from` and say that number out loud. Do not purchase a number in this walkthrough. `POST /v4/channels/blooio/purchases` charges the organization.

## Send one message to their own phone

Ask for their personal number and country. Convert it to E.164 yourself.

Say what is about to happen, in your own voice: Blooio is the API in front of iMessage, SMS, RCS, WhatsApp, WhatsApp Business, Apple Messages for Business, Twilio, and voice, and you are about to text their phone from the line you just identified.

Prefer a dry run first when the tool is available:

```json
{ "to": "+15551234567", "text": "Hello from Blooio", "dry_run": true }
```

`send_message` maps to `POST /v4/messages`. `dry_run` validates and routes, and does not send. If the dry run names a sensible `from`, ask whether to send it for real. Wait for a yes.

Then send without `dry_run`, with an idempotency key you can reuse if the call times out:

```bash
curl -s -X POST https://api.blooio.com/v4/messages \
  -H "Authorization: Bearer $BLOOIO_API_KEY" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: quickstart-$(uuidgen)" \
  -d '{"to":"+15551234567","text":"Hello from Blooio"}'
```

The send response is the message at the top level (a `MessageSendResult`), including the resolved `from`. `status` begins at `queued`. That is acceptance, not delivery. Stop and ask whether the phone showed the message. If it is still queued, read `get_message_status` or wait for `message.delivered` rather than sending a second copy.

`protocol` on a Blooio line starts at `pending` and settles within seconds to `imessage`, `rcs`, `sms`, or terminal `unknown`. A blue bubble is `imessage`. SMS and RCS do not play iMessage effects.

## Optional: one effect, one tapback, one typing indicator

Only after they confirm the first message arrived, and only on a Blooio iMessage thread.

Effects, from the send reference: bubble `slam`, `loud`, `gentle`, `invisible-ink`; screen `echo`, `spotlight`, `balloons`, `confetti`, `love`, `lasers`, `fireworks`, `celebration`. Pass `none` or omit the field for no effect. Names are case-insensitive and accept dashes or spaces. Effects ride on top-level `text`. They are not supported with `parts`. When the transport resolves to SMS or RCS, the text still sends and the animation does not.

Tapbacks use `add_reaction` on a message id that is already on the device. `reaction` is `+love` to add and `-love` to remove. The same `+` / `-` prefix is the documented shape. A message that has not been dispatched returns `409`. React to a message they sent, and tell them to watch for it.

Typing is `set_typing` with `state` `started`, then `stopped` (or `stop_typing`) on the `chat_` id, on Blooio and Apple Messages for Business. Leave it up for several seconds so they can see it. If they do not, the thread may be too quiet for the indicator to surface. Send one more text, try once more, then move on.

## Where the reply will show up

Inbound messages are not returned by the send call. They arrive as `message.received` on a webhook, or in `list_events` with `type` `message.received`. Creating a webhook returns `signing_secret` once. Do that in `blooio-build` once they have an HTTPS endpoint. For this walkthrough, `list_events` is enough to show that their reply landed.

## What this channel is for

iMessage safety limits exist so a number is not used as a broadcast pipe. A brand-new chat may send a few plain texts, then has to wait for a written reply before links or attachments, and has to wait again after the consecutive-message allowance is used up. The exact allowances and the error codes are in `blooio-best-practices`. If they describe a one-way blast, design a two-way conversation instead of raising volume.

## Links

- Docs index: https://docs.blooio.com/llms.txt
- API reference: https://docs.blooio.com
- Dashboard: https://app.blooio.com
- MCP server: https://mcp.blooio.com/v4
- MCP source: https://github.com/Blooio/blooio-mcp
