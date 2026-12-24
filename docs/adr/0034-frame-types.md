# ADR 0034: Frame types, and one panel per item

**Status:** accepted (2026-12-23) · Amends ADR 0026 (the saved cart) and the pricing rule of prompt 05. Requested by the client.

## Context
The owner sells the same frame in several builds (mats, glass, wood…) at different prices. Customers must pick one. A customer who orders two or more of a product should also be able to give each one its own size, colour and frame type.

## Decision
1. **Frame types are a fourth option kind**, next to sizes, colours and add-ons, managed in Admin → Sizes & Frames. A type has a name (unique), a short description, an active flag and **a price for each size**. A size without a price doesn't offer that type. Tables `frame_types` and `frame_type_prices`, migration `0015_frame_types`.
2. **The owner picks which types each product offers** (`product_frame_types`), as with colours. Deleting a type that a product uses is refused; turning it off warns and hides it.
3. **The choice is required when a product offers any type.** The first type at the chosen size is preselected. Only the sizes where one of the offered types has a price can be bought, so a customer can never reach a size with nothing to pick. A product with no types works as before (`frameTypeId: null`).
4. **The price is added per unit:** size price + colour surcharge + frame type price, then the product discount over the sum, rounded half up. The server prices it again at checkout; the display mirror and the parity test cover the new term. The From price and the price range include the cheapest type.
5. **Order lines keep the type's name** (`order_items.frame_type_name`) and the price inside the unit price, so editing or deleting a type never changes past orders, receipts or proofs.
6. **A quantity of N shows N item panels** on the product page, each with its own size, colour, frame type and, for personalised frames, its own photos, text and notes. New items copy the previous item's options but not its photos. Each personalised item becomes its own cart line; identical wall art items stay one line with their count.
7. **Saved carts from before this change** load with no frame type. If the product now offers types, checkout says "Choose a frame type." and the customer adds it again.

## Consequences
- Migration `0015_frame_types` adds three tables and one nullable column. It changes no existing rows.
- One new server action, `settings.frame_type.save`. Linking types to a product goes through the existing product save.
- `TODO(client)`: confirm that a product discount also applies to the frame type price (the safer, simpler reading of "the price is what the customer sees", and the same as the colour surcharge).
- `TODO(client)`: the demo seed has no frame types; the owner adds the real ones and their prices.
