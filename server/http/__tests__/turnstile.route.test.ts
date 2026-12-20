import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { FakeHumanVerifier } from "@/server/adapters/human-check/types";
import { runAction, type ActionDefinition, type ActionRuntime } from "@/server/http/action";
import { TURNSTILE_FIELD } from "@/server/lib/human-check";
import { createTestContainer, type TestContainer } from "@/tests/setup/test-container";
import { createTestDb, type TestDb } from "@/tests/setup/test-db";

// Prompt 17 step 3: Turnstile on the forms that send email or check a password (guide §10.3).

const ORIGIN = "http://localhost:3000";
let testDb: TestDb;
let c: TestContainer;
let human: FakeHumanVerifier;

beforeAll(async () => {
  testDb = await createTestDb();
});
afterAll(async () => {
  await testDb.close();
});
beforeEach(async () => {
  await testDb.reset();
  human = new FakeHumanVerifier("good-token");
  c = createTestContainer(testDb.db, { human });
});

const Email = z.object({ email: z.string().email() }).strict();

function runtime(): ActionRuntime & { resolveActor: ReturnType<typeof vi.fn> } {
  return {
    headers: new Headers({ origin: ORIGIN }),
    cookie: { get: () => "some-session", set: () => undefined, clear: () => undefined },
    createContainer: () => c,
    resolveActor: vi.fn(async () => ({ type: "anonymous" as const })),
  } as ActionRuntime & { resolveActor: ReturnType<typeof vi.fn> };
}

function guarded(handler = vi.fn(async (_ctx: unknown, input: { email: string }) => input.email)): ActionDefinition<typeof Email, string> {
  return { name: "test.guarded", edge: "auth", human: true, schema: Email, auth: "public", handler };
}

function form(entries: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) data.append(key, value);
  return data;
}

describe("Turnstile in runAction", () => {
  it("passes with a valid token, which the strict schema never sees", async () => {
    const result = await runAction(runtime(), guarded(), form({ email: "a@example.test", [TURNSTILE_FIELD]: "good-token" }));
    expect(result).toEqual({ ok: true, data: "a@example.test" });
    expect(human.calls).toEqual([{ token: "good-token", ip: "203.0.113.10" }]);
  });

  it.each([
    ["missing", {}],
    ["forged", { [TURNSTILE_FIELD]: "forged" }],
  ])("answers HUMAN_CHECK_FAILED for a %s token, before the session lookup and the handler", async (_label, extra) => {
    const handler = vi.fn(async () => "never");
    const r = runtime();
    const result = await runAction(r, guarded(handler), form({ email: "a@example.test", ...extra }));
    expect(result).toMatchObject({ ok: false, error: { code: "HUMAN_CHECK_FAILED" } });
    expect(r.resolveActor).not.toHaveBeenCalled();
    expect(handler).not.toHaveBeenCalled();
  });

  it("checks the edge budget before calling Turnstile (a flood costs no siteverify calls)", async () => {
    c.ports.edgeLimiter.denyAll();
    await runAction(runtime(), guarded(), form({ email: "a@example.test", [TURNSTILE_FIELD]: "good-token" }));
    expect(human.calls).toHaveLength(0);
  });

  it("refuses the token field on an action that doesn't ask for Turnstile (strict schema)", async () => {
    const plain = { ...guarded(), human: false };
    const result = await runAction(runtime(), plain, form({ email: "a@example.test", [TURNSTILE_FIELD]: "good-token" }));
    expect(result).toMatchObject({ ok: false, error: { code: "VALIDATION" } });
  });

  it("is skipped when Turnstile isn't configured (local development)", async () => {
    c = createTestContainer(testDb.db);
    await expect(runAction(runtime(), guarded(), form({ email: "a@example.test" }))).resolves.toMatchObject({ ok: true });
  });
});

describe("which actions require Turnstile", () => {
  const HUMAN_ACTIONS: Record<string, readonly string[]> = {
    "app/(store)/(customer-auth)/actions.ts": [
      "customer.register", "customer.verify_email.resend", "customer.password.resend", "customer.login", "customer.password.reset_request",
    ],
    "app/(store)/newsletter/actions.ts": ["newsletter.subscribe"],
    "app/admin/(auth)/actions.ts": ["admin.login", "admin.password.reset_request"],
  };

  it.each(Object.entries(HUMAN_ACTIONS))("%s: sign-up, sign-in, code resends, reset requests and the newsletter are human-checked on the auth budget", (file, names) => {
    const source = readFileSync(file, "utf8");
    for (const name of names) {
      expect(source, name).toMatch(new RegExp(`name: "${name.replaceAll(".", "\\.")}", edge: "auth", human: true,`, "u"));
    }
  });

  it("never human-checks checkout (customers are signed in and verified, guide §10.3)", () => {
    for (const file of ["server/http/checkout-actions.ts", "app/(checkout)/checkout/actions.ts"]) {
      expect(readFileSync(file, "utf8")).not.toContain("human: true");
    }
  });
});
