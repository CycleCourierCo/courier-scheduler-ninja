import React, { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Download, FileCheck2, MessageCircle, Settings2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { InlinePicker } from "@/components/ui/inline-picker";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { payrollService, type PayrollSettings } from "@/services/payrollService";
import {
  addDays, londonToday, money, payrollCsv, shortDate, weekLabel, weekStartOf,
} from "../../../supabase/functions/_shared/payroll";
import { TableError, TableSkeleton } from "@/components/ui/table-states";

interface Props { open: boolean; onOpenChange: (open: boolean) => void }

/** The week that is paid on the coming Monday (or today, on a Monday). */
const defaultWeek = () => {
  const today = londonToday();
  const monday = weekStartOf(today);
  return addDays(monday, monday === today ? -14 : -7);
};

const PayrollDialog: React.FC<Props> = ({ open, onOpenChange }) => {
  const qc = useQueryClient();
  const [week, setWeek] = useState(defaultWeek);
  const [showSettings, setShowSettings] = useState(false);
  const [confirmSend, setConfirmSend] = useState(false);
  const [draft, setDraft] = useState<PayrollSettings | null>(null);

  const { data: summary, isLoading, isError, refetch } = useQuery({
    queryKey: ["payroll", "week", week], queryFn: () => payrollService.loadWeek(week), enabled: open,
  });
  const { data: settings } = useQuery({ queryKey: ["payroll", "settings"], queryFn: payrollService.getSettings, enabled: open });
  const { data: run } = useQuery({ queryKey: ["payroll", "run", week], queryFn: () => payrollService.getRun(week), enabled: open });
  const needsAccounts = !!settings && (!settings.driver_account_id || !settings.mechanic_account_id);
  const settingsOpen = showSettings || needsAccounts;
  const { data: accounts, error: accountsError } = useQuery({
    queryKey: ["payroll", "accounts"], queryFn: payrollService.accounts, enabled: open && settingsOpen, staleTime: 10 * 60 * 1000, retry: false,
  });
  useEffect(() => { if (settings) setDraft(settings); }, [settings]);
  const { data: suppliers } = useQuery({
    queryKey: ["payroll", "suppliers"], queryFn: payrollService.supplierStatus, enabled: open, retry: false,
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["payroll"] });
    qc.invalidateQueries({ queryKey: ["timeslips"] });
    qc.invalidateQueries({ queryKey: ["mechanic-timeslips"] });
  };
  const saveSettings = useMutation({
    mutationFn: () => payrollService.saveSettings(draft!),
    onSuccess: () => { toast.success("Payroll settings saved"); setShowSettings(false); refresh(); },
    onError: (e: any) => toast.error(e.message || "Could not save settings"),
  });
  const createBills = useMutation({
    mutationFn: () => payrollService.createBillsForWeek(week),
    onSuccess: (r) => {
      refresh();
      if (r.failed) toast.error(`${r.created} bills created, ${r.failed} failed${r.first_error ? `: ${r.first_error}` : ""}`);
      else if (r.remaining) toast.info(`${r.created} bills created — press again to finish the remaining ${r.remaining}`);
      else toast.success(r.created ? `${r.created} QuickBooks bills created` : "Every approved timeslip already has a bill");
    },
    onError: (e: any) => toast.error(e.message || "Could not create bills"),
  });
  const createSuppliers = useMutation({
    mutationFn: payrollService.createMissingSuppliers,
    onSuccess: (r) => {
      refresh();
      if (r.failed) toast.error(`${r.created} suppliers added, ${r.failed} failed${r.first_error ? ` (${r.first_error})` : ""}`);
      else if (r.remaining) toast.info(`${r.created} suppliers added — press again to finish the remaining ${r.remaining}`);
      else toast.success(r.created ? `${r.created} QuickBooks suppliers added or linked` : "Everyone already has a supplier");
    },
    onError: (e: any) => toast.error(e.message || "Could not create suppliers"),
  });
  const sendSummary = useMutation({
    mutationFn: () => payrollService.sendSummary(week),
    onSuccess: (r) => {
      refresh();
      if (r.status === "sent" || r.status === "sent_plain") toast.success("Payroll summary sent by WhatsApp");
      else toast.error(r.status === "not_configured" ? "Add a WhatsApp number in the payroll settings first" : "WhatsApp did not accept the message");
    },
    onError: (e: any) => toast.error(e.message || "Could not send the summary"),
  });

  const downloadCsv = () => {
    if (!summary) return;
    const url = URL.createObjectURL(new Blob([`\uFEFF${payrollCsv(summary)}`], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = `payroll-${summary.week_start}-to-${summary.week_end}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const unbilled = summary ? summary.slips - summary.billed : 0;
  const alreadySent = !!run?.whatsapp_sent_at;
  const setAccount = (kind: "driver" | "mechanic", id: string) => {
    const name = accounts?.find((a) => a.id === id)?.name ?? null;
    setDraft((d) => d && { ...d, [`${kind}_account_id`]: id, [`${kind}_account_name`]: name });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Payroll</DialogTitle>
          <DialogDescription>
            Approved timeslips for a Monday–Sunday week, paid on the Monday a week later. Drivers see their timeslips from that day.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <Button variant="outline" size="icon" aria-label="Previous week" onClick={() => setWeek(addDays(week, -7))}><ChevronLeft className="h-4 w-4" /></Button>
            <div className="min-w-0 px-2 text-center">
              <div className="font-semibold">{weekLabel(week)}</div>
              <div className="text-xs text-muted-foreground">Paid {shortDate(addDays(week, 14), true)}</div>
            </div>
            <Button variant="outline" size="icon" aria-label="Next week" onClick={() => setWeek(addDays(week, 7))}><ChevronRight className="h-4 w-4" /></Button>
          </div>
          <Button variant="ghost" size="sm" onClick={() => setShowSettings((s) => !s)}>
            <Settings2 className="mr-1 h-4 w-4" /> Settings
          </Button>
        </div>

        {settingsOpen && draft && (
          <div className="space-y-3 rounded-lg border p-3">
            {needsAccounts && (
              <p className="text-sm font-medium">Choose which QuickBooks accounts pay goes to. Bills wait until this is set.</p>
            )}
            {accountsError && <p className="text-sm text-destructive">{(accountsError as Error).message}</p>}
            <div className="grid gap-3 sm:grid-cols-2">
              {(["driver", "mechanic"] as const).map((kind) => (
                <div key={kind}>
                  <Label htmlFor={`payroll-${kind}-account`}>{kind === "driver" ? "Driver pay account" : "Workshop pay account"}</Label>
                  <InlinePicker
                    id={`payroll-${kind}-account`}
                    ariaLabel={kind === "driver" ? "Driver pay account" : "Workshop pay account"}
                    value={draft[`${kind}_account_id`] ?? ""}
                    onChange={(v) => setAccount(kind, v)}
                    options={(accounts || []).map((a) => ({ value: a.id, label: a.name }))}
                    placeholder={accounts ? "Choose an account" : draft[`${kind}_account_name`] || "Loading accounts…"}
                    searchPlaceholder="Search accounts…"
                  />
                </div>
              ))}
            </div>
            <div>
              <Label htmlFor="payroll-whatsapp">WhatsApp number for the weekly summary</Label>
              <Input id="payroll-whatsapp" value={draft.whatsapp_number} onChange={(e) => setDraft({ ...draft, whatsapp_number: e.target.value })} />
              <p className="mt-1 text-xs text-muted-foreground">Sent automatically at 8am on each pay Monday.</p>
            </div>
            <Button size="sm" onClick={() => saveSettings.mutate()} disabled={saveSettings.isPending}>Save settings</Button>
          </div>
        )}

        {suppliers && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm">
            <div className="min-w-0">
              <span className="font-medium">Suppliers:</span>{" "}
              {suppliers.linked} of {suppliers.staff} active drivers and mechanics have a QuickBooks supplier.
              {suppliers.missing.length > 0 && (
                <p className="break-words text-xs text-muted-foreground">
                  Missing: {suppliers.missing.slice(0, 12).join(", ")}{suppliers.missing.length > 12 ? ` and ${suppliers.missing.length - 12} more` : ""}
                </p>
              )}
            </div>
            {suppliers.missing.length > 0 && (
              <Button variant="outline" size="sm" onClick={() => createSuppliers.mutate()} disabled={createSuppliers.isPending}>
                <UserPlus className="mr-1 h-4 w-4" />
                {createSuppliers.isPending ? "Creating…" : `Create ${suppliers.missing.length} missing supplier${suppliers.missing.length === 1 ? "" : "s"}`}
              </Button>
            )}
          </div>
        )}

        {isError && !summary ? (
          <TableError message="This pay week didn't load." onRetry={() => refetch()} />
        ) : isLoading || !summary ? (
          <TableSkeleton columns={6} rows={8} />
        ) : (
          <>
            {summary.awaiting_approval > 0 && (
              <p className="rounded-md border border-status-waiting/50 bg-status-waiting/10 px-3 py-2 text-sm">
                {summary.awaiting_approval} timeslip{summary.awaiting_approval === 1 ? " is" : "s are"} still awaiting approval in this week and {summary.awaiting_approval === 1 ? "is" : "are"} not included.
              </p>
            )}
            {summary.rows.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">No approved timeslips in this week.</p>
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full text-sm">
                  <thead className="bg-muted text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="p-2">Name</th><th className="hidden p-2 text-right sm:table-cell">Days</th><th className="p-2 text-right">Hours</th>
                      <th className="hidden p-2 text-right sm:table-cell">Miles</th><th className="p-2 text-right">Bills</th><th className="p-2 text-right">To pay</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.rows.map((r) => (
                      <tr key={r.user_id} className="border-t">
                        <td className="p-2 font-medium">
                          {r.name}
                          {r.training_days > 0 && (
                            <span className="block text-xs font-normal text-muted-foreground sm:ml-2 sm:inline">
                              incl. {r.training_days} driver training day{r.training_days === 1 ? "" : "s"}
                            </span>
                          )}
                        </td>
                        <td className="hidden p-2 text-right tabular-nums sm:table-cell">{r.days}</td>
                        <td className="p-2 text-right tabular-nums">{r.hours.toFixed(2)}</td>
                        <td className="hidden p-2 text-right tabular-nums sm:table-cell">{r.miles ? r.miles.toFixed(0) : "—"}</td>
                        <td className="p-2 text-right tabular-nums">{r.billed}/{r.slips}</td>
                        <td className="p-2 text-right font-semibold tabular-nums">{money(r.total)}</td>
                      </tr>
                    ))}
                    <tr className="border-t bg-muted/50 font-semibold">
                      <td className="p-2">Total</td><td className="hidden sm:table-cell" /><td /><td className="hidden sm:table-cell" />
                      <td className="p-2 text-right tabular-nums">{summary.billed}/{summary.slips}</td>
                      <td className="p-2 text-right tabular-nums">{money(summary.grand_total)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
            {alreadySent && (
              <p className="text-xs text-muted-foreground">
                WhatsApp summary sent {new Date(run!.whatsapp_sent_at!).toLocaleString("en-GB", { timeZone: "Europe/London", dateStyle: "medium", timeStyle: "short" })}.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={downloadCsv} disabled={!summary.rows.length}>
                <Download className="mr-2 h-4 w-4" /> Download CSV
              </Button>
              <Button variant="outline" onClick={() => createBills.mutate()} disabled={!unbilled || createBills.isPending || needsAccounts}>
                <FileCheck2 className="mr-2 h-4 w-4" />
                {createBills.isPending ? "Creating bills…" : unbilled ? `Create ${unbilled} missing bill${unbilled === 1 ? "" : "s"}` : "All bills created"}
              </Button>
              <Button onClick={() => (alreadySent ? setConfirmSend(true) : sendSummary.mutate())} disabled={!summary.rows.length || sendSummary.isPending}>
                <MessageCircle className="mr-2 h-4 w-4" /> {sendSummary.isPending ? "Sending…" : alreadySent ? "Send WhatsApp again" : "Send WhatsApp summary"}
              </Button>
            </div>
          </>
        )}

        <AlertDialog open={confirmSend} onOpenChange={setConfirmSend}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Send the summary again?</AlertDialogTitle>
              <AlertDialogDescription>This week's payroll summary has already been sent by WhatsApp.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={() => sendSummary.mutate()}>Send again</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DialogContent>
    </Dialog>
  );
};

export default PayrollDialog;
