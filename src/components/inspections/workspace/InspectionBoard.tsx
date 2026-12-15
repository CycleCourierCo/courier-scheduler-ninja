import { useState } from "react";
import { DndContext, KeyboardSensor, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { BOARD_STATUSES, STATUS_LABELS, boardMove, bikeName, type StatusKey } from "@/lib/inspectionStages";
import { MechanicAvatar } from "./MechanicPicker";
import type { RowInfo } from "./types";

interface Props {
  buckets: Record<StatusKey, any[]>;
  info: (bike: any) => RowInfo;
  columnTime: (bikes: any[]) => string | null;
  onOpen: (bike: any) => void;
  onStart: (bike: any) => void;
}

function BoardCard({ bike, status, info, onOpen }: { bike: any; status: StatusKey; info: RowInfo; onOpen: () => void }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: `${status}:${bike.id}`, data: { bike, from: status } });
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      role="button"
      tabIndex={0}
      aria-label={`${bikeName(bike)}, ${STATUS_LABELS[status]}. Press Enter to open, or Space to pick up and move.`}
      onClick={onOpen}
      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); onOpen(); } else listeners?.onKeyDown?.(e as any); }}
      style={transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined}
      className={cn(
        "cursor-grab touch-none rounded-lg border bg-card p-3 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        info.overdue && "border-t-4 border-t-destructive",
        isDragging && "relative z-10 cursor-grabbing opacity-90 shadow-lg",
      )}
    >
      <p className="break-words font-semibold">{bikeName(bike)}</p>
      <p className="break-words text-xs text-muted-foreground">{[info.category, info.bay && `Bay ${info.bay}`, info.tracking].filter(Boolean).join(" · ")}</p>
      <div className="mt-2 flex items-center gap-2">
        {info.overdue ? (
          <span className="rounded-md bg-destructive/10 px-1.5 py-0.5 text-xs font-semibold text-destructive">Overdue</span>
        ) : info.age ? (
          <span className={cn(
            "rounded-md px-1.5 py-0.5 text-xs font-semibold",
            info.age.tone === "red" ? "bg-destructive/10 text-destructive" : info.age.tone === "amber" ? "bg-status-waiting/15 text-status-waiting" : "text-muted-foreground",
          )}>{info.age.label}</span>
        ) : null}
        {info.time && <span className="text-xs text-muted-foreground tabular-nums">{info.time}</span>}
        <span className="ml-auto">
          {info.mechanicName ? <MechanicAvatar name={info.mechanicName} className="h-7 w-7 text-xs" /> : null}
        </span>
      </div>
    </div>
  );
}

function Column({ status, bikes, info, time, onOpen }: { status: StatusKey; bikes: any[]; info: (b: any) => RowInfo; time: string | null; onOpen: (b: any) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  const [all, setAll] = useState(false);
  const shown = all ? bikes : bikes.slice(0, 3);
  return (
    <section ref={setNodeRef} aria-label={STATUS_LABELS[status]} className={cn("flex w-64 shrink-0 flex-col gap-2 rounded-xl bg-muted/60 p-2", isOver && "ring-2 ring-primary")}>
      <h3 className="px-1 pt-1 text-sm font-semibold">
        {STATUS_LABELS[status]} <span className="font-normal text-muted-foreground tabular-nums">{bikes.length}{time ? ` · ${time}` : ""}</span>
      </h3>
      {shown.map((b) => <BoardCard key={b.id} bike={b} status={status} info={info(b)} onOpen={() => onOpen(b)} />)}
      {bikes.length === 0 && <p className="rounded-lg border border-dashed px-3 py-4 text-center text-xs text-muted-foreground">No bikes here</p>}
      {bikes.length > 3 && (
        <button type="button" className="min-h-11 rounded-md px-2 text-left text-sm font-semibold text-primary hover:bg-muted" onClick={() => setAll((v) => !v)}>
          {all ? "Show fewer" : `+ ${bikes.length - 3} more`}
        </button>
      )}
    </section>
  );
}

export function InspectionBoard({ buckets, info, columnTime, onOpen, onStart }: Props) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }), useSensor(KeyboardSensor));
  const onDragEnd = (e: DragEndEvent) => {
    const to = e.over?.id as StatusKey | undefined;
    const { bike, from } = (e.active.data.current ?? {}) as { bike: any; from: StatusKey };
    if (!to || !bike || to === from) return;
    const move = boardMove(from, to);
    const reason = "reason" in move ? move.reason : "";
    if (move.ok) onStart(bike);
    else if (reason) toast.info(reason, { action: { label: "Open bike", onClick: () => onOpen(bike) } });
  };
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted-foreground">
        Drag a bike from Intake into Pricing to start its inspection. Later steps move on their own when the quote, parts and repairs are done.
      </p>
      <DndContext sensors={sensors} onDragEnd={onDragEnd}>
        <div className="flex gap-3 overflow-x-auto pb-2">
          {BOARD_STATUSES.map((s) => (
            <Column key={s} status={s} bikes={buckets[s]} info={info} time={columnTime(buckets[s])} onOpen={onOpen} />
          ))}
        </div>
      </DndContext>
    </div>
  );
}
