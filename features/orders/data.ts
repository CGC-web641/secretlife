// Mock orders, still used by the overview's revenue, sales and "latest uploads" cards until the
// reports module lands (TODO(prompt-13)). The orders board itself reads real data (prompt 09).
import { addOns } from "@/shared/mock-data/catalog";
import { orders, type Order } from "@/shared/mock-data/orders";

export const mockOrders: readonly Order[] = orders;

export const mockOrderTotal = (o: Order) =>
  o.items.reduce((a, i) => a + i.price * i.qty, 0) + o.shippingFee + o.addOns.reduce((a, n) => a + (addOns.find((x) => x.name === n)?.price ?? 0), 0);
