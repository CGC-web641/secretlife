import "server-only";
import type { DbOrTx } from "@/server/db/client";
import type { AdminUserId } from "@/server/domain/ids";
import type { AdminUserRepository } from "./ports";

/** The notifications module's `NotificationStaff` port: where a staff member's sign-in links go. */
export class StaffContactReader {
  constructor(private readonly users: AdminUserRepository) {}

  async contact(db: DbOrTx, userId: string): Promise<{ readonly email: string; readonly name: string } | null> {
    const user = await this.users.findById(db, userId as AdminUserId);
    return user && user.status !== "disabled" ? { email: user.email, name: user.name } : null;
  }
}
