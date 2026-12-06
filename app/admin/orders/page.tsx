import type { Metadata } from "next";
import { STAGES, type OrderStage } from "@/lib/data";
import { OrdersBoard } from "./OrdersBoard";

export const metadata: Metadata = { title: "Orders" };

type Props = { searchParams: Promise<{ stage?: string }> };

/** Reads ?stage= on the server (links from the overview pipeline) so the right tab is open on first paint. */
export default async function OrdersPage({ searchParams }: Props) {
  const { stage } = await searchParams;
  const initial: OrderStage = STAGES.some((s) => s.id === stage) ? (stage as OrderStage) : "new";
  return <OrdersBoard key={initial} initialStage={initial} />;
}
