import "server-only";
import type { EmailMessage } from "@/server/adapters/email/types";
import type { OtpPurpose } from "./domain/otp";

// Account emails. They are sent straight away (not through the outbox) because the customer is
// waiting on the screen. They hold no personal data beyond the address they are sent to.
// Courtesy notices (email or password changed) go through the outbox instead: see index.ts.

type Message = Omit<EmailMessage, "to">;

const WHY: Record<OtpPurpose, string> = {
  verify_email: "Enter it on the Secret Life website to confirm your email address.",
  reset_password: "Enter it on the Secret Life website to choose a new password.",
  change_email: "Enter it on the Secret Life website to confirm your new email address.",
};

const IGNORE = "If you didn't ask for this, you can ignore this email. Nobody can use your account without the code.";

function html(lines: readonly string[]): string {
  // Every line is our own fixed text or a 6-digit code: nothing a customer typed is inserted.
  return lines.map((line) => `<p style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5">${line}</p>`).join("");
}

/** Subject and first line carry the code, so it shows in the notification preview. */
export function otpEmail(purpose: OtpPurpose, code: string): Message {
  const lines = [`Your Secret Life code is ${code}.`, WHY[purpose], "The code expires in 10 minutes.", IGNORE];
  return { subject: `Your Secret Life code: ${code}`, text: lines.join("\n\n"), html: html(lines) };
}

/** Sent instead of a code when someone signs up with an email that already has an account. */
export function accountExistsEmail(): Message {
  const lines = [
    "Someone tried to create a Secret Life account with this email.",
    "If it was you, log in or reset your password: you already have an account.",
    "If it wasn't you, you can ignore this email.",
  ];
  return { subject: "You already have a Secret Life account", text: lines.join("\n\n"), html: html(lines) };
}
