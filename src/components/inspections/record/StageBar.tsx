import { STAGES, type StatusKey } from "@/lib/inspectionStages";
import { stageStep } from "@/lib/inspectionChecklist";
import { cn } from "@/lib/utils";

/** The five workshop stages with the bike's own stage filled in. */
export function StageBar({ status, className }: { status: StatusKey; className?: string }) {
  const at = stageStep(status);
  return (
    <ol className={cn("grid grid-cols-5 gap-1.5", className)} aria-label="Workshop stage">
      {STAGES.map((stage, i) => (
        <li key={stage.key} aria-current={i === at ? "step" : undefined} className="min-w-0">
          <span className={cn("block h-1.5 rounded-full", i <= at ? "bg-primary" : "bg-muted")} />
          <span className={cn("mt-1 block truncate text-xs", i === at ? "font-semibold text-foreground" : "text-muted-foreground")}>{stage.label}</span>
        </li>
      ))}
    </ol>
  );
}
