import { describe, expect, it } from "vitest";
import { createTtlFlag } from "../ttl-flag";

const clock = () => {
  let t = 0;
  return { now: () => t, advance: (ms: number) => (t += ms) };
};

describe("createTtlFlag", () => {
  it("loads once per TTL and shares an in-flight load", async () => {
    const c = clock();
    let loads = 0;
    const flag = createTtlFlag(async () => ((loads += 1), true), { ttlMs: 1000, fallback: false, now: c.now });
    expect(await Promise.all([flag(), flag(), flag()])).toEqual([true, true, true]);
    c.advance(999);
    await flag();
    expect(loads).toBe(1);
    c.advance(1);
    await flag();
    expect(loads).toBe(2);
  });

  it("uses the fallback until a load succeeds, then keeps the last good value through failures", async () => {
    const c = clock();
    let mode: "fail" | true | false = "fail";
    let errors = 0;
    const flag = createTtlFlag(async () => {
      if (mode === "fail") throw new Error("postgres://secret@host");
      return mode;
    }, { ttlMs: 10, fallback: false, now: c.now, onError: () => (errors += 1) });
    expect(await flag()).toBe(false);
    mode = true;
    c.advance(10);
    expect(await flag()).toBe(true);
    mode = "fail";
    c.advance(10);
    expect(await flag()).toBe(true);
    expect(errors).toBe(2);
  });
});
