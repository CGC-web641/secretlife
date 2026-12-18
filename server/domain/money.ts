import "server-only";
import type { Brand } from "@/server/domain/brand";
import { ValidationError } from "@/server/lib/errors";
import { formatLkr } from "@/shared/format";

export type Cents = Brand<number, "Cents">;

/**
 * An amount of Sri Lankan rupees, stored as non-negative integer cents. Immutable; every
 * operation returns a new Money. There are no floats anywhere in money arithmetic.
 */
export class Money {
  private constructor(readonly cents: Cents) {}

  static ofCents(cents: number): Money {
    if (!Number.isSafeInteger(cents) || cents < 0) {
      throw new ValidationError("An amount must be a whole, non-negative number of cents.");
    }
    return new Money(cents as Cents);
  }

  static zero(): Money {
    return new Money(0 as Cents);
  }

  static sum(amounts: readonly Money[]): Money {
    return amounts.reduce((total, amount) => total.add(amount), Money.zero());
  }

  add(other: Money): Money {
    return Money.ofCents(this.cents + other.cents);
  }

  /** Throws ValidationError if the result would be negative. */
  subtract(other: Money): Money {
    return Money.ofCents(this.cents - other.cents);
  }

  multiply(quantity: number): Money {
    if (!Number.isSafeInteger(quantity) || quantity < 0) {
      throw new ValidationError("A quantity must be a whole, non-negative number.");
    }
    return Money.ofCents(this.cents * quantity);
  }

  /**
   * The price after a whole-percent discount (0–100), rounded half up to the cent.
   * Integer arithmetic only: 4990 cents less 15% is 4241.5, which becomes 4242.
   */
  applyPercentOff(percent: number): Money {
    if (!Number.isSafeInteger(percent) || percent < 0 || percent > 100) {
      throw new ValidationError("A discount must be a whole percentage from 0 to 100.");
    }
    return Money.ofCents(Math.floor((this.cents * (100 - percent) + 50) / 100));
  }

  isZero(): boolean {
    return this.cents === 0;
  }

  greaterThan(other: Money): boolean {
    return this.cents > other.cents;
  }

  equals(other: Money): boolean {
    return this.cents === other.cents;
  }

  /** PayHere amount format: two decimals, no thousands separators (e.g. "4190.00"). */
  toPayHereAmount(): string {
    return `${Math.trunc(this.cents / 100)}.${String(this.cents % 100).padStart(2, "0")}`;
  }

  /** Display format, e.g. "Rs 4,190.00". */
  format(): string {
    return formatLkr(this.cents);
  }

  toJSON(): number {
    return this.cents;
  }
}
