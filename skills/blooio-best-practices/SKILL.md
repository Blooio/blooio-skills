---
name: blooio-best-practices
description: The canonical checklist for a Blooio integration — conversation limits, number safety, sender selection, line type, webhooks, idempotency, content, opt-in, contact cards, groups, and capability lookups. Use when auditing or reviewing code that sends through Blooio, or when another skill needs the authoritative wording for a check.
---

# Blooio integration checklist

The source of truth for what a correct Blooio integration does. `/blooio-audit` sweeps all of it. `blooio-health` routes into the sections a live line is actually failing. Change a check here and both of those surfaces follow.

Each item is something the integrating code is supposed to do. When auditing, cite `file:line`. If you cannot tell, mark it **unknown**.

Section names are stable. Other skills reference them by heading.

## Conversation limits

These apply per chat, including groups (any member's written reply or reaction counts for the group). They clear when that recipient responds. Retrying them on a timer keeps failing and adds unwanted traffic.

- A new chat (no written reply and no reaction yet) allows 3 plain-text messages, then stops until they respond.
- A reaction unlocks another allowance of the same size and keeps the chat from going inactive. It does not unlock links, media, or attachments, and it does not promote the chat to a higher allowance. Only a written reply does that.
- After at least one written reply (active): 4 messages after each response. Established (3+ written replies across 2+ UTC days): 6. Trusted (10+ written replies across 3+ days, thread at least 7 days old): 8.
- Inactive (no reply or reaction for more than 14 days): one plain-text re-engagement, then wait.
- Code handles `conversation_content_restricted` (`403`), `conversation_awaiting_reply` (`429`), `conversation_streak_limit` (`429`), and `conversation_inactive_paused` (`429`) by stopping that thread until an inbound message or reaction. `conversation_inactive_paused` carries `retry_after` and `Retry-After: 300`. That header is how often to look, and the pause still ends on a reply.
- A group counts as one chat toward new-conversation limits.

## Number safety

Independent of the per-chat allowance. The most restrictive active reason wins. `queue` and `slow` still accept the send (the message stays `queued`). `pause_new`, `reply_only`, and `review` reject.

- Code does not submit a second copy because a `queue` or `slow` send is taking longer. It keeps the original message id.
- `pause_new` (`safety_new_conversations_paused`, `403`) blocks brand-new chats and still allows threads that have already replied.
- `reply_only` (`safety_reply_only`, `403`) allows only recipients who messaged the organization first.
- `review` (`safety_account_review`, `403`) pauses all outbound on that number. The path is support, not a tighter retry loop.
- The integration subscribes to `safety.state_changed` and reads `action`, `previous_action`, `tier`, and `reasons`. It subscribes to `safety.number_banned` and stops that number.
- For each dedicated or inbound Blooio line, something polls `GET /v4/channels/{channel}/health` about every 5 minutes (metrics refresh at that pace; `safety` itself is live). `computed_at` is the metric timestamp. Shared and trial lines return `403` `health_unsupported_for_line_type` and are not polled as if they had this endpoint.
- New outreach slows down before a protection fires. The `one_way` reason needs more than 10 new chats a day on a trailing 3-day average, at least 10 new chats in the trailing 7 days, and a written first-reply rate under 40%. It starts at `slow` and escalates to `pause_new` below 20% or after 48 hours. A health check that sees `first_reply_rate` under 0.5 with at least 10 new conversations should cut new chats on that number instead of waiting for `slow`.
- `template` fires when at least 10 first touches in 7 days exist and at least half share a repeated opener (the same fingerprint 5 or more times). It is measured across the organization, so the same opener on several numbers protects all of them. Recovery is to stop that opener and personalize, then let the 7-day window age. Sending more variants just to dilute the ratio is a finding.
- `delivery` compares the last 72 hours with the earlier baseline. It fires when iMessage share drops more than 10 percentage points or the device-visible failure rate doubles. Pause new outreach and fix unreachable recipients. A mix shift toward Android can lower iMessage share with no number problem. Rates are null below 20 resolved sends.
- `sibling_ban` applies `slow` for 72 hours after another number on the organization is banned. The remaining numbers stay on existing two-way threads.
- Disabling safety limits in the dashboard is not a code fix. It is an administrator exception on a dedicated number, it raises ban risk, and shared and inbound numbers cannot be uncapped by the customer. Opt-outs remain enforced.

## Sender selection

- Sends that are allowed to float call `POST /v4/messages` with `to` and no `from` and no `priority_id`, so the key's default priority load-balances and keeps an existing conversation on its line.
- A hardcoded `from` on a general send path is a finding. `from` belongs on a path that must use one specific line (a reply on an inbound number, a Twilio number the app is tracking, a channel-scoped `POST /v4/channels/{channel}/messages`).
- `priority_id` is how the app selects a named pool. It is not combined with `from`.
- The deprecated `hybrid` flag is absent. Twilio-then-Blooio routing is an `outreach_only` step on the priority.
- Blooio lines and Twilio lines are not assigned to the same API key.

## Line type

- Code reads `type` from `GET /v4/me/numbers` (`shared`, `dedicated`, `inbound`, `trial`, `2fa`) before assuming a line can open chats.
- Inbound lines are reply-only. The first outbound to a new recipient or group handles `403` `inbound_only_no_prior_inbound` by waiting for an inbound message, not by switching the error into a retry.
- `status` `banned` or `suspended` removes the line from send rotation. `safety.number_banned` does this as soon as the event arrives. Banned numbers still appear in `list_numbers`.

## Webhooks

- Every inbound webhook is verified with `X-Blooio-Signature` over the raw body (`{timestamp}.{rawBody}`, HMAC-SHA256, constant time, 5-minute window) before the JSON is trusted.
- The handler reads `signing_secret` from the create response once and stores it outside the repo. Rotation is a deliberate deploy, because the old secret stops working immediately.
- The create body does not send a narrow `event_types` list. The handler switches on `type` and ignores unknown types.
- Payload version is explicit (`2026-10-01` or a version the handler was written for). `GET /v4/webhooks/versions` is how upgrades are chosen.
- Processing is idempotent on the event `id`. Replays from `POST /v4/webhooks/{webhookId}/deliveries/{deliveryId}/replay` are safe.
- `message.failed` reads `data`'s error `code` (`delivery_unconfirmed` does not immediately resend).

## Idempotency and retries

- Every outbound send sets `Idempotency-Key`. Retries of the same payload reuse it. A changed payload uses a new key.
- Backoff retries apply to transport failures and `5xx`. They do not apply to conversation-limit or number-safety `403` and `429` responses.
- `delivery_unconfirmed` waits for a later `message.delivered` or `message.failed` before another send.

## Content and protocol

- `protocol: "pending"` is unresolved. `unknown` is terminal. Code does not branch as if `pending` were SMS.
- Markdown formatting is requested only for Blooio iMessage sends, and not in the same request as attachments.
- Effects are requested only on Blooio text sends, not with `parts`.
- Attachment URLs are public `https`. A failed `attachment_unavailable` fixes the URL rather than retrying the same one.
- Emergency numbers are not sent to. The API rejects them.

## Opt-in

Blooio's published errors do not include a platform STOP keyword that automatically suppresses every future send the way some SMS aggregators do. Honor opt-out in the application, and use the channel's own machinery where it exists.

- Inbound text that asks to stop, including a clear sentence and not only the word STOP, stops further outbound to that recipient until they start the conversation again. The send path checks that suppression list before calling the API.
- WhatsApp marketing templates go only to people who opted in. Outside the 24-hour customer-care window, non-template content handles `422` `template_required_outside_customer_service_window` by sending an approved template or waiting. See `blooio-channels`.
- 10DLC campaign registration sends `subscriber_optin`, `subscriber_optout`, and `subscriber_help` as the real program behavior, not placeholder text.
- iMessage one-way blasts are a finding even when the API would accept the first messages. The conversation-limit section is the control.

## Contact cards

- Each dedicated sending number that people should recognize has a contact card (`PUT /v4/me/numbers/{number}/contact-card`) with a name or a photo before `auto_share_contact` is turned on.
- Sharing into a thread uses `POST /v4/chats/{chatId}/contact-card`, after the thread exists.
- `auto_share_contact` is dedicated-only. `auto_mark_read` is dedicated and inbound.

## Groups

- Groups are created with `POST /v4/groups` on a `blooio` or `whatsapp` channel. The first message opens the iMessage thread. Code does not assume `chat_linked` is true before that send.
- Member identifiers are validated E.164 or email. `422` `invalid_members` fails the create rather than dropping people silently.
- A group is one chat for conversation limits and for the inbound-line reply check (`group_id`, not each member).

## Capability lookups

- Ordinary Blooio sends omit a manual protocol choice. The line resolves `imessage`, `rcs`, or `sms` at send time, and webhooks report the result.
- `GET /v4/contacts/{contactId}/capabilities` (and MCP `contact_capabilities`) is for an explicit reachability decision. The MCP tool creates a contact when the identifier is new. Callers know that.
- The live iMessage lookup returns `409` when the key has no active Blooio channel. Code does not treat that as "not on iMessage".
- `imessage_only` on a channel is the server-side way to keep a routed new conversation off a line when the recipient is not on iMessage. A client-side capabilities check that then pins `from` on every send defeats priority routing and is a finding under Sender selection.
