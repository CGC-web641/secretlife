import "server-only";
import { z } from "zod";
import type { DbOrTx } from "@/server/db/client";
import type { CheckoutSettings, CheckoutSettingsSource } from "@/server/modules/checkout";
import type { StoreSettingsRepository } from "./ports";

/**
 * Placeholder until the owner sets `bank_transfer_details`.
 * TODO(client): the real bank, branch, account name and number.
 */
export const BANK_DETAILS_DEFAULT = { bank: "Commercial Bank", branch: "Nugegoda", accountName: "Secret Life (Pvt) Ltd", accountNumber: "To be confirmed" } as const;
export const CHECKOUT_DEFAULTS = { codEnabled: true, bankTransferEnabled: true, codMaxOpenPerPhone: 2, turnstileEnabled: false } as const;

const BankDetails = z.strictObject({
  bank: z.string().min(1).max(80),
  branch: z.string().min(1).max(80),
  accountName: z.string().min(1).max(80),
  accountNumber: z.string().min(1).max(40),
});

const flag = (value: unknown, fallback: boolean): boolean => (typeof value === "boolean" ? value : fallback);

/** Payment flags and bank details for checkout (the checkout module's `CheckoutSettingsSource` port). */
export class CheckoutSettingsReader implements CheckoutSettingsSource {
  constructor(private readonly settings: StoreSettingsRepository) {}

  async checkoutSettings(db: DbOrTx): Promise<CheckoutSettings> {
    const [cod, bank, turnstile, maxOpen, details] = await Promise.all([
      this.settings.getJson(db, "cod_enabled"),
      this.settings.getJson(db, "bank_transfer_enabled"),
      this.settings.getJson(db, "turnstile_enabled"),
      this.settings.getIntegers(db, ["cod_max_open_per_phone"]),
      this.settings.getJson(db, "bank_transfer_details"),
    ]);
    const parsed = BankDetails.safeParse(details);
    return {
      codEnabled: flag(cod, CHECKOUT_DEFAULTS.codEnabled),
      bankTransferEnabled: flag(bank, CHECKOUT_DEFAULTS.bankTransferEnabled),
      turnstileEnabled: flag(turnstile, CHECKOUT_DEFAULTS.turnstileEnabled),
      codMaxOpenPerPhone: Math.max(0, maxOpen.get("cod_max_open_per_phone") ?? CHECKOUT_DEFAULTS.codMaxOpenPerPhone),
      bankDetails: parsed.success ? parsed.data : BANK_DETAILS_DEFAULT,
    };
  }
}
