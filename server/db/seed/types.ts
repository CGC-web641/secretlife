import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { Random } from "@/server/adapters/random";
import type { Tx } from "@/server/db/client";
import { isDistrict, type District } from "@/shared/districts";

/** What every seed step works with. All writes go through `tx` (the seed is one transaction). */
export interface SeedContext {
  readonly tx: Tx;
  readonly clock: Clock;
  readonly random: Random;
}

export type SeedEnv = "development" | "test" | "staging" | "production";

export interface SeedOptions {
  readonly appEnv: SeedEnv;
  readonly appUrl: string;
  /** Folder holding the storefront's static files (`public/`), for the placeholder product art. */
  readonly publicDir: string;
  /** Where the one-off console lines go (invite links, demo password). */
  readonly print: (line: string) => void;
}

/** Ids of seeded catalogue rows, keyed the way the mock orders refer to them. */
export interface CatalogRefs {
  /** Mock product id (p1, p2, ...) → database row. */
  readonly products: ReadonlyMap<string, { readonly id: string; readonly slug: string; readonly kind: "personalised" | "wall_art" }>;
  /** Frame colour name → hex. */
  readonly colourHex: ReadonlyMap<string, string>;
  /** Add-on name → id and price in cents. */
  readonly addOns: ReadonlyMap<string, { readonly id: string; readonly priceCents: number }>;
}

export interface SeedSummary {
  readonly categories: number;
  readonly products: number;
  readonly sizes: number;
  readonly colours: number;
  readonly addOns: number;
  readonly admins: number;
  readonly customers: number;
  readonly orders: number;
}

/** Whole rupees (mock data) to integer cents. */
export function rupeesToCents(rupees: number): number {
  return Math.round(rupees * 100);
}

/** A mock district name, checked against the 25 districts. */
export function asDistrict(value: string): District {
  if (!isDistrict(value)) throw new Error(`seed: unknown district ${value}`);
  return value;
}

/** "077 123 4567" → "+94771234567" (E.164, Sri Lankan mobile). */
export function toE164(localPhone: string): string {
  const digits = localPhone.replace(/\D/g, "");
  const e164 = `+94${digits.replace(/^0/, "")}`;
  if (!/^\+947\d{8}$/.test(e164)) throw new Error("seed: mock phone isn't a Sri Lankan mobile number");
  return e164;
}
