---
name: blooio-health
description: Diagnose a Blooio line that is queued, slowed, paused, reply-only, under review, or banned, using line health and safety events. Use when sends fail with safety_* or conversation_* codes, or the user asks why a number stopped sending. Needs the Blooio MCP server or an API key. Proposes the code fix and does not apply it.
---

# Blooio line health

Read-only diagnosis for one line. The checklist wording lives in `blooio-best-practices`. This skill starts from the line's live state and walks back to the code that produced it.

Do not change application code, do not purchase or remove numbers, and do not recommend turning safety limits off. Say what to change and let the user apply it.

## 1. Identify the line

You need a channel the key owns: `ch_…`, an E.164 number, or an alias. If the user did not name one, call `list_numbers` and `list_channels` and ask which line is misbehaving. Prefer the `ch_` id after you have it. Health resolves a phone number or alias to a channel on every request.

`GET /v4/channels/{channel}/health` works for dedicated and inbound Blooio lines. Shared and trial lines return `403` `health_unsupported_for_line_type`. Other channel types return `403` `health_unsupported_for_channel_type`. When that happens, say so, and use `list_events` with the safety types plus the send errors instead of pretending the health payload exists.

`days` is 1–30, default 7. Anything else is `400` `invalid_window`. Call it twice when you need the delivery comparison: `days=7` and `days=3` (the 72-hour window `delivery` uses). Subtracting the 3-day counts from the 7-day counts approximates the earlier baseline.

`safety` on the payload is live. The metrics are recomputed at most every 5 minutes. Read `computed_at`. Polling faster than that returns the same metrics.

## 2. Read the action

`safety.action` is `none`, `queue`, `slow`, `pause_new`, `reply_only`, or `review`, in escalating order.

| Action | What the API does | What to tell the user |
| --- | --- | --- |
| `none` | Sends are accepted at full speed. | Look at conversation-level `429`s if a single thread is blocked. The number itself is not limited. |
| `queue` | Sends are accepted. Bursts of up to 8 in one chat, then a 3–8 second wait. | Do not resend. The original id is the delivery. |
| `slow` | Same bursts, with a 30–60 second wait. | Same. Find the reason before adding new chats. |
| `pause_new` | New chats are rejected (`safety_new_conversations_paused`). | Keep replied threads. Stop first-touch jobs on this number. |
| `reply_only` | Only people who already messaged the organization (`safety_reply_only`). | Same, stricter. |
| `review` | All outbound is paused (`safety_account_review`). | Contact Blooio support. Do not keep calling send. |

Also read `GET /v4/me/numbers`. `status: "banned"` or `safety.number_banned` means that number is finished for iMessage. Move traffic only if another healthy line exists, and treat the ban as a reason to lower volume everywhere (`sibling_ban` slows sibling numbers for 72 hours). Apple bans are generally not reversible.

If the user has a recent send error, map it before the health call:

- `conversation_*` is the thread, not the number. A healthy line can still return `conversation_awaiting_reply`. Fix is to wait for a written reply (a reaction resets the streak and does not unlock media).
- `inbound_only_no_prior_inbound` is line type, not reputation. That inbound number has never heard from this recipient or group.

## 3. Map `reasons` to the checklist

`safety.state_changed` carries the same `reasons` object the health payload is built from. Use whichever you have. A line can have several reasons. Each one has to recover before the action clears completely. Old activity stays inside the rolling window, so recovery takes days after the code changes.

### `one_way`

Checklist section: **Conversation limits**, **Number safety**, **Opt-in**.

Active when all of these hold: more than 10 new chats per day on a trailing 3-day average, at least 10 new chats in the trailing 7-day sample, and under 40% of those new chats got a written reply. Starts at `slow`. Escalates to `pause_new` under 20% or after 48 hours in the reason.

On the health payload, `replies.first_reply_rate` at `days=7` is that 7-day rate. `replies.unanswered_conversations` and `replies.unanswered_rate` are chats that used the full 3-message first-contact allowance and got nothing back. `daily` has per-UTC-day sent, received, new chats, and first replies.

The code fix to propose: stop opening new chats on this number, keep answering people who already replied, and make the next first message specific enough that a reply is natural. Resume new outreach when the 3-day new-chat average is 10 or under, or the 7-day first-reply rate is at least 40%. If `first_reply_rate` is already under 0.5 with 10 or more new conversations and the action is still `none`, say the number is about to be slowed and the cap should land in code now.

### `template`

Checklist section: **Opt-in**, **Content and protocol**.

At least 10 first touches in 7 days, and at least half of them share an opener fingerprint that has been seen 5 or more times. Measured across the organization.

The code fix: stop sending that opener. Personalize the first message. Do not send extra variants to dilute the percentage. Allow up to 7 days for the old fingerprints to age out. Search the repo for a shared template string used as the first outbound.

### `delivery`

Checklist section: **Content and protocol**, **Capability lookups**.

With enough samples, the last 72 hours differ from the earlier baseline: iMessage share down more than 10 percentage points, or the device-visible failure rate doubled. Health `delivery` rates are null below 20 resolved sends.

The code fix: pause new outreach, read recent `message.failed` codes (`recipient_unreachable`, `attachment_unavailable`, `number_banned`), and correct the addresses. If failures are flat and the only change is more Android recipients, say that iMessage share can fall without the number being sick, and that support can confirm it. Allow up to 72 hours for the window to move.

### `sibling_ban`

Checklist section: **Number safety**.

Another number on the organization was banned. This number is `slow` for 72 hours after that ban.

The code fix: find the banned number's sending pattern (the other reasons, the opener, the new-chat volume) and stop it. Keep this number on threads that already reply. The reason can clear 72 hours after the ban.

## 4. Report

1. The line (`ch_…`, number, `type`, `status`) and `safety.action` / `tier`.
2. Each active reason with the numbers you actually read (`first_reply_rate`, new-conversation counts, delivery rates, `computed_at`).
3. The checklist sections implicated, and the code locations if you can see the repo.
4. The recovery condition in the API's terms, including that the rolling window does not reset the moment the code ships.
5. One sentence that disabling limits is not the recommendation.

If `me` or the health call is unauthorized, ask the user to connect the Blooio MCP server or export `BLOOIO_API_KEY`. Do not invent a health snapshot.
