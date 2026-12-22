import "server-only";
import { renderEmail, type RenderedEmail } from "./email";

// Customer account emails. The codes and "already registered" notices are sent straight away by the
// customers module (the customer is waiting on the screen); the change notices go through the
// outbox. They hold nothing but fixed text and, for codes, a 6-digit code.

export type OtpPurpose = "verify_email" | "reset_password" | "change_email";

const WHY: Record<OtpPurpose, string> = {
  verify_email: "Enter it on the Secret Life website to confirm your email address.",
  reset_password: "Enter it on the Secret Life website to choose a new password.",
  change_email: "Enter it on the Secret Life website to confirm your new email address.",
};

const IGNORE = "If you didn't ask for this, you can ignore this email. Nobody can use your account without the code.";

/** Subject and first line carry the code, so it shows in the notification preview. */
export function otpEmail(purpose: OtpPurpose, code: string): RenderedEmail {
  return renderEmail(`Your Secret Life code: ${code}`, [
    { kind: "heading", text: `Your code is ${code}` },
    { kind: "p", text: WHY[purpose] },
    { kind: "p", text: "The code expires in 10 minutes." },
    { kind: "note", text: IGNORE },
  ]);
}

/** Sent instead of a code when someone signs up with an email that already has an account. */
export function alreadyRegisteredEmail(appUrl: string): RenderedEmail {
  return renderEmail("You already have a Secret Life account", [
    { kind: "heading", text: "You already have an account" },
    { kind: "p", text: "Someone tried to create a Secret Life account with this email. If it was you, log in or reset your password." },
    { kind: "button", label: "Log in", href: `${appUrl}/login` },
    { kind: "note", text: "If it wasn't you, you can ignore this email." },
  ]);
}

/** To the old address after the account's email changed. */
export function emailChangedEmail(v: { readonly appUrl: string }): RenderedEmail {
  return renderEmail("Your Secret Life email address was changed", [
    { kind: "heading", text: "Your email address was changed" },
    { kind: "p", text: "The email address on your Secret Life account was just changed, and you were signed out on your other devices. From now on we'll write to the new address." },
    { kind: "p", text: "If you didn't do this, reply to this email straight away so we can secure your account." },
    { kind: "button", label: "Contact us", href: `${v.appUrl}/pages/contact` },
  ]);
}

export function passwordChangedEmail(v: { readonly appUrl: string; readonly firstName: string }): RenderedEmail {
  return renderEmail("Your Secret Life password was changed", [
    { kind: "heading", text: `Hi ${v.firstName}` },
    { kind: "p", text: "The password for your Secret Life account was just changed, and you were signed out on your other devices." },
    { kind: "p", text: "If you didn't do this, reset your password now and reply to this email." },
    { kind: "button", label: "Reset your password", href: `${v.appUrl}/forgot-password` },
  ]);
}

/** The newsletter's double opt-in: the only email an address gets before its owner confirms. */
export function newsletterConfirmEmail(v: { readonly confirmUrl: string }): RenderedEmail {
  return renderEmail("Please confirm your Secret Life subscription", [
    { kind: "heading", text: "One more step" },
    { kind: "p", text: "Confirm your email address to get our special offers and new arrivals." },
    { kind: "button", label: "Confirm my subscription", href: v.confirmUrl },
    { kind: "note", text: "The link works for 7 days. If you didn't ask for this, ignore this email and you won't hear from us again." },
  ]);
}
