# ADR 0033: Orders take wall art stock, and a "Ready to ship" stage

**Status:** accepted (2026-12-21) · Amends ADR 0032 (stock was a number the owner kept by hand) and ADR 0016 (order workflow). Requested by the client.

## Context
The client wants each order to lower the wall art quantity, and customers never to order more than the shop shows. Staff also want one button that tells the customer the order is done.

## Decision
1. **Placing an order takes the pieces**, inside the order's transaction and with the product rows locked, so the last piece sells once. Taking them at payment instead would let two customers pay for the same piece.
2. **`order_items.stock_taken` records what a line holds:** null means the product wasn't counted, 0 means the pieces were returned. Returning and taking again are safe to repeat, and orders placed before this change never return pieces they didn't take.
3. **Pieces go back** when the order is cancelled or charged back before shipping, or when its time to pay is over: 24 hours for card, 72 hours for bank transfer. A bank order whose slip is waiting for staff keeps them. A refund alone doesn't return them.
4. **A late payment takes them again.** If they were sold meanwhile, the order is still recorded as paid and is flagged for the owner (`paid_but_out_of_stock`). A card retry is refused instead, before any money moves.
5. **A quantity of 0 shows "Sold out"** and blocks checkout until the owner adds stock. The owner's Sold out label still blocks orders at any quantity. An empty quantity means no limit.
6. **Saving a product keeps the current stock** unless the owner changed the number in the form (`stockQuantityWas`). A typed number is a new count and wins.
7. **`ready_to_ship` is a stage** between production and shipped. It needs the finished production checklist. An order with only wall art has nothing to design or approve, so it can go there straight from `new` or `designing`. A personalised order can't skip the customer's proof approval. Shipping directly from production still works.

## Consequences
- Migration `0014_orders_take_stock` adds one enum value, one column and one check. It changes no existing rows.
- Someone can hold stock without paying until the order expires. The order rate limits keep this small.
- Pages refresh at once after an order, a cancellation or a bank verification. Pieces returned by the hourly job can take up to an hour more to show; checkout always uses the live number.
- Orders are only delivered by courier; customers never collect them (confirmed by the owner). So the messages say the order "will be handed to our courier within the next 2–3 days".
