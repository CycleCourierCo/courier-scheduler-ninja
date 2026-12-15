import { useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { initialOf } from "@/lib/inspectionStages";
import type { WorkshopMechanic } from "@/services/inspectionAssignService";

interface Props {
  mechanics: WorkshopMechanic[];
  currentId?: string | null;
  currentName?: string | null;
  busy?: boolean;
  /** avatar = initial only (cards); full = initial + name (table); button = caller's own trigger */
  variant?: "avatar" | "full";
  trigger?: React.ReactNode;
  bikeLabel: string;
  /** Shown instead of the list when mechanics could not be loaded. */
  unavailable?: string | null;
  onPick: (mechanicId: string | null) => void;
}

export function MechanicAvatar({ name, className }: { name: string | null | undefined; className?: string }) {
  return (
    <span aria-hidden className={cn("inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-secondary text-sm font-semibold text-secondary-foreground", className)}>
      {initialOf(name)}
    </span>
  );
}

export function MechanicPicker({ mechanics, currentId, currentName, busy, variant = "full", trigger, bikeLabel, unavailable, onPick }: Props) {
  const [open, setOpen] = useState(false);
  const assigned = !!currentId;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild onClick={(e) => e.stopPropagation()}>
        {trigger ?? (
          <button
            type="button"
            disabled={busy}
            aria-label={assigned ? `${currentName || "Mechanic"} has ${bikeLabel}. Change mechanic` : `Assign a mechanic to ${bikeLabel}`}
            className={cn(
              "inline-flex min-h-11 items-center gap-2 rounded-full text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              assigned ? "pr-2 hover:bg-muted" : "border border-dashed border-border px-3 text-muted-foreground hover:border-primary hover:text-foreground",
              variant === "avatar" && !assigned && "h-11 w-11 justify-center px-0",
            )}
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : assigned ? (
              <>
                <MechanicAvatar name={currentName} />
                {variant === "full" && <span className="truncate">{currentName}</span>}
              </>
            ) : variant === "avatar" ? "+" : "Assign"}
          </button>
        )}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-56 p-1" onClick={(e) => e.stopPropagation()}>
        {mechanics.length === 0 && <p className="px-3 py-2 text-sm text-muted-foreground">{unavailable || "No mechanics to choose from."}</p>}
        {mechanics.map((m) => (
          <button
            key={m.id}
            type="button"
            className="flex min-h-11 w-full items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-muted"
            onClick={() => { setOpen(false); if (m.id !== currentId) onPick(m.id); }}
          >
            <MechanicAvatar name={m.name} className="h-7 w-7 text-xs" />
            <span className="flex-1 truncate">{m.name}</span>
            {m.id === currentId && <Check className="h-4 w-4" />}
          </button>
        ))}
        {assigned && (
          <button
            type="button"
            className="flex min-h-11 w-full items-center rounded-md px-2 text-left text-sm text-muted-foreground hover:bg-muted"
            onClick={() => { setOpen(false); onPick(null); }}
          >
            Remove mechanic
          </button>
        )}
      </PopoverContent>
    </Popover>
  );
}
