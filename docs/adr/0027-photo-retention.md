# 0027. Customer photos are kept only as long as they are needed

Status: accepted (2026-12-19). Changes the periods in ADR 0016 and 0019.

## Context
The owner wants customers' photos gone soon after delivery, and photos that are never ordered gone with the cart. Until now photos and proofs stayed 90 days after shipping, and verified photos that were never ordered had no deletion date at all. Shipping also scheduled the order's bank slip with its photos, although slips must stay a year as payment evidence.

## Decision
| Files | Deleted |
|---|---|
| Photos and proofs of a shipped order | 15 days after shipping (the owner may choose 7–15) |
| Photos and proofs of a cancelled order | 7 days after cancelling (unchanged) |
| Photos removed from the cart, or left when it is emptied or the customer signs out | an hour later |
| Photos in an untouched cart | with the cart, 7 days after its last change |
| Bank slips | 1 year after the order ships or is cancelled, never with the photos |

1. **The clock starts at shipping.** There is no "delivered" stage, and parcels arrive within days, so this is never later than 15 days after delivery. The setting is capped in code: an older, longer stored value counts as 15.
2. **The browser reports cart changes** to `POST /api/uploads/cart` (`keep`, `discard`), because only it knows the cart. Only photos of the cart in the signed cookie change. If a report is lost, the 7-day date still applies.
3. **Placing an order clears the photo's date**, and a photo that is already due can't be ordered, so an ordered photo is never deleted by a cart rule.
4. **The nightly job does the deleting** (02:30, up to 200 files a night), so the privacy notice says "normally within 2 days".
5. **Migration `0011`** moves existing files and the stored setting to these rules.

## Consequences
- After 15 days a frame can't be reprinted or replaced from our copy. A late damage claim needs the customer's original; the privacy notice says so.
- If more than 200 files a night become due, the job falls behind: raise `PURGE_BATCH`.
- New accounts accept privacy version `2026-12-19`. `TODO(client)`: lawyer review, and whether existing customers must be told.
