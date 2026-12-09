---
name: blooio-channels
description: Build Blooio's non-default channels and registrations — WhatsApp, RCS, Apple Messages for Business, Twilio SMS, voice calls, 10DLC, Find My, and Bloobability. Use when the user mentions any of those, a template, a WABA, a rich card, a call, a campaign, or location sharing.
---

# Blooio channels

Default iMessage / SMS sending, webhooks, and safety limits are `blooio-build` and `blooio-best-practices`. This skill is the extra contract each other channel adds. Read the MCP tool schema or https://docs.blooio.com/llms.txt for the call you are about to make. Confirm with the user before a purchase, a carrier submission, a call, or a release. Several of these charge the organization immediately.

Channel types on send and webhook scope: `blooio`, `twilio`, `whatsapp`, `whatsapp_business`, `rcs_business`, `amb`, `sms`, `voice`.

OAuth apps need the scope the tool describes. The MCP connection requests `messages`, `chats`, `channels`, `contacts`, `groups`, `webhooks`, `events`, `tickets`, and `numbers:read` / `numbers:manage`, plus `calls:read` / `calls:write`. A `403` that names a missing scope is fixed by reconnecting or by a key that has that permission, not by retrying the body.

## WhatsApp Business

Guide: https://docs.blooio.com/guides/whatsapp-business and https://docs.blooio.com/guides/whatsapp-templates.

Free-form text, media, and interactive messages work inside a rolling 24-hour customer-service window. The window opens and resets on every inbound message, including a button tap or a photo. Blooio enforces it before the send reaches Meta.

| Situation | Result |
| --- | --- |
| Inside the window | Any content type that channel supports |
| Outside the window, non-template | `422` `template_required_outside_customer_service_window` |
| Template not approved on the WABA | `422` `template_not_approved` |

An approved template sends inside or outside the window. That is how a closed window re-opens: their reply starts a new one.

```json
{
  "to": "+15551234567",
  "from": "+15559876543",
  "template": {
    "name": "order_confirmation",
    "language": "en_US",
    "variables": ["Ada", "#A1234"]
  }
}
```

An array fills `{{1}}`, `{{2}}`, … in order. Named placeholders take an object (`{ "first_name": "Ada" }`). Header media and buttons take a raw Cloud API `components` array instead of `variables`. The stored `text` is the body with variables filled in, plus the buttons, so history matches what they saw.

A quick-reply tap arrives as `message.received` with `message_type: "interactive"` and `interactive.kind: "button"`. `selected.id` is the button payload you set. The same `interactive` object covers list rows.

Categories are Utility (a transaction they started), Marketing (opted-in promotions), and Authentication (one-time codes). Meta reviews new templates. Create them in the dashboard. Marketing sends require opt-in. See the Opt-in section of `blooio-best-practices`.

`whatsapp` (peer-to-peer) and `whatsapp_business` are different `channel_type` values. Groups can be created on `whatsapp`. Protocol on a business send is `whatsapp_business` immediately.

## Blooio RCS

Guide: https://docs.blooio.com/guides/rcs-business.

A verified RCS business sender is `channel_type: "rcs_business"` and `protocol: "rcs_business"`. This is separate from the `rcs` protocol a Blooio iMessage line may fall into.

Order of operations:

1. `PUT /v4/rcs/brand` registers the brand. While `in_review`, `GET /v4/rcs/brand` checks for news. A submitted brand cannot be edited except the point of contact, and that change is a paid `POST /v4/rcs/brand/changes`.
2. `POST /v4/rcs/senders` drafts a sender (`use_case`, `profile`). It is an `rcs_business` channel in `pending_verification` and nothing is in review until `POST /v4/rcs/senders/{channelId}/submit`.
3. Submit requires the brand to be `verified`. Submit charges verification (renewed yearly) and starts the monthly fee. If the registry refuses the sender, read the sender again. `GET` on a sender under review checks for news.
4. Before carrier launch, only invited test devices can be messaged. `POST /v4/rcs/senders/{channelId}/test_devices` with `phone_number`. They accept in Google Messages (`status: "accepted"`).
5. `POST …/launch` asks US carriers to let the sender message anyone. You send how people opt in and what they will receive (`company_overview`, `agent_overview`, `interactions`, `message_examples`, `opt_in_methods`, and the related fields on the tool). Each carrier answers on its own.

Rich content on a send is `rich_card` (one card, or a carousel of up to 10) and `suggestions` (chips under text, attachments, or a card). A tapped chip comes back as `message.received` whose `text` is the chip text. `fallback` is `reject` (default; `422` naming what the device cannot show) or `auto`.

Assets: `POST /v4/rcs/assets` with `kind` and `file`. `logo` is a 224×224 PNG or JPEG up to 50 KB. `banner` is 1440×448 PNG or JPEG. Use the returned URL on the profile.

`POST /v4/rcs/senders/{channelId}/changes` pays to change `display_name`, `logo_url`, or `banner_url` on a submitted sender. Cancel a still-`requested` change with `POST /v4/rcs/changes/{changeId}/cancel` for a refund. A sender removal cannot be canceled. `registration.rcs_change.updated` tracks these.

`PATCH` on a sender only while it is `draft`.

## Apple Messages for Business

Guides under https://docs.blooio.com/guides/apple-messages-for-business.

AMB is inbound-first. The customer opens the thread from your Apple entry point. `channel_type` and `protocol` are `amb`. `sender` and `contact.identifier` on inbound messages are the customer's opaque id (`urn:mbid:…`). `recipient` and `channel_address` are the brand's display name. There is no phone number to store for that customer unless they complete Sign in with Apple's OAuth sheet (`identity.verified`, guide: apple-messages-sign-in).

The opening inbound message may include `routing` (`intent_id`, `group_id`) from `biz-intent-id` / `biz-group-id` on the link or QR. Later messages omit it. Persist it yourself if you need it.

`locale` is the device language and region (`en_US`).

Interactive messages (quick reply, list picker, time picker, dynamic form, Apple Pay, authentication) go in the send's `interactive` field. A tap arrives on `interactive.selected` (`id`, `title`). Multiple list rows use `selections`. A form uses `responses`. An AMB reaction does not include `part_index` or `reacted_attachment`. A reaction to an image arrives as `message.received`.

`invitation` sends Apple's Live Layout invite to a phone number. Rich links can omit Open Graph fields and Blooio fills them.

Typing indicators work (`set_typing`). Closing the conversation emits `chat.closed`. Payments emit `payment.received`, `payment.completed`, `payment.failed`.

A Monthly Active User is a customer who exchanges at least one message with the brand, counted once for the 30 days that start with that exchange. https://docs.blooio.com/guides/apple-messages-mau.

`opener` on `PATCH /v4/channels/{channel}/settings` is the AMB (and WhatsApp Business) opener. Turning it on validates the template. Send only the opener fields you want to change.

## Twilio and SMS

https://docs.blooio.com/guides/twilio-integration and https://docs.blooio.com/guides/number-pools.

Twilio numbers live on their own API key, never on a key that already has Blooio lines. Omitting `from` selects the first number in that key's pool and does not stick to it. Production Twilio sends pass `from` and the application remembers which number a contact is on.

Protocol is `sms` immediately. iMessage effects, markdown, and contact-card sharing do not apply.

10DLC (US A2P SMS) is a separate registration on the organization:

1. `GET /v4/10dlc/options` and `GET /v4/10dlc/usecases/{usecase}/qualification` before writing the campaign. Qualification says how many samples, which flags, and whether the brand qualifies.
2. `PUT /v4/10dlc/brand`, then `POST /v4/10dlc/brand/otp` and `PUT /v4/10dlc/brand/otp` with the PIN that was texted.
3. `POST /v4/10dlc/campaigns` with `usecase`, `samples`, `description`, `message_flow`, `subscriber_optin`, `subscriber_optout`, `subscriber_help`, and `terms_and_conditions`. `terms_and_conditions` must be true. `message_flow` is at least 40 characters and describes where people consent. `samples` is 2 to 5 example messages of at least 20 characters each. Qualification says how many samples that use case needs. The opt-in, opt-out, and help flags must match the real program. Review is asynchronous. `registration.campaign.updated` fires as `status` changes.
4. `PATCH` replaces samples, which is the field carriers usually ask to change.
5. A rejected campaign (`review_failed` or `mno_rejected`) can be appealed with `POST …/appeal` and a `reason`. An appeal charges a review fee, refunded if the registry rejects the request.
6. `DELETE` deactivates the campaign permanently. It cannot be restored. The unused part of the monthly charge is credited forward.

OAuth needs `numbers:read` to list and `numbers:manage` to submit, verify, appeal, or cancel.

## Voice

`POST /v4/calls` places a call from a Blooio Voice number (`from`) to `to`, both E.164. `handler` is required. The call starts `ringing`. When they answer, `call.answered` fires and the handler takes the audio.

- `handler` `stream` opens a WebSocket to your `url` and speaks Blooio's media stream protocol (base64 PCMU, 8 kHz, both directions). Read the calls guide for the frame schema before writing the socket.
- `handler` `agent` lets the Blooio agent that owns `from` talk.

`caller_id` optionally shows a different number: another of the organization's Blooio Voice numbers (A attestation) or a verified caller ID (B attestation). Omit it and the callee sees `from`. The number's `outbound.caller_id` setting only pre-selects the dashboard softphone. It does not change `POST /v4/calls`.

Caller IDs (`POST /v4/caller-ids`) are US and Canadian numbers. The default channel for the code is `sms`. `call` reads the code aloud. Confirm with `POST /v4/caller-ids/{phone}/verify`. Deleting a caller ID reverts numbers whose `outbound.caller_id` named it back to their own number.

Inbound: `POST /v4/calls/{callId}/answer` with a `handler` while the call is `ringing`, or when an agent handed it off. The first answer wins. A later one is `409` `call_not_ringing`. Then `hangup`, `transfer`, or `dtmf` (`digits`).

Transcripts (`GET /v4/calls/{callId}/transcript`) exist for calls an agent took, and grow while the call is up. Recordings: `call.recording.ready`, then `GET …/recording` returns a `ready` recording with a short-lived `download_url`. `DELETE …/recording` is permanent. Empty transcript means no agent took the call.

`POST /v4/me/numbers/{number}/call-forwarding` opens a support ticket to forward calls from an owned dedicated or inbound Blooio number to a US E.164 destination. Shared or foreign sources are rejected. Forwarding is not instant. It is a ticket.

Placing a call rings a real phone. Ask first.

## Find My

https://docs.blooio.com/guides/location-tracking.

Location reads require a Dedicated Commercial or Dedicated Enterprise line. Inbound, shared, and trial lines do not have it.

`GET /v4/location/contacts` lists people sharing with the linked Apple account. `POST /v4/location/contacts/refresh` asks the device for a newer fix and returns what is known now. The newer position shows up on a later read. Per-line variants are under `GET /v4/channels/{channel}/location/contacts`. A key sees only lines it owns. `404` on one handle means they are not sharing with that line, including after they stop.

Sending an Apple Find My or Check In bubble is the system-app guide (https://docs.blooio.com/guides/apple-system-apps), which is a message content type, not this read API.

## Bloobability

`POST /v4/ai/bloobability/v2/decide` scores your policies against one conversation. `tier` is `instant` or `full`. There is no `auto`. `instant` is for short questions whose facts are stated. `full` is for reversals, conditions, and missing information.

Each result has `probability` (the policy holds) and `answerable` (the conversation contains enough to judge it), both in `[0, 1]`. There is no verdict and no threshold. A low `answerable` does not change `probability`. Policies are independent and do not sum to 1.

`messages` is the whole conversation in order. Nothing is dropped. `assessment_time` is an optional RFC 3339 "now" for time-relative policies. It is not defaulted to the request time, and it does not filter messages.

v1 (`/ai/bloobability/v1/decide`) is deprecated and unavailable.

## Numbers as inventory

Browsing and buying Blooio lines is https://docs.blooio.com/guides/number-purchase-api. `GET /v4/channels/blooio/available` lists inventory (`type` `shared` or `dedicated`, optional `area_code`). `POST /v4/channels/blooio/purchases` is asynchronous and billable: it charges credit, then the default payment method, including on a first subscription. It requires `idempotencyKey` and `plan`. Poll `GET /v4/channels/blooio/purchases/{purchaseId}` for `pending`, `completed`, or `failed`. A custom or out-of-stock request can sit with Blooio staff while the purchase stays pending.

`DELETE /v4/channels/{channel}` with `reasons` unsubscribes an owned Blooio line. The same flow as the dashboard unsubscribe button. Accepts the E.164 number or the `ch_` id.

`/v4/numbers` is the parallel inventory API (search available, buy, get, update, release, list purchases). Read that operation's schema before mixing it with `/channels/blooio/purchases`. Do not buy or release a number unless the user asked for that exact action.

KYC, access approval, and billing can block a purchase before the API call matters. The number-purchase guide is the sequence. When it fails, open a ticket (`POST /v4/tickets`) rather than retrying the charge.
