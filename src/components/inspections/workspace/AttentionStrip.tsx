import { cn } from "@/lib/utils";
import type { ListScope } from "@/lib/inspectionStages";

interface Props {
  overdue: number;
  issues: number;
  parts: number;
  selected: ListScope;
  onSelect: (scope: ListScope) => void;
  /** e.g. "Work waiting: 7h 40m · 16h capacity today" */
  workload?: string | null;
  compact?: boolean;
}

export function AttentionStrip({ overdue, issues, parts, selected, onSelect, workload, compact }: Props) {
  const chips: { scope: ListScope; count: number; label: string; red: boolean }[] = [
    { scope: "overdue", count: overdue, label: "overdue", red: true },
    { scope: "issues", count: issues, label: issues === 1 ? "issue reported" : "issues reported", red: true },
    { scope: "awaiting-parts", count: parts, label: "waiting on parts", red: false },
  ].filter((c) => c.count > 0) as any;
  if (chips.length === 0 && !workload) return null;

  if (compact) {
    if (chips.length === 0) return null;
    const first = chips[0];
    return (
      <div className="flex items-center gap-2 rounded-xl border border-destructive/25 bg-destructive/5 px-3 py-2 text-sm">
        <span className="h-2 w-2 shrink-0 rounded-full bg-destructive" aria-hidden />
        <p className="min-w-0 flex-1">
          {chips.map((c, i) => (
            <span key={c.scope}>{i > 0 && " · "}<strong>{c.count} {c.label}</strong></span>
          ))}
        </p>
        <button type="button" className="min-h-11 shrink-0 px-2 font-semibold text-primary" onClick={() => onSelect(first.scope)}>
          Review
        </button>
      </div>
    );
  }

  return (
    <div className={cn("flex flex-wrap items-center gap-2 rounded-xl border px-4 py-2", chips.length ? "border-destructive/25 bg-destructive/5" : "bg-card")}>
      {chips.length > 0 && <span className="mr-1 text-sm font-semibold">Needs attention</span>}
      {chips.map((c) => (
        <button
          key={c.scope}
          type="button"
          aria-pressed={selected === c.scope}
          onClick={() => onSelect(c.scope)}
          className={cn(
            "inline-flex min-h-11 items-center gap-2 rounded-full border bg-card px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            selected === c.scope ? "border-primary ring-1 ring-primary" : "border-destructive/30 hover:bg-muted",
          )}
        >
          <span className={cn("h-2 w-2 rounded-full", c.red ? "bg-destructive" : "bg-status-waiting")} aria-hidden />
          {c.count} {c.label}
        </button>
      ))}
      {workload && <p className="ml-auto text-sm text-muted-foreground">{workload}</p>}
    </div>
  );
}
