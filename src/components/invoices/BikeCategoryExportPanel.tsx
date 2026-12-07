import { useState } from "react";
import { CardListSkeleton, TableError } from "@/components/ui/table-states";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { Bike, Check, ChevronsUpDown, Download, RefreshCw } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { supabase } from "@/integrations/supabase/client";
import { notify } from "@/lib/notify";
import { cn } from "@/lib/utils";

type WeeklyExport = {
  id: string;
  week_start: string;
  week_end: string;
  file_path: string | null;
  order_count: number;
  bike_count: number;
  status: string;
  error: string | null;
};

type CustomerOption = { id: string; label: string };

const londonToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date());
const shiftDay = (day: string, n: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const mondayOf = (day: string) => shiftDay(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
const fmtDay = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

async function callExport(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke("bike-category-export", { body });
  if (error) {
    let message = error.message;
    if (error instanceof FunctionsHttpError) {
      try {
        const parsed = JSON.parse(await error.context.text());
        if (typeof parsed?.error === "string") message = parsed.error;
      } catch { /* keep the generic message */ }
    }
    throw new Error(message);
  }
  return data as any;
}

const saveFile = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export default function BikeCategoryExportPanel() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(() => mondayOf(londonToday()));
  const [to, setTo] = useState(() => londonToday());
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [rowBusy, setRowBusy] = useState<string | null>(null);

  const { data: weeks = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["bike-category-exports"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("bike_category_exports")
        .select("id,week_start,week_end,file_path,order_count,bike_count,status,error")
        .order("week_start", { ascending: false })
        .limit(60);
      if (error) throw error;
      return (data ?? []) as WeeklyExport[];
    },
  });

  const { data: customers = [] } = useQuery({
    queryKey: ["bike-export-customers"],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, name, company_name, email")
        .eq("role", "b2b_customer")
        .order("name")
        .range(0, 4999);
      if (error) throw error;
      return (data ?? []).map((p: any) => ({
        id: p.id,
        label: [p.company_name || p.name || "Unnamed", p.email].filter(Boolean).join(" · "),
      })) as CustomerOption[];
    },
  });

  const selectedCustomer = customers.find((c) => c.id === customerId);

  const download = async () => {
    if (!from || !to) return notify.error("Choose both dates first.");
    if (to < from) return notify.error("The end date is before the start date.");
    setBusy(true);
    try {
      const res = await callExport({ mode: "manual", from, to, customer_id: customerId });
      saveFile(new Blob([res.csv], { type: "text/csv;charset=utf-8" }), res.filename);
      notify.success(`Downloaded ${res.bikes} bikes from ${res.orders} orders.`);
      setOpen(false);
    } catch (e) {
      notify.error(e instanceof Error ? e.message : "The export could not be created.");
    } finally {
      setBusy(false);
    }
  };

  const downloadWeek = async (row: WeeklyExport) => {
    setRowBusy(row.id);
    try {
      const { url } = await callExport({ mode: "download", id: row.id });
      const file = await fetch(url);
      if (!file.ok) throw new Error("The file could not be downloaded.");
      saveFile(await file.blob(), `bike-categories-${row.week_start}.csv`);
    } catch (e) {
      notify.error(e instanceof Error ? e.message : "The file could not be downloaded.");
    } finally {
      setRowBusy(null);
    }
  };

  const rerun = async (row: WeeklyExport) => {
    setRowBusy(row.id);
    try {
      await callExport({ mode: "weekly", week_start: row.week_start, force: true });
      notify.success("Export re-run and emailed.");
    } catch (e) {
      notify.error(e instanceof Error ? e.message : "The export could not be re-run.");
    } finally {
      setRowBusy(null);
      queryClient.invalidateQueries({ queryKey: ["bike-category-exports"] });
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <CardTitle className="flex items-center gap-2">
          <Bike className="h-5 w-5" />
          Bike category export
        </CardTitle>
        <Button onClick={() => setOpen(true)}>
          <Download className="mr-2 h-4 w-4" />
          Bike category export
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">
          Every bike's brand, model and category, one row per bike, for checking bikes are categorised
          correctly. A file for the week just ended is created and emailed at midnight every Sunday night.
        </p>
        <h3 className="text-sm font-semibold">Weekly bike exports</h3>
        {isLoading ? (
          <CardListSkeleton rows={3} label="Loading weekly exports" />
        ) : isError ? (
          <TableError message="Weekly exports didn't load." onRetry={() => refetch()} />
        ) : weeks.length === 0 ? (
          <p className="text-sm text-muted-foreground">No weekly exports yet. The first one appears after Sunday night.</p>
        ) : (
          <ul className="max-h-80 divide-y overflow-y-auto rounded-md border">
            {weeks.map((w) => (
              <li key={w.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                <div>
                  <span className="font-medium">{fmtDay(w.week_start)} to {fmtDay(w.week_end)}</span>
                  <span className="ml-2 text-muted-foreground">
                    {w.order_count} orders · {w.bike_count} bikes
                  </span>
                  {w.status === "failed" && <Badge variant="destructive" className="ml-2">Failed</Badge>}
                  {w.status === "running" && <Badge variant="secondary" className="ml-2">Running</Badge>}
                  {w.status === "failed" && w.error && (
                    <p className="text-xs text-muted-foreground">{w.error}</p>
                  )}
                </div>
                <div className="flex gap-2">
                  {w.status !== "done" && (
                    <Button variant="outline" size="sm" disabled={rowBusy === w.id} onClick={() => rerun(w)}>
                      <RefreshCw className={cn("mr-2 h-4 w-4", rowBusy === w.id && "animate-spin")} />
                      Run again
                    </Button>
                  )}
                  {w.file_path && (
                    <Button variant="outline" size="sm" disabled={rowBusy === w.id} onClick={() => downloadWeek(w)}>
                      <Download className="mr-2 h-4 w-4" />
                      Download
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Bike category export</DialogTitle>
            <DialogDescription>
              Orders created between the two dates, one row per bike with brand, model and category.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="bike-export-from">From</Label>
              <Input id="bike-export-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="bike-export-to">To</Label>
              <Input id="bike-export-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </div>
          </div>
          <div className="space-y-2">
            <Label>Customer</Label>
            <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
              <PopoverTrigger asChild>
                <Button variant="outline" role="combobox" aria-expanded={pickerOpen} className="w-full justify-between font-normal">
                  <span className="truncate">{selectedCustomer?.label ?? "All customers"}</span>
                  <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-[min(92vw,28rem)] p-0">
                <Command>
                  <CommandInput placeholder="Search customers…" />
                  <CommandList className="max-h-64">
                    <CommandEmpty>No customer found.</CommandEmpty>
                    <CommandGroup>
                      <CommandItem value="All customers" onSelect={() => { setCustomerId(null); setPickerOpen(false); }}>
                        <Check className={cn("mr-2 h-4 w-4", customerId === null ? "opacity-100" : "opacity-0")} />
                        All customers
                      </CommandItem>
                      {customers.map((c) => (
                        <CommandItem key={c.id} value={`${c.label} ${c.id}`} onSelect={() => { setCustomerId(c.id); setPickerOpen(false); }}>
                          <Check className={cn("mr-2 h-4 w-4", customerId === c.id ? "opacity-100" : "opacity-0")} />
                          <span className="truncate">{c.label}</span>
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
            <Button onClick={download} disabled={busy}>
              <Download className="mr-2 h-4 w-4" />
              {busy ? "Preparing…" : "Download"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
