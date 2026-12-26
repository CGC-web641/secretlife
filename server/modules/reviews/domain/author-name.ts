import "server-only";
/**
 * The name a review shows: the first name and the initial of the last ("Nethmi Perera" →
 * "Nethmi P."), so a review never publishes a customer's full name.
 */
export function reviewerName(fullName: string): string {
  const [first = "", ...rest] = fullName.trim().split(/\s+/u);
  const last = rest.at(-1);
  const initial = last ? ` ${[...last][0]?.toLocaleUpperCase("en") ?? ""}.` : "";
  return `${[...first].slice(0, 40).join("")}${initial}`.trim() || "Customer";
}
