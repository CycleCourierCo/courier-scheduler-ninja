import { formatWorkshopDateTime } from "@/lib/workshopDates";

export interface StageHistoryEntry {
  id: string;
  from_status: string | null;
  to_status: string;
  changed_at: string;
  changed_by_name: string | null;
  is_estimate: boolean;
}

/** When a bike entered its current stage, opening to every stage move recorded for it. */
export default function StageHistory({
  entries,
  labelFor,
}: {
  entries: StageHistoryEntry[] | null | undefined;
  labelFor: (status: string) => string;
}) {
  const rows = [...(entries ?? [])].sort((a, b) => a.changed_at.localeCompare(b.changed_at));
  const current = rows[rows.length - 1];
  if (!current) return null;
  return (
    <details className="max-w-full text-xs text-muted-foreground sm:text-right">
      <summary className="cursor-pointer py-1">
        {current.is_estimate ? "In this stage since about " : "In this stage since "}
        {formatWorkshopDateTime(current.changed_at)}
      </summary>
      <ol className="mt-1 space-y-1 text-left">
        {rows.map((row) => (
          <li key={row.id} className="break-words">
            <span className="font-medium text-foreground">{labelFor(row.to_status)}</span>
            {` · ${row.is_estimate ? "about " : ""}${formatWorkshopDateTime(row.changed_at)}`}
            {row.changed_by_name ? ` · ${row.changed_by_name}` : ""}
          </li>
        ))}
      </ol>
      {rows[0].is_estimate && (
        <p className="mt-1 text-left">Earlier moves were not recorded.</p>
      )}
    </details>
  );
}
