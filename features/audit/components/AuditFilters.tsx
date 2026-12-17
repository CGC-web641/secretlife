import { AUDIT_ACTOR_TYPES } from "@/shared/schemas/audit";

export type AuditFilterValues = Partial<Record<"actorType" | "actorId" | "action" | "entityType" | "entityId" | "from" | "to", string>>;

const FIELDS = [
  ["actorId", "Actor id", "text"],
  ["action", "Action starts with", "text"],
  ["entityType", "Entity type", "text"],
  ["entityId", "Entity id", "text"],
  ["from", "From", "date"],
  ["to", "To", "date"],
] as const;

/** A plain GET form: filters live in the URL, so a filtered view can be bookmarked and shared. */
export function AuditFilters({ values }: { values: AuditFilterValues }) {
  return (
    <form method="get" className="card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="Filter the audit log">
      <div>
        <label htmlFor="audit-actor-type" className="block text-sm font-medium">Actor</label>
        <select id="audit-actor-type" name="actorType" defaultValue={values.actorType ?? ""} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm">
          <option value="">Anyone</option>
          {AUDIT_ACTOR_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
        </select>
      </div>
      {FIELDS.map(([name, label, type]) => (
        <div key={name}>
          <label htmlFor={`audit-${name}`} className="block text-sm font-medium">{label}</label>
          <input id={`audit-${name}`} name={name} type={type} defaultValue={values[name] ?? ""} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
        </div>
      ))}
      <div className="flex items-end gap-2">
        <button type="submit" className="abtn-dark">Filter</button>
        <a href="?" className="abtn-light">Clear</a>
      </div>
    </form>
  );
}
