import "server-only";
import type { Clock } from "@/server/adapters/clock";
import type { EmailAdapter } from "@/server/adapters/email/types";
import type { Random } from "@/server/adapters/random";
import type { RateLimiter } from "@/server/adapters/rate-limit/types";
import type { SecurityCounters } from "@/server/adapters/security-counters/buffer";
import type { Db } from "@/server/db/client";
import type { TransactionManager } from "@/server/db/transaction";
import type { AuditLog } from "@/server/lib/audit/audit-log";
import type { Hmac } from "@/server/lib/hmac";
import { extendDeps as extend } from "@/server/lib/lazy-deps";
import type { Outbox } from "@/server/lib/outbox/outbox";
import type { SecretBox } from "@/server/lib/secret-box";
import type { PasswordHasher } from "@/server/modules/identity-shared";
import { CustomerAccountService } from "./customer-account.service";
import { CustomerAddressService } from "./customer-address.service";
import { CustomerAuthService } from "./customer-auth.service";
import { AdminCustomerService, type StaffRoleGuard } from "./admin-customer.service";
import { CustomerGuard } from "./customer-guard";
import { DrizzleCustomerDirectory } from "./infra/drizzle-customer-directory.repository";
import { CustomerContactReader } from "./customer-contact";
import { CustomerPrivacyService } from "./customer-privacy.service";
import { CustomerRegistrationService } from "./customer-registration.service";
import { CustomerSessionService } from "./customer-session.service";
import { CustomerSessionManager } from "./customer-session-manager";
import { DrizzleAddressRepository, DrizzleConsentRepository, DrizzleOtpRepository } from "./infra/drizzle-customer-data.repositories";
import { DrizzleCustomerSessionRepository } from "./infra/drizzle-customer-session.repository";
import { DrizzleCustomerRepository } from "./infra/drizzle-customer.repository";
import { OtpService } from "./otp.service";
import { PendingVerification } from "./pending-verification";
import { MarketingCustomerReader } from "./marketing-customers";
import type { CustomerNewsletter, CustomerOrders, CustomerReviews } from "./ports";

// Customer accounts (prompt 03B). Separate from staff auth: own tables, cookie, guard and pages.
// Outbox messages for the notifications module:
//   account.password_changed {customerId}
//   account.email_changed     {customerId, previousEmailEnc} (SecretBox, emailChangedContext(id))
//   customer.deleted          {customerId} (uploads module schedules the photo clean-up)
export { CustomerGuard, type CustomerActor } from "./customer-guard";
export { CustomerAuthService, CUSTOMER_LOGIN_FAILED_MESSAGE, CUSTOMER_LOGIN_LIMITS, type CustomerLoginResult } from "./customer-auth.service";
export { CustomerRegistrationService, REGISTER_LIMITS, VERIFY_EXPIRED_MESSAGE, type PendingDescription } from "./customer-registration.service";
export type { PendingPurpose } from "./pending-verification";
export { CustomerSessionService } from "./customer-session.service";
export { CustomerAccountService, emailChangedContext } from "./customer-account.service";
export { CustomerAddressService, MAX_ADDRESSES } from "./customer-address.service";
export { CustomerPrivacyService, DELETE_BLOCKED_MESSAGE } from "./customer-privacy.service";
export { AdminCustomerService, type StaffRoleGuard } from "./admin-customer.service";
export { OTP_LIMITS, OTP_EXPIRED_MESSAGE } from "./otp.service";
export { CUSTOMER_SESSION_ABSOLUTE_MS, CUSTOMER_SESSION_IDLE_MS } from "./domain/session-policy";
export { OTP_TTL_MS, OTP_RESEND_COOLDOWN_MS, type OtpPurpose } from "./domain/otp";
export type { CustomerOrders, CustomerOrderSummary, CustomerReviews } from "./ports";
export * from "./schemas";

export interface CustomersServices {
  readonly guard: CustomerGuard;
  readonly registration: CustomerRegistrationService;
  readonly auth: CustomerAuthService;
  readonly sessions: CustomerSessionService;
  readonly account: CustomerAccountService;
  readonly addresses: CustomerAddressService;
  readonly privacy: CustomerPrivacyService;
  /** Admin → Customers (owner only). */
  readonly admin: AdminCustomerService;
  /** Implements the notifications module's `NotificationCustomers` port. */
  readonly forNotifications: CustomerContactReader;
  /** Implements the marketing module's `MarketingCustomers` port. */
  readonly forMarketing: MarketingCustomerReader;
}

export interface CustomersModuleDeps {
  readonly db: Db;
  readonly tx: TransactionManager;
  readonly clock: Clock;
  readonly random: Random;
  readonly rateLimiter: RateLimiter;
  readonly securityCounters: SecurityCounters;
  readonly audit: AuditLog;
  readonly outbox: Outbox;
  readonly email: EmailAdapter;
  readonly hasher: PasswordHasher;
  readonly secretBox: SecretBox;
  /** HMAC with AUTH_SECRET, for OTP codes. */
  readonly hmac: Hmac;
  /** The site's origin (links in account emails). */
  readonly appUrl: string;
  /** From the orders module: deletion checks, anonymising and export. */
  readonly orders: CustomerOrders;
  /** From the marketing module: the newsletter list, for opt-out, export and erasure. */
  readonly newsletter: CustomerNewsletter;
  /** From the reviews module: hidden on a ban, erased with the account, listed in the export. */
  readonly reviews: CustomerReviews;
  /** The staff guard (auth module), for Admin → Customers. */
  readonly staff: StaffRoleGuard;
}

/** Wiring for the composition root. Builds no connection and reads no key until a service is used. */
export function createCustomersModule(deps: CustomersModuleDeps): CustomersServices {
  const customers = new DrizzleCustomerRepository();
  const repository = new DrizzleCustomerSessionRepository();
  const addresses = new DrizzleAddressRepository();
  const consents = new DrizzleConsentRepository();
  const guard = new CustomerGuard();
  const sessions = new CustomerSessionManager(repository, customers, deps.clock, deps.random);
  const otp = new OtpService(extend(deps, { otps: new DrizzleOtpRepository() }));
  const pending = new PendingVerification(deps);
  const auth = extend(deps, { customers, sessions, otp, pending });
  return {
    guard,
    registration: new CustomerRegistrationService(extend(auth, { addresses, consents })),
    auth: new CustomerAuthService(auth),
    sessions: new CustomerSessionService(extend(deps, { guard, repository, sessions })),
    account: new CustomerAccountService(extend(auth, { guard })),
    addresses: new CustomerAddressService(extend(deps, { guard, addresses })),
    privacy: new CustomerPrivacyService(extend(auth, { guard, addresses, consents })),
    admin: new AdminCustomerService(extend(auth, { addresses, consents, directory: new DrizzleCustomerDirectory() })),
    forNotifications: new CustomerContactReader(customers),
    forMarketing: new MarketingCustomerReader(extend(deps, { customers, consents })),
  };
}
