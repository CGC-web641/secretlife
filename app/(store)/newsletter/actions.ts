"use server";
import { turnstileSiteKey } from "@/server/container";
import { performCustomerAction } from "@/server/http/next-customer";
import { EmptyInput } from "@/server/modules/customers";
import type { ActionResult, ActionState } from "@/shared/action-result";
import type { HumanCheckConfig } from "@/shared/human-check";
import { NewsletterTokenInput, SubscribeInput } from "@/shared/schemas/marketing";

// Newsletter (ADR 0030). Public by design: signing up only queues a confirmation email, and the
// links in emails carry a signed token. The service rate limits sign-ups per IP, address and day.

export async function subscribeAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return performCustomerAction({
    // @public: newsletter sign-up (double opt-in; same answer for every address)
    name: "newsletter.subscribe", edge: "auth", human: true, notifies: true, schema: SubscribeInput, auth: "public",
    handler: ({ container, rc }, input) => container.marketing.newsletter.subscribe(rc, input),
  }, formData);
}

/**
 * The footer's Turnstile settings, or null when it's off. Asked for when someone starts using the
 * form: the pages around it are prerendered, so they can't carry the running server's key.
 */
export async function subscribeCheckAction(): Promise<ActionResult<HumanCheckConfig | null>> {
  return performCustomerAction({
    // @public: returns only the site key, which is public by design
    name: "newsletter.check", edge: "api", schema: EmptyInput, auth: "public",
    handler: async () => {
      const siteKey = turnstileSiteKey();
      return siteKey ? { siteKey, nonce: undefined } : null;
    },
  }, {});
}

/** Confirms a subscription. `done` is false when the link isn't valid (any more). */
export async function confirmSubscriptionAction(token: string): Promise<ActionResult<{ readonly done: boolean }>> {
  return performCustomerAction({
    // @public: the signed token from the email
    name: "newsletter.confirm", edge: "write", schema: NewsletterTokenInput, auth: "public",
    handler: async ({ container, rc }, input) => ({ done: await container.marketing.newsletter.confirm(rc, input.token) }),
  }, { token });
}

/** Stops all marketing email. `done` is false when the link isn't valid (any more). */
export async function unsubscribeAction(token: string): Promise<ActionResult<{ readonly done: boolean }>> {
  return performCustomerAction({
    // @public: the signed token from the email
    name: "newsletter.unsubscribe", edge: "write", schema: NewsletterTokenInput, auth: "public",
    handler: async ({ container, rc }, input) => ({ done: await container.marketing.newsletter.unsubscribe(rc, input.token) }),
  }, { token });
}
