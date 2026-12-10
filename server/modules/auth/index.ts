import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { Random } from "@/server/adapters/random";
import type { RateLimiter } from "@/server/adapters/rate-limit/types";
import type { Db } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import type { Outbox } from "@/server/lib/outbox/outbox";
import type { SecretBox } from "@/server/lib/secret-box";
import type { PasswordHasher } from "@/server/modules/identity-shared";
import { AdminGuard } from "./admin-guard";
import { AdminLoginService } from "./admin-login.service";
import { AdminMfaService } from "./admin-mfa.service";
import { AdminSessionService } from "./admin-session.service";
import { DrizzleAdminTokenRepository, DrizzleRecoveryCodeRepository } from "./infra/drizzle-admin-credential.repositories";
import { DrizzleAdminSessionRepository } from "./infra/drizzle-admin-session.repository";
import { DrizzleAdminUserRepository } from "./infra/drizzle-admin-user.repository";
import { AdminSessionManager } from "./session-manager";
import { StaffDirectoryService } from "./staff-directory.service";
import { StaffOnboardingService } from "./staff-onboarding.service";

// Public surface of the staff auth module (prompt 03). Other code imports only from here.
export { AdminGuard, type AdminActor } from "./admin-guard";
export { AdminLoginService, LOGIN_FAILED_MESSAGE, LOGIN_LIMITS } from "./admin-login.service";
export { AdminMfaService, MFA_ATTEMPTS } from "./admin-mfa.service";
export { AdminSessionService } from "./admin-session.service";
export { StaffDirectoryService } from "./staff-directory.service";
export { StaffOnboardingService, INVITE_TTL_MS, RESET_TTL_MS } from "./staff-onboarding.service";
export { PARTIAL_SESSION_ABSOLUTE_MS, SESSION_ABSOLUTE_MS } from "./domain/session-policy";
export { generateTotpCode } from "./domain/totp";
export type { SessionToken } from "./session-manager";
export * from "./schemas";

export interface AuthServices {
  readonly guard: AdminGuard;
  readonly login: AdminLoginService;
  readonly mfa: AdminMfaService;
  readonly sessions: AdminSessionService;
  readonly onboarding: StaffOnboardingService;
  readonly directory: StaffDirectoryService;
}

export interface AuthModuleDeps {
  readonly db: Db;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly random: Random;
  readonly rateLimiter: RateLimiter;
  readonly audit: AuditLog;
  readonly outbox: Outbox;
  readonly secretBox: SecretBox;
  readonly hasher: PasswordHasher;
}

/**
 * `base` plus `extra` without reading `base`'s getters. The container's ports are lazy (the
 * database pool and the encryption key are only touched when used); an object spread would
 * build them all.
 */
function extend<B extends object, E extends object>(base: B, extra: E): B & E {
  return Object.defineProperties({}, { ...Object.getOwnPropertyDescriptors(base), ...Object.getOwnPropertyDescriptors(extra) }) as B & E;
}

/** Wiring for the composition root. Builds no connection until a service is used. */
export function createAuthModule(deps: AuthModuleDeps): AuthServices {
  const users = new DrizzleAdminUserRepository();
  const repository = new DrizzleAdminSessionRepository();
  const sessions = new AdminSessionManager(repository, users, deps.clock, deps.random);
  const guard = new AdminGuard(deps);
  const recoveryCodes = new DrizzleRecoveryCodeRepository(deps.random);
  const tokens = new DrizzleAdminTokenRepository();
  return {
    guard,
    login: new AdminLoginService(extend(deps, { users, sessions })),
    mfa: new AdminMfaService(extend(deps, { users, recoveryCodes, sessions })),
    sessions: new AdminSessionService(extend(deps, { guard, repository, sessions })),
    onboarding: new StaffOnboardingService(extend(deps, { guard, users, tokens, sessions })),
    directory: new StaffDirectoryService(extend(deps, { guard, users, sessions })),
  };
}
