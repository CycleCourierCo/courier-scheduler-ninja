import { useState } from "react";
import { Loader2, Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { payOnDeliveryError } from "@/lib/payOnDelivery";
import type { Order } from "@/types/order";

/** Shows whether the bike must be paid for before handover; admins and customer service can change it (logged on the booking). */
export default function PayOnDeliveryEditor({ order, canEdit, onSaved }: { order: Order; canEdit: boolean; onSaved?: () => Promise<void> | void }) {
  const [open, setOpen] = useState(false);
  const [needed, setNeeded] = useState(false);
  const [phone, setPhone] = useState("");
  const [saving, setSaving] = useState(false);
  const on = order.needsPaymentOnDelivery === true;
  if (!on && !canEdit) return null;
  const problem = payOnDeliveryError(needed, phone);

  const save = async () => {
    if (problem) { toast.error(problem); return; }
    setSaving(true);
    const { error } = await (supabase as any).rpc("cs_set_pay_on_delivery", { p_order_id: order.id, p_needed: needed, p_phone: needed ? phone.trim() : null });
    setSaving(false);
    if (error) { toast.error(error.code === "P0001" || error.code === "42501" ? error.message : "That didn't save. Try again."); return; }
    toast.success(needed ? "Pay on delivery switched on" : "Pay on delivery switched off");
    setOpen(false);
    await onSaved?.();
  };

  return (
    <div className="mt-1 flex flex-wrap items-center gap-2">
      <p className={on ? "font-medium text-primary" : "text-sm text-muted-foreground"}>
        {on ? `Pay on delivery · driver calls ${order.paymentDeliveryPhone || "the number on the booking"} before handing over` : "Not pay on delivery"}
      </p>
      {canEdit && (
        <Button type="button" variant="ghost" size="sm" className="h-8 gap-1"
          onClick={() => { setNeeded(on); setPhone(order.paymentDeliveryPhone ?? ""); setOpen(true); }}>
          <Pencil className="h-3.5 w-3.5" aria-hidden />{on ? "Change" : "Add pay on delivery"}
        </Button>
      )}
      <Dialog open={open} onOpenChange={(o) => !saving && setOpen(o)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Pay on delivery</DialogTitle>
            <DialogDescription>The buyer pays the seller directly. The driver calls this number and needs a clear yes before handing the bike over. We never take money.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
              <Label htmlFor="pod-needed" className="text-base">Bike must be paid for before handover</Label>
              <Switch id="pod-needed" checked={needed} onCheckedChange={setNeeded} />
            </div>
            {needed && (
              <div className="space-y-1">
                <Label htmlFor="pod-phone">Phone number to call</Label>
                <Input id="pod-phone" type="tel" autoComplete="off" value={phone} maxLength={30} onChange={(e) => setPhone(e.target.value)} placeholder="e.g. 07700 900412" />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={saving}>Cancel</Button>
            <Button onClick={save} disabled={saving || !!problem}>{saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
