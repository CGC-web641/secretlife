import { describe, expect, it } from "vitest";
import { JsonLogger, MemoryLogger, redactValue } from "@/server/lib/logger";

const fixedNow = (): Date => new Date("2026-02-14T03:00:00.000Z");

function capture(level: "debug" | "info" = "debug"): { logger: JsonLogger; lines: Record<string, unknown>[] } {
  const lines: Record<string, unknown>[] = [];
  const logger = new JsonLogger({ level, now: fixedNow, sink: (line) => lines.push(JSON.parse(line) as Record<string, unknown>) });
  return { logger, lines };
}

describe("redactValue", () => {
  it.each(["password", "customerEmail", "phone_number", "shipping_address", "Authorization", "md5sig", "publicToken", "totpSecret"])(
    "redacts the %s field",
    (key) => {
      expect(redactValue({ [key]: "value" })).toEqual({ [key]: "[redacted]" });
    },
  );

  it("redacts nested personal fields but keeps ids and codes", () => {
    const out = redactValue({ order: { id: "o-1", customer: { email: "a@b.lk" } }, code: "NOT_FOUND" });
    expect(out).toEqual({ order: { id: "o-1", customer: { email: "[redacted]" } }, code: "NOT_FOUND" });
  });

  it("masks email addresses inside free text", () => {
    expect(redactValue("failed for nethmi@example.lk today")).toBe("failed for [redacted-email] today");
  });

  it.each(["0771234567", "+94771234567", "+94 77 123 4567", "0094-77-1234567", "077 123 4567"])(
    "masks the Sri Lankan mobile number %s inside free text",
    (phone) => {
      expect(redactValue(`could not reach ${phone} today`)).toBe("could not reach [redacted-phone] today");
    },
  );

  it("leaves order numbers, amounts and timestamps that are not phone numbers alone", () => {
    const text = "order SL-260214-0042 for 419000 cents at 1771037200000";
    expect(redactValue(text)).toBe(text);
  });

  it("drops the bound values Drizzle echoes into a failed query's message", () => {
    const message = 'Failed query: insert into "orders" ("contact_name", "address") values ($1, $2)\nparams: Nimali Perera,45/2, Temple Road';
    const out = redactValue(new Error(message)) as Record<string, unknown>;
    expect(out.message).toBe('Failed query: insert into "orders" ("contact_name", "address") values ($1, $2)\nparams: [redacted]');
    expect(JSON.stringify(out)).not.toContain("Temple Road");
  });

  it("drops the row Postgres echoes in a constraint violation", () => {
    expect(redactValue("Failing row contains (o-1, Nimali Perera, 45/2, Temple Road).")).toBe("Failing row contains ([redacted]).");
  });

  it("masks signatures in signed URLs", () => {
    const url = "https://acc.r2.cloudflarestorage.com/b/k?X-Amz-Expires=600&X-Amz-Signature=abcdef";
    expect(redactValue(url)).not.toContain("abcdef");
  });

  it("serialises errors without throwing and redacts their message", () => {
    const out = redactValue(new Error("no user x@y.com")) as Record<string, unknown>;
    expect(out.name).toBe("Error");
    expect(out.message).toBe("no user [redacted-email]");
  });

  it("stops at a fixed depth", () => {
    const deep = { a: { b: { c: { d: { e: { f: { g: 1 } } } } } } };
    expect(JSON.stringify(redactValue(deep))).toContain("[truncated]");
  });
});

describe("JsonLogger", () => {
  it("writes one JSON line with level, event, time and bindings", () => {
    const { logger, lines } = capture();
    logger.child({ requestId: "r-1" }).info("order.created", { orderId: "o-1" });
    expect(lines).toEqual([
      { level: "info", event: "order.created", time: "2026-02-14T03:00:00.000Z", requestId: "r-1", orderId: "o-1" },
    ]);
  });

  it("drops entries below the configured level", () => {
    const { logger, lines } = capture("info");
    logger.debug("noise");
    logger.warn("kept");
    logger.error("kept.too");
    expect(lines.map((line) => line.event)).toEqual(["kept", "kept.too"]);
  });

  it("redacts personal data before writing", () => {
    const { logger, lines } = capture();
    logger.info("checkout.started", { phone: "0771234567" });
    expect(JSON.stringify(lines)).not.toContain("0771234567");
  });
});

describe("MemoryLogger", () => {
  it("shares entries with its children and redacts them", () => {
    const logger = new MemoryLogger();
    logger.child({ requestId: "r" }).warn("x", { email: "a@b.lk" });
    logger.debug("y");
    logger.info("z");
    logger.error("w");
    expect(logger.entries[0]).toEqual({ level: "warn", event: "x", fields: { requestId: "r", email: "[redacted]" } });
    expect(logger.entries).toHaveLength(4);
  });
});
