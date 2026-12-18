# ADR 0024: Argon2id with @noble/hashes instead of hash-wasm

**Status:** accepted · **Date:** 2026-12-18

## Context
Passwords are hashed with argon2id (m = 19 MiB, t = 2, p = 1). `hash-wasm` did this by compiling WebAssembly from bytes embedded in its JavaScript. Cloudflare Workers don't allow that: `WebAssembly.compile(): Wasm code generation disallowed by embedder`. Tests run in Node, which allows it, so the problem only appeared on the first production deploy: sign-up, customer and staff login, password reset and invite acceptance all failed.

Options checked in workerd:
- **`hash-wasm`:** blocked, and it has no way to accept a precompiled module.
- **`node:crypto`:** `argon2Sync` doesn't exist there.
- **`@noble/hashes`:** works. It is plain JavaScript, and the output was identical for the same input.

## Decision
1. Use `argon2id` from **`@noble/hashes`**, pinned to 2.4.0, the version `otpauth` already uses. The owner approved it. `hash-wasm` is removed.
2. The algorithm, the parameters and the stored format don't change, so existing password hashes stay valid. Tests verify hashes made by `hash-wasm`.
3. `Argon2idPasswordHasher` builds and parses the encoded string (`$argon2id$v=19$m=…`) and compares digests without stopping at the first difference.

## Consequences
- One hash took about 0.26 s in workerd on a development machine. That needs the Workers Paid plan's CPU allowance; the Free plan's 10 ms is far too little.
- A unit test blocks runtime WebAssembly compilation and checks that hashing still works.
- **General rule:** a library that compiles WebAssembly at runtime passes every Node test and fails on Workers. Check new ones in workerd (`wrangler dev`). The image codecs have the same constraint (ADR 0011).
