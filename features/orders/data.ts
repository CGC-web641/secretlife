// Order helpers for the admin UI. The mock data itself lives in shared/mock-data/orders.ts
// so the dev seed can use the same source. Orders (and their add-on prices) stay mock data until prompt 09.
import { addOns } from "@/shared/mock-data/catalog";
import type { Order } from "@/shared/mock-data/orders";

export * from "@/shared/mock-data/orders";

export const orderTotal = (o: Order) =>
  o.items.reduce((a, i) => a + i.price * i.qty, 0) + o.shippingFee + o.addOns.reduce((a, n) => a + (addOns.find((x) => x.name === n)?.price ?? 0), 0);
