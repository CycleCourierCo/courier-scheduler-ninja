import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { STAGES, STATUS_LABELS, needsAction, type ListScope, type StatusKey } from "@/lib/inspectionStages";

interface Props {
  counts: Record<StatusKey, number>;
  /** Estimated time waiting in each stage, already formatted; null hides it. */
  stageTime: (statuses: StatusKey[]) => string | null;
  selected: ListScope;
  onSelect: (status: StatusKey) => void;
}

export function StageCards({ counts, stageTime, selected, onSelect }: Props) {
  return (
    <ol className="grid gap-3 md:grid-cols-3 xl:grid-cols-5" aria-label="Workshop stages">
      {STAGES.map((stage, index) => {
        const time = stage.key === "billing" ? null : stageTime(stage.statuses);
        return (
          <li key={stage.key} className="rounded-xl border bg-card p-3">
            <div className="flex items-baseline justify-between gap-2 px-2 pb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <span>{index + 1} · {stage.label}</span>
              <span className="tabular-nums">{stage.key === "billing" ? "Archive" : time}</span>
            </div>
            <div className="space-y-1">
              {stage.statuses.map((status) => {
                const count = counts[status];
                const active = selected === status;
                const archive = status === "invoiced";
                return (
                  <button
                    key={status}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onSelect(status)}
                    className={cn(
                      "flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-3 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      active ? "bg-primary font-medium text-primary-foreground" : "hover:bg-muted",
                      archive && !active && "text-muted-foreground",
                    )}
                  >
                    <span className="min-w-0 truncate">{STATUS_LABELS[status]}</span>
                    {archive ? (
                      <span className="inline-flex items-center gap-1 tabular-nums">{count}<ArrowRight className="h-3.5 w-3.5" aria-hidden /></span>
                    ) : (
                      <span
                        className={cn(
                          "inline-flex min-w-7 justify-center rounded-md px-1.5 py-0.5 text-xs font-semibold tabular-nums",
                          active ? "bg-card text-foreground"
                            : count > 0 && needsAction(status) ? "bg-status-waiting text-status-waiting-foreground"
                            : "bg-muted text-muted-foreground",
                        )}
                      >
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
