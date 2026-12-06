import { useState } from "react";
import { Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { notify } from "@/lib/notify";
import { invoke } from "./InvoiceChaserButton";

interface Row { name: string; count: number; total: number; oldestDays: number; hasPhone: boolean; result?: "sent" | "no_phone" | "failed" }

const money = (n: number) => `£${Number(n || 0).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** One click: a WhatsApp reminder to every customer with overdue invoices. */
export default function InvoiceChaseAllButton() {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);

  const start = async () => {
    setOpen(true); setLoading(true); setDone(false); setRows([]);
    try {
      const d = await invoke({ all: true });
      setRows(d.customers || []);
    } catch (e: any) {
      notify.error("Couldn't prepare reminders", { description: e.message }); setOpen(false);
    } finally { setLoading(false); }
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

  return (
    <>
      <Button variant="outline" size="sm" onClick={start}>
        <Send className="mr-1 h-4 w-4" /> Remind all customers
      </Button>
      <Dialog open={open} onOpenChange={(o) => !sending && setOpen(o)}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Send reminders to all customers</DialogTitle>
            <DialogDescription>
              One WhatsApp message per customer, covering every invoice that is unpaid and past its due date. Invoices not due yet are left out.
            </DialogDescription>
          </DialogHeader>
          {loading ? <p className="text-sm text-muted-foreground">Loading…</p> : rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">No customers have overdue invoices.</p>
          ) : (
            <div className="space-y-3">
              <p className="text-sm">
                <span className="font-bold">{rows.length}</span> customers owe <span className="font-bold">{money(total)}</span> overdue.
                {missing > 0 && ` ${missing} have no phone number on their account and will be skipped.`}
              </p>
              <ul className="max-h-72 divide-y overflow-y-auto rounded-md border text-sm">
                {rows.map((r) => (
                  <li key={r.name} className="flex items-center justify-between gap-2 p-2">
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{r.name}</span>
                      <span className="text-xs text-muted-foreground">{r.count} invoice{r.count === 1 ? "" : "s"} · oldest {r.oldestDays} days overdue</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      <span className="data-text">{money(r.total)}</span>
                      {r.result === "sent" && <Badge variant="success">Sent</Badge>}
                      {r.result === "failed" && <Badge variant="failed">Failed</Badge>}
                      {(r.result === "no_phone" || (!r.result && !r.hasPhone)) && <Badge variant="warning">No number</Badge>}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={sending}>{done ? "Close" : "Cancel"}</Button>
            {!done && (
              <Button onClick={send} disabled={loading || sending || ready.length === 0}>
                {sending ? "Sending…" : `Send ${ready.length} reminder${ready.length === 1 ? "" : "s"}`}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
