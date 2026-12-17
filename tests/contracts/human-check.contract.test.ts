import { describe, expect, it } from "vitest";
import { CloudflareTurnstile, TURNSTILE_VERIFY_URL } from "@/server/adapters/human-check/turnstile";
import { FakeHumanVerifier } from "@/server/adapters/human-check/types";
import { humanVerifierContract } from "./human-check.contract";

const SECRET = "0x4AAAAAAAsecret";
const GOOD = "XXXX.DUMMY.TOKEN.XXXX";

type Answer = { readonly status?: number; readonly body?: unknown; readonly error?: Error };

/** A stand-in for Cloudflare's siteverify endpoint (no network in tests). */
function siteverify(answer: (form: URLSearchParams) => Answer) {
  const seen: URLSearchParams[] = [];
  const fetchFn = (async (url: string | URL | Request, init?: RequestInit) => {
    expect(String(url)).toBe(TURNSTILE_VERIFY_URL);
    expect(init?.method).toBe("POST");
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    const form = new URLSearchParams(init?.body as URLSearchParams);
    seen.push(form);
    const { status = 200, body, error } = answer(form);
    if (error) throw error;
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return { fetchFn, seen };
}

const cloudflare = (answer: (form: URLSearchParams) => Answer, allowedHosts = ["secretlife.lk"]) => {
  const { fetchFn, seen } = siteverify(answer);
  return { verifier: new CloudflareTurnstile({ secret: SECRET, allowedHosts, fetch: fetchFn }), seen };
};

const honest = (form: URLSearchParams): Answer => ({
  body: form.get("response") === GOOD && form.get("secret") === SECRET ? { success: true, hostname: "secretlife.lk" } : { success: false, "error-codes": ["invalid-input-response"] },
});

humanVerifierContract("FakeHumanVerifier", () => ({ verifier: new FakeHumanVerifier(GOOD), goodToken: GOOD }));
humanVerifierContract("CloudflareTurnstile", () => ({ verifier: cloudflare(honest).verifier, goodToken: GOOD }));

describe("CloudflareTurnstile specifics", () => {
  it("sends the secret, the token and the client IP as a form", async () => {
    const { verifier, seen } = cloudflare(honest);
    await verifier.verify(GOOD, "203.0.113.5");
    expect(Object.fromEntries(seen[0] ?? [])).toEqual({ secret: SECRET, response: GOOD, remoteip: "203.0.113.5" });
  });

  it("makes no call for a missing token", async () => {
    const { verifier, seen } = cloudflare(honest);
    await verifier.verify(undefined, undefined);
    expect(seen).toHaveLength(0);
  });

  it("refuses a success for another hostname (a token minted on someone else's site)", async () => {
    const { verifier } = cloudflare(() => ({ body: { success: true, hostname: "evil.example" } }));
    await expect(verifier.verify(GOOD, undefined)).resolves.toBe(false);
  });

  it("accepts Cloudflare's test hostname only when it is allowed", async () => {
    const answer = () => ({ body: { success: true, hostname: "example.com" } });
    await expect(cloudflare(answer).verifier.verify(GOOD, undefined)).resolves.toBe(false);
    await expect(cloudflare(answer, ["secretlife.lk", "example.com"]).verifier.verify(GOOD, undefined)).resolves.toBe(true);
  });

  it.each<[string, Answer]>([
    ["a network error", { error: new TypeError("fetch failed") }],
    ["a timeout", { error: new DOMException("timed out", "TimeoutError") }],
    ["a server error", { status: 500, body: { success: true, hostname: "secretlife.lk" } }],
    ["a malformed answer", { body: { ok: "yes" } }],
    ["a replayed token", { body: { success: false, "error-codes": ["timeout-or-duplicate"] } }],
  ])("fails closed on %s", async (_label, answer) => {
    await expect(cloudflare(() => answer).verifier.verify(GOOD, undefined)).resolves.toBe(false);
  });
});
