# Free ways to send event notifications (text + snapshot + short clip) to Zalo from a self-hosted script in Vietnam

Research date: 2026-11-09. Official docs host: bot.zapps.me/docs (also referenced as bot.zaloplatforms.com/docs). Evidence budget: ~19 tool calls; several official pages returned HTTP 500 or empty (pricing, developers.zalo.me).

## 1. Zalo Bot Platform: existence, cost, endpoints, auth, media

### Takeaway
Zalo Bot Platform exists and is distinct from Zalo OA. It has a Telegram-style HTTP API: POST `https://bot-api.zaloplatforms.com/bot${BOT_TOKEN}/<method>`. Official docs list sendMessage, sendPhoto, sendSticker, sendVoice and sendChatAction. There is NO sendVideo in the docs menu, so a video clip cannot be sent natively. Free-tier status could not be confirmed from an official page.

### Cited Findings
- Docs describe Zalo Bot as an automated account on the Zalo platform ("một tài khoản tự động (bot) hoạt động trên nền tảng Zalo"). Documented API pages: getMe, getUpdates, setWebhook, testWebhook, deleteWebhook, getWebhookInfo, sendMessage, sendPhoto, sendSticker, sendVoice, sendChatAction. sendVideo is not listed. — [Docs home](https://bot.zapps.me/docs/)
- Base URL and call pattern: `https://bot-api.zaloplatforms.com/bot${BOT_TOKEN}/functionName`. Token format `12345689:abc-xyz`; the token "doesn't expire until you reset it". The token is in the URL path (no header auth). — [Authorize](https://bot.zapps.me/docs/authorize/)
- Registration: in the Zalo app search the OA "Zalo Bot Manager", choose "Tạo bot" (opens the Zalo Bot Creator app), enter a bot name that must start with "Bot" (e.g. "Bot MyShop"), confirm. The system then messages your Zalo account with the bot info and Bot Token. Two update methods: long polling and webhook. — [Create bot](https://bot.zapps.me/docs/create-bot/)
- sendMessage: POST, JSON. Params: `chat_id` (string, required), `text` (required, 1-2000 chars), `parse_mode` (`markdown`|`html`, optional), `text_styles` (optional array; ignored if parse_mode is set). Example body: `{"chat_id":"abc.xyz","text":"Xin chào bạn"}`. Response: `{"ok":true,"result":{"message_id":"82599fa32f56d00e8941","date":1749632637199}}`. — [sendMessage](https://bot.zapps.me/docs/apis/sendMessage/)
- sendPhoto: POST `https://bot-api.zaloplatforms.com/bot${BOT_TOKEN}/sendPhoto`. Params: `chat_id` (required), `photo` (string, required, described as "Đường dẫn hình ảnh" = image path/URL), `caption` (optional, 1-2000 chars). No image size limit stated. Page last updated 16/12/2025. The sample code section did not render. — [sendPhoto](https://bot.zapps.me/docs/apis/sendPhoto/)
- sendVoice: `chat_id` (1-1 chats only; a group ID may return success without delivering), `voice_url` must be a valid URL ending in `.aac`; no captions; no size limits stated. Last updated 15/6/2026. — [sendVoice](https://bot.zapps.me/docs/apis/sendVoice/)
- Third-party OpenClaw integration doc: media transfers capped at 5 MB by default (`mediaMaxMb`), a client-side setting of that integration, not a verified Zalo limit. — [OpenClaw zalo.md](https://cdn.jsdelivr.net/npm/@hanzo/bot@2026.5.12/docs/channels/zalo.md)
- Pricing: docs nav has a "Giá gói" (pricing) link, but the page returned HTTP 500 and the Terms mention "subscription plan" and say additional fees will be announced before payment obligation. A third-party SDK listing shows "Free" for the SDK, not the platform. — [Terms](https://bot.zapps.me/docs/terms/); [SDK listing](https://www.toolcenter.ai/en/tools/zalobot-sdk-php)
- Bot creation is free-form via Zalo app; n8n template confirms token `bot_id:secret_key` and says it is not Zalo Official Account. — [n8n workflow 14816](https://n8n.io/workflows/14816)

### Inferences
- Because sendPhoto takes a string "path/URL", the safest implementation is to host the snapshot at a reachable HTTPS URL and pass that URL (as Telegram-style APIs do). Multipart upload is not documented, so don't assume it.
- For video, workaround options: (a) send an animated GIF/still frames as photos (GIF support is unverified); (b) send a text message containing a link to the clip hosted on your own server/NAS/Cloudflare tunnel; (c) use a parallel channel (Telegram) for the actual clip.
- Both "ok" and 429 "Quota exceeded" exist, so quotas exist, but amounts are unpublished.

### Gaps
- Official free tier / plan prices and message quotas: pricing pages returned HTTP 500; unverified.
- Whether `photo` accepts multipart upload or only a public URL; max image size; whether GIF/MP4 is accepted by sendPhoto: not stated.
- sendVideo / sendDocument: absent from the docs menu (as of the fetch), no evidence they exist.
- Dedicated "last updated" for the whole platform: only per-page dates (sendPhoto 16/12/2025; sendVoice 15/6/2026).

## 2. Chat/user ID, polling vs webhook, proactive push, rate limits

### Takeaway
Get `chat_id` by having the user message the bot once and reading `chat.id` from getUpdates (or a webhook). In a private chat, `chat.id` equals `from.id`. Proactive push without a time window is NOT documented either way; treat as unverified and test.

### Cited Findings
- getUpdates: POST `https://bot-api.zaloplatforms.com/bot${BOT_TOKEN}/getUpdates`, param `timeout` (seconds; default 30). Result has same structure as webhook events. Sample: `"event_name":"message.text.received"`, `"chat":{"id":"6ede9afa66b88fe6d6a9","chat_type":"PRIVATE"}`, `"from":{"id":"6ede9afa66b88fe6d6a9","display_name":"Ted","is_bot":false}`. Does not work if a webhook is set; call deleteWebhook first. Recommended only for local development/testing, not production. — [getUpdates](https://bot.zapps.me/docs/apis/getUpdates/)
- Webhook: Zalo POSTs JSON; sends header `X-Bot-Api-Secret-Token` equal to the `secret_token` you set in setWebhook; HTTPS recommended (not stated as mandatory). Events: `message.text.received`, `message.image.received`, `message.sticker.received`, `message.voice.received`, `message.unsupported.received`. `chat.chat_type` is `PRIVATE` or `GROUP` (group is Beta). "Use chat.id to send replies." Retry policy/timeouts not stated. — [Webhook](https://bot.zapps.me/docs/webhook/)
- Error codes: 400 bad path/API name; 401 token expired/invalid; 403 listed as "Internal server error" (sic); 404 not found; 408 request timeout; 429 "Quota exceeded - Vượt quá giới hạn sử dụng API". No numeric limits given. — [Error codes](https://bot.zapps.me/docs/error-code/)
- Getting updates by long polling is the default in third-party OpenClaw integration, which also says polling and webhook are mutually exclusive; outbound text chunked at 2000 chars. — [OpenClaw zalo.md](https://cdn.jsdelivr.net/npm/@hanzo/bot@2026.5.12/docs/channels/zalo.md)
- Terms: Zalo may suspend, restrict or terminate developer accounts without notice for violations; developers must not overload or disrupt the platform; developers must inform end users before they interact with a bot. No explicit spam or proactive-messaging rule. — [Terms](https://bot.zapps.me/docs/terms/)

### Inferences
- The docs describe only reply-style flows (sendMessage with `chat_id` from an incoming event). Nothing documents a 24/48h window for Bot Platform, unlike OA. Sending to a stored chat_id days later is plausibly allowed, but must be tested empirically before relying on it.
- A 429 handler with backoff and de-duplication of alerts (cooldown per event type) is prudent since limits are unpublished.

### Gaps
- Any 24h/48h window or "user must have messaged recently" rule for Bot Platform: not documented (page "create-bot" explicitly doesn't cover it). Unverified.
- Rate limit numbers: unpublished.
- Official ToS wording on automated notification bots: only the generic clauses above.

## 3. Zalo Official Account (OA) API

### Takeaway
OA API is the heavier, business-oriented route. Official developers.zalo.me pages could not be read (fetch returned only the title), so details below are third-party and partially conflicting. Free-form OA messages are bound by a 48h "consultation" window and quotas; ZNS (template notifications) is paid.

### Cited Findings
- Third-party SDK docs: consultation (CS) messages via `openapi.zalo.me/v3.0/oa/message/cs`; OA may only send within 48 hours of the user's last interaction (messaging OA, button/quick reply click, calling, visiting the OA's website); content must be consultation/support related. Quota categories: reply, free per-plan, purchased, reward; messages without quota are charged. — [redai-zalo-sdk CONSULTATION_SERVICE.md](https://unpkg.com/@warriorteam/redai-zalo-sdk@1.11.1/docs/CONSULTATION_SERVICE.md) (unofficial)
- Viettel Store claims the basic plan is free with 15 out-of-window consultation messages, which conflicts with the same table's trial figure of 42,000; flagged as inconsistent. — [viettelstore.vn](https://viettelstore.vn/tin-tuc/zalo-oa-co-mat-phi-khong)
- VnReview: Zalo's "free for all" era is ending; CRM/ERP API integration may require paid OA verification and/or paid plans. — [VnReview](https://vnreview.vn/threads/zalo-thu-phi-ai-huong-loi-ai-chiu-thiet-va-nguoi-dung-can-phai-lam-gi.57909/latest)
- ZNS: one source says about 200 VND per message (220 incl. VAT), another old summary gives free broadcast of up to 40 items/month; undated and possibly outdated. New OA limited to 5,000 messages/day and no ZNS Tag 3 access. — [Egany recap](https://egany.com/ecommerce-cro/recap-ega-cafe-8-giai-phap-zalo-business-cho-doanh-nghiep); [BrandsVietnam](https://www.brandsvietnam.com/congdong/topic/lo-trinh-trien-trien-khai-tin-zns-tag-3-tu-cham-soc-khach-hang-den-tang-truong-doanh-thu-hau-mai) (URL as returned by search tool may be slightly altered; unverified)

### Inferences
- OA needs a business/organization identity for verification and is not a natural fit for a personal home-camera alert; the Bot Platform is the simpler route.

### Gaps
- Official developers.zalo.me docs, current price list, OA verification requirements, and last-updated dates: not retrievable in this session.

## 4. Unofficial libraries (zca-js, zlapi, etc.)

### Takeaway
They automate a personal Zalo account by emulating Zalo Web and can get the account locked or banned; not ToS-safe.

### Cited Findings
- zca-js: "unofficial Zalo API for personal account. It work by simulating the browser to interact with Zalo Web"; maintainers: "We are not responsible if your account is locked or banned by Zalo. Use it at your own risk." — [zca-js README (jsDelivr)](https://cdn.jsdelivr.net/npm/zca-js@2.2.0/README.md)
- OpenClaw docs on the zca-js-based "Zalo Personal" channel warn of possible suspension or ban; only one web listener per account, and opening Zalo in a browser stops the listener. — [OpenClaw zalouser](https://docs.openclaw.ai/plugins/zalouser.md)
- v2.0 dropped the `sharp` dependency; sending images by file path requires a user-supplied `imageMetadataGetter`. — zca-js README above.

### Inferences
- Upside: can send images/videos to a normal user without the bot-start step. Downside: risk of losing the personal account; use only a throwaway account if at all.

### Gaps
- zlapi (Python) not researched directly; no documented ban cases or official Zalo statement on third-party clients found (actual ban likelihood unverified).

## 5. Fallback/parallel channels (Telegram, ntfy, email) and recommendation

### Takeaway
Sources were not fetched for these in this session; statements below are from general knowledge and MUST be verified against the Telegram Bot API docs (core.telegram.org/bots/api), ntfy docs (docs.ntfy.sh) before use.

### Cited Findings
- None fetched this session (unverified).

### Inferences
- Telegram Bot API (unverified here) natively supports sendMessage/sendPhoto/sendVideo via multipart upload, so it is the best parallel channel for the video clip; ntfy (self-hostable, HTTP PUT with attachments) and SMTP email are good zero-cost redundancy.
- Recommendation: primary = Zalo Bot Platform (official, free to create, ToS-compliant) for text + snapshot (photo via public/tunnelled URL); clip delivered as a link in the Zalo text message plus the full clip on Telegram/ntfy/email. Avoid unofficial libraries for the main path. Verify free-tier and proactive-send behavior empirically.

### Gaps
- Telegram/ntfy/email limits and ToS were not sourced here.

## Minimal code (derived strictly from the documented endpoints above; photo as URL)

```python
import httpx

BASE = "https://bot-api.zaloplatforms.com/bot{token}/{method}"
TOKEN = "12345689:abc-xyz"  # from Zalo Bot Manager; load from env, never hardcode

def call(method: str, payload: dict | None = None) -> dict:
    r = httpx.post(BASE.format(token=TOKEN, method=method), json=payload or {}, timeout=40)
    r.raise_for_status()
    return r.json()

# One-time: the user opens Zalo, messages the bot ("hi"), then:
#   call("deleteWebhook")           # getUpdates won't work while a webhook is set
#   updates = call("getUpdates", {"timeout": "30"})
#   chat_id = updates["result"]["chat"]["id"]   # shape per docs sample; verify if result is object or list

def send_text(chat_id: str, text: str) -> dict:
    return call("sendMessage", {"chat_id": chat_id, "text": text[:2000]})

def send_photo(chat_id: str, photo_url: str, caption: str = "") -> dict:
    return call("sendPhoto", {"chat_id": chat_id, "photo": photo_url, "caption": caption[:2000]})
```

Notes: the getUpdates `result` shape (single object vs list) was only shown by sample as an object with `event_name`/`chat`/`from`; verify live. Passing `photo` as a URL is an inference from "đường dẫn hình ảnh"; multipart upload is undocumented. Snapshot must be reachable at an HTTPS URL (e.g. via Cloudflare Tunnel or object storage) at send time.
