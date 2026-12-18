import { asc } from "drizzle-orm";
import { auditLog, outbox } from "@/server/db/schema";
import type { Db } from "@/server/db/client";
import type { AdminUserId } from "@/server/domain/ids";
import type { Actor, AdminRole, RequestContext } from "@/server/domain/request-context";
import { generateTotpCode } from "@/server/modules/auth";
import { createFactories, type Factories } from "@/tests/setup/factories";
import { createTestContainer, testRequestContext, type TestContainer } from "@/tests/setup/test-container";

export const STAFF_PASSWORD = "Frames-for-Amma-2026";
const TOTP_SECRET = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";

export interface Staff {
  readonly id: AdminUserId;
  readonly email: string;
  readonly role: AdminRole;
  readonly password: string;
  /** Base32 TOTP secret (only when 2FA is on). */
  readonly secret: string | null;
}

export interface AuthHarness {
  readonly c: TestContainer;
  readonly f: Factories;
  staff(options?: { role?: AdminRole; totp?: boolean; status?: "invited" | "active" | "disabled" }): Promise<Staff>;
  /** A request context for `actor` (anonymous by default). */
  rc(actor?: Actor, overrides?: Partial<RequestContext>): RequestContext;
  adminRc(staff: Staff): RequestContext;
  /** Password + TOTP; returns the full session cookie value. Moves the clock one TOTP step on. */
  signIn(staff: Staff, rc?: RequestContext): Promise<string>;
  totpNow(staff: Staff): string;
  auditActions(): Promise<string[]>;
  outboxMessages(): Promise<{ type: string; payload: Record<string, unknown> }[]>;
}

export function createAuthHarness(db: Db, seed = 41): AuthHarness {
  const c = createTestContainer(db, { seed });
  const f = createFactories({ db, random: c.ports.random, clock: c.ports.clock });
  const rc = (actor?: Actor, overrides: Partial<RequestContext> = {}): RequestContext => testRequestContext(actor, overrides);

  const totpNow = (staff: Staff): string => generateTotpCode(staff.secret ?? "", c.ports.clock.now());

  return {
    c,
    f,
    rc,
    totpNow,
    adminRc: (staff) => rc({ type: "admin", id: staff.id, role: staff.role }),
    async staff({ role = "designer", totp = true, status = "active" } = {}) {
      const id = c.ports.random.uuid() as AdminUserId;
      const totpSecretEnc = totp ? await c.ports.secretBox.encrypt(TOTP_SECRET, `totp:${id}`) : null;
      const row = await f.makeAdmin({
        id, role, status, passwordHash: status === "invited" ? null : await c.ports.hasher.hash(STAFF_PASSWORD),
        totpSecretEnc, totpEnabled: totp,
      });
      return { id, email: row.email, role, password: STAFF_PASSWORD, secret: totp ? TOTP_SECRET : null };
    },
    async signIn(staff, context = rc()) {
      const { sessionToken } = await c.auth.login.login(context, { email: staff.email, password: staff.password });
      const full = await c.auth.mfa.verifyTotp(context, sessionToken, totpNow(staff));
      c.ports.clock.advance(30_000);
      return full;
    },
    async auditActions() {
      const rows = await db.select({ action: auditLog.action }).from(auditLog).orderBy(asc(auditLog.occurredAt));
      return rows.map((row) => row.action);
    },
    async outboxMessages() {
      return db.select({ type: outbox.type, payload: outbox.payload }).from(outbox).orderBy(asc(outbox.createdAt));
    },
  };
}
