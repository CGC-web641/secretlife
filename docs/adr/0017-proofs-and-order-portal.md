# ADR 0017: Proofs, proof links and the order portal

**Status:** accepted · **Date:** 2026-12-13 · **Prompt:** 10 (with the customer-accounts amendment)

## Context
After design, the studio sends a proof. The customer approves it or asks for changes, and approval starts printing. The proof is the shop's creative work and shows the customer's photos. It must not leak, be indexed or be reused as a finished print. The customer-accounts amendment also says proof links work only for the order's owner, and that the account area becomes a full order portal.

## Decision
1. **One token per proof version.** 32 random bytes (`Token.generate`) are sent in the link. Only the SHA-256 hash is stored (`proofs.token_hash`). A link is valid until the proof is decided or for 30 days. Sending version n+1 makes older links read-only ("replaced by a newer version"). It doesn't make them 404, so the customer still sees what they approved.
2. **The raw token is never stored, even for the notification.** The prompt's `proof.sent` outbox message would carry the link. Instead it carries `tokenEnc`: the token encrypted with the app's `SecretBox` (AES-GCM) under the context `outboxTokenContext("proof.sent", proofId)`, the same scheme as staff invitations. The notifications module (prompt 11) decrypts it when it sends, and redacts it afterwards. A database dump on its own gives no working links.
3. **Session required, and owner only.** `/proof/[token]` redirects to log in when signed out (with `returnTo`; `/proof` is on the allowlist). Malformed, unknown and other customers' tokens all answer the same 404 ("We couldn't find that proof."), so a token can't be probed for existence. Only the customer's own expired, undecided link gets the friendly 410 page.
4. **The portal reaches proofs by order number.** Raw tokens can't be recovered, so `/account/orders/[number]/proof` shows the order's latest proof and uses `decideForOrder`. Both paths share the same checks and rate limit.
5. **Customers only ever see a watermarked preview.** `ProofMediaService.createPreview` decodes the verified proof upload, fits it into 1600 px, tiles "SECRET LIFE · PROOF" diagonally across the whole image, and stores a WebP as a separate verified upload (`proofs.preview_upload_id`). Light areas darken and dark areas lighten, so the mark shows on any design. The glyphs are a small built-in bitmap font: the Workers runtime has no canvas or font rendering, and a font library would be a new dependency. The original file is never signed for the customer. Preview links last 10 minutes.
6. **PDF proofs have no preview.** We can't rasterise PDFs in a Worker without a large new dependency. The page says the proof is a PDF and points to the email or WhatsApp message. The studio is expected to send image proofs. `TODO(client)`: confirm.
7. **Decisions.** Only the latest pending proof of an order in `proof_sent` can be decided. "Changes" needs a note of 10–1000 characters. The decision records the time and IP, moves the stage through the orders state machine (the customer actor), and writes audit, event and outbox in one transaction. When a change request goes beyond `free_revisions` (setting, default 2), the customer sees "Additional revisions may incur a fee" and the owner gets `alert.proof_extra_revision`. Nothing is charged automatically. Staff can still record a decision taken over WhatsApp (prompt 09). That marks the pending proof as decided by staff, with their note as evidence.
8. **The portal shows only what the customer should see.** The timeline keeps customer-safe events (no internal notes, no staff names). The delivery address and phone are masked: the full details stay in the address book. The tracking link comes from the `courier_tracking_urls` setting (https templates with `{tracking}`). Photo thumbnails are signed for 10 minutes.
9. **Headers.** `lib/private-headers.mjs` (used by `next.config.mjs` and tested on its own) sends `noindex`, `no-referrer` and `private, no-store` for `/proof/*` and `/account/orders/*`.

## Consequences
- The notifications module must decrypt `tokenEnc` to build the link, and redact it after sending.
- A lost link can't be re-sent as is. The customer can always use the portal, or the studio sends a new version.
- The built-in watermark font covers only the characters in "SECRET LIFE · PROOF". Changing the text means adding glyphs.
- Two pages call the same service with different lookups (token or number). Their tests cover both.
