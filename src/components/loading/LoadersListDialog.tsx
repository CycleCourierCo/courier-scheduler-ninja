import { useCallback, useEffect, useMemo, useState } from "react";
import { format, startOfDay, endOfDay } from "date-fns";
import { CalendarIcon, Loader2, Truck, Undo2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { getCollectionPhotos } from "@/utils/collectionPhotos";
import { normaliseDriverName } from "@/utils/driverAssignmentUtils";
import { groupLoadersList, loadersListEntries, matchLoadingDriver, UNASSIGNED_DRIVER, type LoadersListEntry } from "@/lib/loadersList";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";

/** One line per bike: a booking with two bikes in two bays is two lines, taken out one at a time. */
interface Row extends LoadersListEntry {
  ref: string; driver: string | null; customer: string; sender: string; photo?: string;
}

interface DriverMark { driver_id: string; driver_name: string | null; shipday_driver_name?: string | null; is_active?: boolean | null; on_time: boolean | null; marked_by_name: string | null; marked_at: string | null }

/** Loaders mark whether a driver turned up on time for loading; that sets Loading pay on the day's timeslip. */
function OnTimeControl({ mark, busy, onSet }: { mark: DriverMark; busy: boolean; onSet: (onTime: boolean) => void }) {
  const who = mark.marked_by_name ? ` by ${mark.marked_by_name}` : "";
  const when = mark.marked_at ? ` at ${format(new Date(mark.marked_at), "HH:mm")}` : "";
  const status = mark.on_time === null ? "Not marked — no Loading pay yet"
    : mark.on_time ? `On time — marked${who}${when}` : `Late, no Loading pay — marked${who}${when}`;
  return (
    <div className="space-y-1.5 border-t px-3 py-2" role="group" aria-label={`Was ${mark.driver_name ?? "this driver"} on time for loading?`}>
      <p className="text-sm font-medium">On time for loading?</p>
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" className="min-h-12" disabled={busy} aria-pressed={mark.on_time === true}
          variant={mark.on_time === true ? "default" : "outline"} onClick={() => onSet(true)}>On time</Button>
        <Button type="button" className="min-h-12" disabled={busy} aria-pressed={mark.on_time === false}
          variant={mark.on_time === false ? "destructive" : "outline"} onClick={() => onSet(false)}>Late</Button>
      </div>
      <p className="text-xs text-muted-foreground" aria-live="polite">{status}</p>
    </div>
  );
}

export function LoadersListDialog({ isAdmin, onChanged }: { isAdmin: boolean; onChanged?: () => void }) {
  const [date, setDate] = useState<Date>(new Date());
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [calOpen, setCalOpen] = useState(false);
  const [marks, setMarks] = useState<DriverMark[]>([]);
  const [added, setAdded] = useState<string[]>([]);
  const [marking, setMarking] = useState<string | null>(null);
  const day = format(date, "yyyy-MM-dd");

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    const from = startOfDay(date).toISOString(), to = endOfDay(date).toISOString();
    const { data, error } = await (supabase as any).from("orders")
      .select("id, tracking_number, delivery_driver_name, bike_brand, bike_model, bike_quantity, bikes, sender, receiver, tracking_events, shipday_pickup_id, storage_locations, loaded_from_locations, loaded_onto_van, loaded_onto_van_at, loaded_onto_van_by_name")
      .gte("scheduled_delivery_date", from).lte("scheduled_delivery_date", to)
      .not("status", "in", "(cancelled)")
      .or(`storage_locations.not.is.null,and(loaded_onto_van.eq.true,loaded_from_locations.not.is.null)`);
    const att = await (supabase as any).rpc("loading_attendance_for_date", { p_date: format(date, "yyyy-MM-dd") });
    if (!att.error) setMarks(att.data ?? []);
    setLoading(false);
    if (error) { if (!silent) toast.error("Couldn't load the loaders list"); return; }
    setRows((data ?? []).flatMap((d: any) => {
      const shared = {
        ref: d.tracking_number ?? "", driver: normaliseDriverName(d.delivery_driver_name) || null,
        customer: d.receiver?.name ?? "", sender: d.sender?.name ?? "",
        photo: getCollectionPhotos(d.tracking_events, d.shipday_pickup_id ?? null)[0],
      };
      return loadersListEntries(d).map((bike) => ({ ...bike, ...shared }));
    }));
  }, [date]);

  useEffect(() => { load(); }, [load]);

  // Keep the list live for everyone: realtime order changes plus a quiet 10s poll as a fallback.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => { clearTimeout(t); t = setTimeout(() => load(true), 400); };
    const channel = supabase.channel(`loaders-list-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes" as any, { event: "UPDATE", schema: "public", table: "orders" }, refresh)
      .subscribe();
    const iv = setInterval(() => { if (document.visibilityState === "visible") load(true); }, 10000);
    return () => { clearTimeout(t); clearInterval(iv); supabase.removeChannel(channel); };
  }, [load]);
  const groups = useMemo(() => groupLoadersList(rows), [rows]);
  useEffect(() => { setAdded([]); }, [day]);

  // Drivers with no depot bikes today don't get a section, so they are marked in their own block.
  const listed = useMemo(() => new Set(groups.map((g) => matchLoadingDriver(g.driver, marks)?.driver_id).filter(Boolean)), [groups, marks]);
  const others = marks.filter((m) => !listed.has(m.driver_id) && (m.on_time !== null || added.includes(m.driver_id)));
  const addable = marks.filter((m) => !listed.has(m.driver_id) && m.on_time === null && !added.includes(m.driver_id));

  const setOnTime = async (m: DriverMark, onTime: boolean) => {
    setMarking(m.driver_id);
    const { data, error } = await (supabase as any).rpc("set_driver_loading_attendance", { p_driver_id: m.driver_id, p_date: day, p_on_time: onTime });
    setMarking(null);
    if (error || data?.error) return toast.error(data?.error || "Couldn't save — nothing was changed");
    setMarks((prev) => prev.map((x) => x.driver_id === m.driver_id ? { ...x, on_time: onTime, marked_by_name: null, marked_at: new Date().toISOString() } : x));
    toast.success(`${m.driver_name ?? "Driver"} marked ${onTime ? "on time" : "late"}`);
    load(true);
  };

  // Each button moves one bike only; the booking counts as loaded once its last bike is out.
  const takeOut = async (b: Row) => {
    setBusy(b.id);
    const { data, error } = await (supabase as any).rpc("take_out_bike", { p_order_id: b.orderId, p_bay: b.bayCode ?? "", p_position: b.position });
    setBusy(null);
    if (error) return toast.error("Couldn't mark as taken out — nothing was saved");
    if (!data?.ok) { toast.error("This bike has already been taken out or moved"); load(true); return; }
    setRows((prev) => prev.map((r) => r.id === b.id ? { ...r, takenOut: true, takenOutAt: new Date().toISOString() } : r));
    toast.success(`Bike from ${b.bay || "the depot"} taken out`);
    load(true); onChanged?.();
  };
  const undo = async (b: Row) => {
    setBusy(b.id);
    const { data, error } = await (supabase as any).rpc("undo_taken_out_bike", { p_order_id: b.orderId, p_bay: b.bayCode ?? "", p_position: b.position });
    setBusy(null);
    if (error || !data?.ok) return toast.error(data?.error || "Couldn't undo");
    toast.success(`Put back in ${b.bay || "its bay"}`);
    load(true); onChanged?.();
  };

  return (
    <div className="space-y-4">
      <Popover open={calOpen} onOpenChange={setCalOpen}>
        <PopoverTrigger asChild>
          <Button variant="outline" className="w-full justify-start">
            <CalendarIcon className="mr-2 h-4 w-4" />{format(date, "EEEE d MMMM yyyy")}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="start">
          <Calendar mode="single" selected={date} onSelect={(d) => { if (d) { setDate(d); setCalOpen(false); } }} className="pointer-events-auto" />
        </PopoverContent>
      </Popover>

      {loading ? (
        <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
      ) : (
      <>
      {groups.length === 0 && (
        <p className="py-6 text-center text-sm text-muted-foreground">No bikes in the depot booked out for this day.</p>
      )}
      <Accordion type="multiple" className="space-y-2">
      {groups.map((g) => {
        const mark = g.driver === UNASSIGNED_DRIVER ? undefined : matchLoadingDriver(g.driver, marks);
        return (
        <AccordionItem key={g.driver} value={g.driver} className="rounded-md border">
          <AccordionTrigger className="bg-muted/50 px-3 py-3 hover:no-underline">
            <span className="flex flex-1 flex-wrap items-center justify-between gap-2 pr-2">
              <span className="flex items-center gap-2 text-lg font-semibold"><Truck className="h-5 w-5" />{g.driver}</span>
              <Badge variant={g.takenOut === g.bikes.length ? "default" : "outline"}>{g.takenOut} of {g.bikes.length} taken out</Badge>
            </span>
          </AccordionTrigger>
          {mark && <OnTimeControl mark={mark} busy={marking === mark.driver_id} onSet={(v) => setOnTime(mark, v)} />}
          <AccordionContent className="pb-0">
          <ul className="divide-y">
            {g.bikes.map((b) => (
              <li key={b.id} className={cn("flex gap-3 p-3", b.takenOut && "opacity-60")}>
                {b.photo ? (
                  <a href={b.photo} target="_blank" rel="noopener noreferrer" className="shrink-0">
                    <img src={b.photo} alt="Bike" className="h-20 w-20 rounded-md object-cover" loading="lazy" />
                  </a>
                ) : <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-md bg-muted text-center text-[10px] text-muted-foreground">No photo</div>}
                <div className="min-w-0 flex-1 space-y-0.5 text-sm">
                  <p className="font-medium">
                    {[b.brand, b.model].filter(Boolean).join(" ") || "Bike"}
                    {b.bikeCount > 1 && <span className="ml-2 text-xs font-normal text-muted-foreground">Bike {b.bikeNumber} of {b.bikeCount}</span>}
                  </p>
                  <p className="text-muted-foreground">Customer: {b.customer || "—"}{b.sender ? ` (from ${b.sender})` : ""}</p>
                  <p className="font-mono text-xs">{b.ref}</p>
                  <p>Location: <span className="font-medium">{b.bay || "—"}</span></p>
                  {b.takenOut ? (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <Badge variant="secondary">
                        Taken out by {b.takenOutBy || "staff"}{b.takenOutAt ? ` at ${format(new Date(b.takenOutAt), "HH:mm")}` : ""}
                      </Badge>
                      {isAdmin && (
                        <Button size="sm" variant="ghost" disabled={busy === b.id} onClick={() => undo(b)}>
                          <Undo2 className="mr-1 h-3 w-3" />Undo
                        </Button>
                      )}
                    </div>
                  ) : (
                    <Button size="sm" className="mt-1" disabled={busy === b.id} onClick={() => takeOut(b)}>
                      {busy === b.id ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <Truck className="mr-1 h-3 w-3" />}
                      Taken out of depot
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          </AccordionContent>
        </AccordionItem>
        );
      })}
      </Accordion>

      {(others.length > 0 || addable.length > 0) && (
        <section className="space-y-2" aria-label="Drivers with no depot bikes">
          <h3 className="text-sm font-semibold">Drivers with no depot bikes today</h3>
          {others.map((m) => (
            <div key={m.driver_id} className="rounded-md border">
              <p className="flex items-center gap-2 bg-muted/50 px-3 py-3 text-lg font-semibold"><Truck className="h-5 w-5" />{m.driver_name}</p>
              <OnTimeControl mark={m} busy={marking === m.driver_id} onSet={(v) => setOnTime(m, v)} />
            </div>
          ))}
          {addable.length > 0 && (
            <Select value="" onValueChange={(id) => setAdded((prev) => [...prev, id])}>
              <SelectTrigger className="min-h-12" aria-label="Add a driver to mark">
                <span className="flex items-center gap-2"><UserPlus className="h-4 w-4" /><SelectValue placeholder="Add a driver to mark" /></span>
              </SelectTrigger>
              <SelectContent>
                {addable.map((m) => <SelectItem key={m.driver_id} value={m.driver_id}>{m.driver_name}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
        </section>
      )}
      </>
      )}
    </div>
  );
}
