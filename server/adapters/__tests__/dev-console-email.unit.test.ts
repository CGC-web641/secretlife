import { describe, expect, it, vi } from "vitest";
import { DevConsoleEmailAdapter, maskEmail, withDevConsole } from "@/server/adapters/email/dev-console";
import { MemoryEmailAdapter } from "@/server/adapters/email/memory";
import { parseEnv } from "@/server/config/env";
import { createEmail } from "@/server/container";

const CODE_EMAIL = { to: "nimali@example.test", subject: "Your Secret Life code: 123456", text: "Your Secret Life code is 123456.", html: "<p>123456</p>" };

describe("dev console email", () => {
  it("prints the subject and text (with the code) and a masked address in development", async () => {
    const print = vi.fn();
    const inner = new MemoryEmailAdapter();
    await withDevConsole("development", inner, print).send(CODE_EMAIL);
    expect(print).toHaveBeenCalledOnce();
    const line = String(print.mock.calls[0]?.[0]);
    expect(line).toContain("123456");
    expect(line).toContain("n***@example.test");
    expect(line).not.toContain("nimali@");
    expect(inner.sent).toHaveLength(1);
  });

  it.each(["production", "staging", "test"] as const)("never prints in %s, and can't even be created there", async (appEnv) => {
    const print = vi.fn();
    const inner = new MemoryEmailAdapter();
    const adapter = withDevConsole(appEnv, inner, print);
    expect(adapter).toBe(inner);
    await adapter.send(CODE_EMAIL);
    expect(print).not.toHaveBeenCalled();
    expect(() => DevConsoleEmailAdapter.create(appEnv, inner, print)).toThrow(/local development only/);
  });

  it.each(["production", "staging", "test"] as const)("the composition root never prints codes in %s", async (appEnv) => {
    const print = vi.fn();
    const env = appEnv === "test"
      ? parseEnv({ APP_ENV: "test" })
      : { ...parseEnv({ APP_ENV: "development" }), APP_ENV: appEnv };
    await createEmail(env, print).send(CODE_EMAIL);
    expect(print).not.toHaveBeenCalled();
  });

  it("prints in development through the composition root", async () => {
    const print = vi.fn();
    await createEmail(parseEnv({ APP_ENV: "development" }), print).send(CODE_EMAIL);
    expect(print).toHaveBeenCalledOnce();
  });

  it("masks addresses down to the first character and the domain", () => {
    expect(maskEmail("nimali@example.test")).toBe("n***@example.test");
    expect(maskEmail("broken")).toBe("***");
  });
});
