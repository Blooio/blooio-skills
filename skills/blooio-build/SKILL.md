---
name: blooio-build
description: Build a production Blooio integration on an existing account — send on the v4 API, verify webhooks, and handle safety errors and idempotency. Use when writing or changing code that calls api.blooio.com, receives Blooio webhooks, or imports @blooio/sdk.
---

# Build on Blooio

The account already exists. First-time sign-in and a single demo text are `blooio-quickstart`. The checklist another skill should quote is `blooio-best-practices`. A line that is already slowed or paused is `blooio-health`. WhatsApp, RCS, Apple Messages for Business, Twilio, voice, 10DLC, Find My, and Bloobability are `blooio-channels`.

## Authenticate

Every HTTP call:

```http
Authorization: Bearer $BLOOIO_API_KEY
```

Base URL: `https://api.blooio.com/v4`. Keys come from https://app.blooio.com. Server-side only. `BLOOIO_API_KEY` in the environment, or a secret manager. Never a file in the repo, never a browser bundle.

The MCP server at `https://mcp.blooio.com/v4` is OAuth. Tool calls run as the signed-in organization. Use MCP while exploring. Application code uses the HTTP API so it does not depend on an agent's login.

Published `@blooio/sdk` `0.0.2` is a Stainless client for an older slice of the API: `client.messages.send({ to, text, attachments, metadata })`, `messages.retrieve` / `getStatus` / `cancel`, `client.me.retrieve()`, and `client.config.webhook.update({ webhook_url })` for one account-level URL. It does not create v4 webhook subscriptions, does not speak `/v4/chats`, and does not take `from`, priorities, or channel types. If `package.json` depends on it, read `node_modules/@blooio/sdk/resources` and only call methods that exist. New sends and webhooks in this skill are `fetch` to `/v4`. Re-read the installed package when the major surface changes. Do not copy `new Blooio(); blooio.chats.sendMessage({ phone, body })` from the marketing page.

## Send

`POST /v4/messages` starts a message. The usual body is scalar:

```json
{ "to": "+15551234567", "text": "Hello" }
```

`to` is a phone number, an email, an opaque provider id, an array of those (a group is created or reused), or an existing group reference. Omit `from` so the key's default priority picks the line and keeps the conversation on it. Pass `from` (E.164, channel alias, or `ch_…`) only when the product truly must use that line. Pass `priority_id` (`priority_…`) to force a named priority. `from` and `priority_id` together are rejected.

`POST /v4/chats/{chatId}/messages` sends into a chat that already exists. The chat's channel and recipient are fixed. Do not send `from` or `to` on that call. `chatId` is `chat_…` from the create or list response. When a phone number is placed in a URL path, encode `+` as `%2B`. `POST /v4/messages` puts the number in JSON, so it stays a literal `+`.

`POST /v4/chats` finds or creates the 1:1 chat and needs `channel_id` plus `to`. Use it when you need the `chat_` id before the first send. The send response already includes the chat.

Header `Idempotency-Key` (MCP argument `idempotencyKey`) makes a retry safe. Same key and same body returns the original result. Same key and a different body returns `409`. Persist the key with the logical send (order id, attempt id). Generate a new key only when the content actually changed.

The success body is the message at the top level, not wrapped in `{ data }`. `status` starts at `queued`. Follow `message.sent`, `message.delivered`, `message.read`, and `message.failed`, or poll `GET /v4/chats/{chatId}/messages/{messageId}/status`. v4 statuses: `queued`, `sent`, `delivered`, `read`, `failed`, `superseded`. Inbound messages use `received`.

`protocol` is never null. On `channel_type: "blooio"` it starts at `pending` and resolves to `imessage`, `rcs`, `sms`, or terminal `unknown`. `twilio` is `sms`. `rcs_business`, `whatsapp_business`, and `amb` match their channel type immediately. Treat unrecognized protocol values as forward-compatible.

`dry_run: true` validates routing and does not send. Use it before a path you have not exercised.

Confirm with the user before the first real send to a number that is not a test handset they just gave you.

### Content that is easy to get wrong

Provide one content shape. `text` may sit beside `attachments`. Conflicting content fields return `422` `invalid_content`.

- `attachments` are public `https` URLs, or `{ url, name }`. Blooio downloads them. Two or more image or video URLs on Blooio iMessage become one carousel unless `carousel` is false. A lone audio file is a voice memo and cannot take a caption.
- `format: "markdown"` styles `**bold**`, `*italic*`, `++underline++`, and `~~strike~~` on Blooio iMessage. The stored `text` is the plain string the recipient sees. `formatted_text` keeps the normalized markdown. Other channel types return `400` `format_unsupported_for_channel_type`. SMS fallback is unstyled. `format` plus `attachments` returns `400` `invalid_content`. Send media and styled text as two messages.
- `effect` is Blooio text only: `slam`, `loud`, `gentle`, `invisible-ink`, `echo`, `spotlight`, `balloons`, `confetti`, `love`, `lasers`, `fireworks`, `celebration`, `none`. Dropped on SMS and RCS. Not valid with `parts`.
- `reply_to` is a message id and applies to the whole outgoing message.
- `badge` is `sent_with_siri` or `sent_with_facetime` on Blooio iMessage. Anything else is `422` `invalid_content`.
- Rich links, App Clips, custom iMessage-app bubbles, stickers, polls, RCS rich cards, and WhatsApp or Apple interactive payloads are separate fields. Read the field on `send_message` or https://docs.blooio.com/message-content before inventing a nested `content` wrapper. There is no `content` wrapper and no `type` discriminator.

## Errors

Read `code` before retrying.

```js
function blooioCode(body) {
  if (body && typeof body.error === 'object' && body.error) return body.error.code;
  if (typeof body?.code === 'string') return body.code;
  return undefined;
}
```

When `error` is a string, the failure is often authentication (`401`) or a flat `{ error, message, status }` body. `message` is for humans.

Retry with the same idempotency key on `502`, `503`, and `504`, and on network failures, with exponential backoff. Do not run that loop for:

| Code | Status | What it means |
| --- | --- | --- |
| `conversation_content_restricted` | 403 | Plain text only until they write back. A reaction does not unlock links or media. |
| `conversation_awaiting_reply` | 429 | The 3-message first-contact allowance is used up. |
| `conversation_streak_limit` | 429 | The thread's consecutive outbound allowance is used up. |
| `conversation_inactive_paused` | 429 | The one re-engagement after 14 quiet days was already sent. `Retry-After` is 300 seconds and is a poll interval. |
| `safety_new_conversations_paused` | 403 | New chats are paused on this number. Existing replied threads can continue. |
| `safety_reply_only` | 403 | Only recipients who already messaged the organization. |
| `safety_account_review` | 403 | All outbound on the number is paused. Contact support. |
| `inbound_only_no_prior_inbound` | 403 | This inbound line has never heard from that recipient or group. |

`conversation_*` bodies include `conversation_state`. Streak errors also include `current_streak` and `limit`.

A failed message (`status: "failed"`) carries its own `{ code, message }`. On Blooio lines the codes include `delivery_unconfirmed` (wait; a resend can double-deliver), `service_unavailable` (retry later), `number_banned`, `recipient_unreachable`, `recipient_blocked`, `attachment_unavailable`, `attachment_failed`, `message_too_large`, `invalid_content`, `group_unavailable`, and `send_failed`. An unknown Blooio code is treated like `send_failed`. Other channel types pass through the provider's code.

`401` is a bad or missing token. `402` on older docs means a trial limit. `409` is a conflict (idempotency key reused with a different body, message not yet dispatched, chat closed). `422` is a body the server understood and refused.

## Webhooks

```bash
curl -s -X POST https://api.blooio.com/v4/webhooks \
  -H "Authorization: Bearer $BLOOIO_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"url":"https://example.com/blooio"}'
```

Response `data.signing_secret` (`whsec_…`) is shown once. Store it immediately. Lose it and call `POST /v4/webhooks/{webhookId}/secret/rotate`. Rotation invalidates the old secret immediately, so deploy the new secret before rotating production.

Omit `event_types`, or send `["*"]`. Any narrower filter returns `422` `event_types_retired`. Filter in the handler. Optional scope: `api_key`, `integration_id` (not both), `channel_id`, or `channel_type` (`blooio`, `twilio`, `whatsapp`, `whatsapp_business`, `rcs_business`, `amb`, `sms`, `voice`). `api_version` selects the payload. New subscriptions default to the latest. `GET /v4/webhooks/versions` lists them. Latest documented payload is `2026-10-01`, which reports message errors by their public code. Pin a version when you need a frozen shape, and upgrade on purpose.

Envelope:

```json
{
  "id": "evt_…",
  "type": "message.received",
  "api_version": "2026-10-01",
  "created_at": 1718000000000,
  "organization_id": "org_…",
  "data": {}
}
```

`data` is the hydrated resource. You do not need a follow-up GET to read the message. `sender` and `recipient` are direction-aware. `contact` is the other party. On an inbound group message, `contact` is the member who sent it. A message you sent to a group has `contact: null`. `created_at` is epoch milliseconds.

Handle at least: `message.received`, `message.queued`, `message.sent`, `message.delivered`, `message.failed`, `message.read`, `message.reaction`, `message.updated`, `safety.state_changed`, `safety.number_banned`. Also emitted: `typing.started`, `typing.stopped`, `poll.created`, `poll.received`, `poll.voted`, `group.name_changed`, `group.icon_changed`, `group.merged`, `group.member_added`, `group.member_removed`, `group.channel_removed`, `contact.shared`. Apple Messages for Business adds `chat.closed`, `identity.verified`, `payment.received`, `payment.completed`, `payment.failed`. Ignore unknown `type` values.

`safety.state_changed` data includes `channel_id`, `tier` (`new`, `warming`, `established`), `previous_tier`, `action` (`none`, `queue`, `slow`, `pause_new`, `reply_only`, `review`), `previous_action`, and `reasons`. `safety.number_banned` includes `channel_id`, `phone_number`, `allocation_type` (`dedicated` or `shared`), and `banned_at`.

Dedupe on the event `id`. `GET /v4/webhooks/{webhookId}/deliveries` lists attempts. `POST …/deliveries/{deliveryId}/replay` redelivers one. `GET /v4/events` is the same feed for polling (`type`, `chat_id`, `message_id`, cursor `limit` 1–200, default 50).

### Verify the signature

`X-Blooio-Signature: t=1735324800,v1=<hex hmac sha256>`. The signed string is `{timestamp}.{raw body}`. The key is the `signing_secret`. Compare in constant time. Reject when the timestamp is more than 300 seconds off.

```js
import crypto from 'node:crypto';

export function verifyBlooioSignature(rawBody, signatureHeader, secret) {
  const parts = Object.fromEntries(
    signatureHeader.split(',').map((part) => {
      const i = part.indexOf('=');
      return [part.slice(0, i), part.slice(i + 1)];
    }),
  );
  const timestamp = parts.t;
  const signature = parts.v1;
  if (!timestamp || !signature) return false;
  const age = Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp));
  if (!Number.isFinite(age) || age > 300) return false;
  const expected = crypto.createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest();
  const actual = Buffer.from(signature, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}
```

The body string must be the exact bytes Blooio signed. `express.json()` before verification breaks it. Use `express.raw({ type: 'application/json' })`, or in a Web framework `await request.text()` and then `JSON.parse`. Python uses `hmac.compare_digest` on the hex digest of the same string, with the raw request body. Return 2xx only after the signature checks out. Verification failures should be logged and rejected with 401.

Local development: https://docs.blooio.com/guides/webhooks-local. A tunnel is for a real subscription. `list_events` needs no public URL.

## Routing

Each API key has its own lines. `GET /v4/me/priority` is the key's default priority, or `{ "data": null }` when none is set, in which case an omitted `from` uses the key's Blooio pool.

`POST /v4/priorities` creates a priority. `channels` is required. Channels that share a priority number and a type form a pool. Ascending priority is the send-time waterfall. The first priority on a key becomes the default unless `is_default` is false. Updating `channels` replaces the set. `settings.on_banned_sticky` is `switch_number` or `error`. `settings.steps` replaces step rules; `outreach_only` marks a step for people who have not replied yet, and a reply moves that step to the end. Do not send the deprecated `hybrid` flag.

`imessage_only` on a Blooio channel (`PATCH /v4/channels/{channel}/settings`) makes a routed send (no `from`) open a new conversation on that line only when the contact is on iMessage. `auto_mark_read` is dedicated and inbound. `auto_share_contact` is dedicated-only and requires a contact card on the line.

Stickiness is Blooio's job when you omit `from`. Twilio pools do not stick. Track `from` yourself for Twilio, or set it explicitly. Keep Blooio lines and Twilio lines on separate API keys. A key holds one of those protocol families.

## Contacts, groups, cards

Contacts are `ct_…` records with identities (phone or email on a channel type). `POST /v4/contacts` can create the person and one identity. `GET /v4/contacts/{contactId}/capabilities` is a live iMessage lookup and returns `409` when the key has no active Blooio channel. The MCP tool `contact_capabilities` looks up by raw phone or email and creates the contact if needed. Say that out loud before calling it.

`POST /v4/groups` needs a group-capable `channel_id` (`blooio` or `whatsapp`) and `members`. No iMessage thread exists until the first message. `chat_linked` becomes true then. Invalid members return `422` `invalid_members`.

Contact cards (the Name & Photo the other person sees) are per number: `GET` and `PUT /v4/me/numbers/{number}/contact-card`, avatar upload at `…/contact-card/avatar`. Share into a chat with `POST /v4/chats/{chatId}/contact-card`. The MCP upload tools take a public URL and download it. `auto_share_contact` will not turn on until the card has a name or a photo.

## Line health in the send path

Before a job that opens many new chats, call `get_channel_health` (dedicated or inbound Blooio lines, `days` 1–30, default 7). If `safety.action` is anything other than `none`, do not add new outreach on that number. The thresholds and the recovery steps live in `blooio-best-practices`. Subscribe to `safety.state_changed` so the worker hears the transition instead of discovering it on the next `403`.

Number purchases, call placement, 10DLC registration, and RCS submission move money or enter carrier review. Those flows are `blooio-channels`. Confirm with the user before each of them.
