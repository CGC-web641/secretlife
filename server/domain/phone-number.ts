import "server-only";
import { ValidationError } from "@/server/lib/errors";
import { normaliseLkMobile } from "@/shared/phone";

/** A Sri Lankan mobile number in E.164 form (+947XXXXXXXX). Immutable; validated when created. */
export class PhoneNumber {
  private constructor(readonly e164: string) {}

  /** @throws ValidationError for anything that isn't a Sri Lankan mobile (landlines included). */
  static parse(raw: string): PhoneNumber {
    const e164 = normaliseLkMobile(raw);
    if (e164 === null) throw new ValidationError(undefined, { phone: ["Enter a Sri Lankan mobile number, e.g. 077 123 4567."] });
    return new PhoneNumber(e164);
  }

  equals(other: PhoneNumber): boolean {
    return this.e164 === other.e164;
  }

  toString(): string {
    return this.e164;
  }
}
