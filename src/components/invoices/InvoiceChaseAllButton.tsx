import { useState } from "react";
import { CardListSkeleton } from "@/components/ui/table-states";
import { Check, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { notify } from "@/lib/notify";
import { invoke } from "./InvoiceChaserButton";

interface Row {
  name: string; count: number; total: number; overdueCount: number; overdueTotal: number; oldestDays: number;
  phone: string; savedPhone: boolean; hasPhone: boolean; result?: "sent" | "no_phone" | "failed";
}

const money = (n: number) => `£${Number(n || 0).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** One click: a WhatsApp reminder to every customer covering all their unpaid invoices. */
export default function InvoiceChaseAllButton() {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<string | null>(null);

  const start = async () => {
    setOpen(true); setLoading(true); setDone(false); setRows([]); setDrafts({});
    try {
      const d = await invoke({ all: true });
      setRows(d.customers || []);
    } catch (e: any) {
      notify.error("Couldn't prepare reminders", { description: e.message }); setOpen(false);
    } finally { setLoading(false); }
  };

  const draftOf = (r: Row) => drafts[r.name] ?? r.phone;
  const changed = (r: Row) => draftOf(r).trim() !== r.phone;
  const unsaved = rows.some(changed);

  const savePhone = async (r: Row) => {
    if (!changed(r)) return;
    setSaving(r.name);
    try {
      await invoke({ savePhone: { customerName: r.name, phone: draftOf(r).trim() } });
      // Re-read so a cleared number falls back to the one on the customer's account.
      const d = await invoke({ all: true });
      setRows(d.customers || []);
      setDrafts((p) => { const n = { ...p }; delete n[r.name]; return n; });
      notify.success(draftOf(r).trim() ? `Number saved for ${r.name}` : `Number removed for ${r.name}`);
    } catch (e: any) {
      notify.error("Number not saved", { description: e.message });
    } finally { setSaving(null); }
  };

  const send = async () => {
    setSending(true);
    try {
      const d = await invoke({ all: true, send: true });
      setRows(d.customers || []); setDone(true);
      const failed = (d.failed || 0) + (d.noPhone || 0);
      if (failed > 0) notify.warning(`${d.sent} reminders sent, ${failed} not sent`);
      else notify.success(`${d.sent} reminders sent on WhatsApp`);
    } catch (e: any) {
      notify.error("Reminders not sent", { description: e.message });
    } finally { setSending(false); }
  };

  const ready = rows.filter((r) => r.hasPhone);
  const missing = rows.length - ready.length;
  const total = rows.reduce((s, r) => s + r.total, 0);
  const overdueTotal = rows.reduce((s, r) => s + r.overdueTotal, 0);
  const invoiceCount = rows.reduce((s, r) => s + r.count, 0);

  return (
    <>
      <Button variant="outline" size="sm" onClick={start}>
        <Send className="mr-1 h-4 w-4" /> Remind all customers
      </Button>
      <Dialog open={open} onOpenChange={(o) => !sending && setOpen(o)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Send reminders to all customers</DialogTitle>
            <DialogDescription>
              One WhatsApp message per customer, covering every unpaid invoice, whether or not it is past its due date. You can add or change the number each reminder goes to.
            </DialogDescription>
          </DialogHeader>
          {loading ? <CardListSkeleton rows={2} label="Loading reminder" /> : rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">No customers have unpaid invoices.</p>
          ) : (
            <div className="space-y-3">
              <p className="text-sm">
                <span className="font-bold">{rows.length}</span> customers owe <span className="font-bold">{money(total)}</span> across {invoiceCount} unpaid invoice{invoiceCount === 1 ? "" : "s"}
                {overdueTotal > 0 && <>, of which <span className="font-bold text-status-failed">{money(overdueTotal)}</span> is overdue</>}.
                {missing > 0 && ` ${missing} have no number yet and will be skipped unless you add one.`}
              </p>
              <ul className="max-h-[50vh] divide-y overflow-y-auto rounded-md border text-sm">
                {rows.map((r) => (
                  <li key={r.name} className="space-y-2 p-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{r.name}</span>
                        <span className="text-xs text-muted-foreground">
                          {r.count} unpaid invoice{r.count === 1 ? "" : "s"}
                          {r.overdueCount > 0
                            ? ` · ${r.overdueCount} overdue (${money(r.overdueTotal)}, oldest ${r.oldestDays} day${r.oldestDays === 1 ? "" : "s"})`
                            : " · none overdue yet"}
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        <span className="data-text">{money(r.total)}</span>
                        {r.result === "sent" && <Badge variant="success">Sent</Badge>}
                        {r.result === "failed" && <Badge variant="failed">Failed</Badge>}
                        {(r.result === "no_phone" || (!r.result && !r.hasPhone)) && <Badge variant="warning">No number</Badge>}
                      </span>
                    </div>
                    {!done && (
                      <div className="flex items-center gap-2">
                        <Input
                          aria-label={`WhatsApp number for ${r.name}`}
                          className="h-8 max-w-[14rem]"
                          inputMode="tel"
                          placeholder="Add a number, e.g. 07…"
                          value={draftOf(r)}
                          disabled={sending}
                          onChange={(e) => setDrafts((p) => ({ ...p, [r.name]: e.target.value }))}
                          onKeyDown={(e) => { if (e.key === "Enter") savePhone(r); }}
                        />
                        {changed(r) ? (
                          <Button size="sm" variant="outline" onClick={() => savePhone(r)} disabled={saving !== null || sending}>
                            <Check className="mr-1 h-4 w-4" /> {saving === r.name ? "Saving…" : "Save"}
                          </Button>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            {r.savedPhone ? "Saved for reminders" : r.hasPhone ? "From their account" : ""}
                          </span>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
              {unsaved && !done && <p className="text-xs text-muted-foreground">Save your number changes before sending.</p>}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={sending}>{done ? "Close" : "Cancel"}</Button>
            {!done && (
              <Button onClick={send} disabled={loading || sending || saving !== null || unsaved || ready.length === 0}>
                {sending ? "Sending…" : `Send ${ready.length} reminder${ready.length === 1 ? "" : "s"}`}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
