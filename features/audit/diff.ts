// Before/after diff for audit details (prompt 13). Pure and dependency-free.

export interface DiffRow {
  /** Dotted path, e.g. `accountNumber` or `social.instagram`. */
  readonly path: string;
  readonly before: string;
  readonly after: string;
  readonly kind: "added" | "removed" | "changed";
}

const MAX_DEPTH = 4;
const isPlainObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const show = (value: unknown): string => (value === undefined ? "—" : JSON.stringify(value));

/** Leaf values by dotted path; arrays and deep values are compared whole. */
function flatten(value: unknown, prefix = "", depth = 0, out = new Map<string, unknown>()): Map<string, unknown> {
  if (!isPlainObject(value) || depth >= MAX_DEPTH) {
    out.set(prefix || "(value)", value);
    return out;
  }
  for (const [key, inner] of Object.entries(value)) flatten(inner, prefix ? `${prefix}.${key}` : key, depth + 1, out);
  return out;
}

/** Rows that differ between `before` and `after`, in path order. */
export function diffValues(before: unknown, after: unknown): DiffRow[] {
  const a = flatten(before);
  const b = flatten(after);
  const paths = [...new Set([...a.keys(), ...b.keys()])].sort();
  return paths.flatMap((path): DiffRow[] => {
    const was = a.get(path);
    const now = b.get(path);
    if (JSON.stringify(was) === JSON.stringify(now)) return [];
    const kind = !a.has(path) ? "added" : !b.has(path) ? "removed" : "changed";
    return [{ path, before: show(was), after: show(now), kind }];
  });
}

/** The diff when the entry records `before` and `after`; null otherwise (show the details as they are). */
export function auditDiff(details: Readonly<Record<string, unknown>>): DiffRow[] | null {
  if (!("before" in details) || !("after" in details)) return null;
  return diffValues(details["before"], details["after"]);
}
