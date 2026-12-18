import React, { useState } from "react";
import { Package, FileText, Wrench, Pencil, Box, Copy } from "lucide-react";

import { Order } from "@/types/order";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BIKE_TYPE_BY_ID } from "@/constants/bikePricing";

const BIKE_TYPE_OPTIONS = Object.values(BIKE_TYPE_BY_ID);
import { updateOrderBikes } from "@/services/orderService";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import PayOnDeliveryEditor from "./PayOnDeliveryEditor";
import { getIndividualBikes, formatDeclaredBikeValue } from "@/utils/bikeSummary";
import { hasAnyRole } from "@/lib/roles";
import { MAX_STAFF_BIKES, bikeValueError, bikesForEdit, duplicateBike, bikesToSave, parseBikeQuantity, resizeBikes } from "@/lib/bikeEdit";

interface ItemDetailsProps {
  order: Order;
  onRefresh?: () => Promise<void>;
}


const ItemDetails: React.FC<ItemDetailsProps> = ({ order, onRefresh }) => {
  const { userProfile } = useAuth();
  const canEditBikes = hasAnyRole(userProfile, ['admin', 'cs_agent']);
  const [editOpen, setEditOpen] = useState(false);
  const [savingBikes, setSavingBikes] = useState(false);
  const computeBikesFromOrder = React.useCallback(() => bikesForEdit(order as any), [order]);
  const [editBikes, setEditBikes] = useState(computeBikesFromOrder);
  const [quantityText, setQuantityText] = useState(String(editBikes.length));
  const quantityInvalid = parseBikeQuantity(quantityText) === null;
  const valueInvalid = editBikes.some((b) => bikeValueError(b.value) !== null);
  const changeBikes = (next: typeof editBikes) => {
    setEditBikes(next);
    setQuantityText(String(next.length));
  };
  /** The bike list at the typed quantity, or null when staff decline to drop filled-in bikes. */
  const bikesAtQuantity = (target: number) => {
    if (target < editBikes.length) {
      const trimmed = editBikes.slice(target);
      const hasData = trimmed.some((b) => b.brand || b.model || b.type || b.value);
      if (hasData && !window.confirm(`Remove ${trimmed.length} bike(s)? Their details will be lost.`)) {
        setQuantityText(String(editBikes.length));
        return null;
      }
    }
    const next = resizeBikes(editBikes, target);
    setEditBikes(next);
    return next;
  };
  // Adding bikes applies as you type; removing waits until you leave the box, so typing "12" over "3" never asks about "1".
  const typeQuantity = (raw: string) => {
    setQuantityText(raw);
    const target = parseBikeQuantity(raw);
    if (target !== null && target > editBikes.length) setEditBikes(resizeBikes(editBikes, target));
  };
  const commitQuantity = () => {
    const target = parseBikeQuantity(quantityText);
    if (target !== null && target !== editBikes.length) bikesAtQuantity(target);
  };
  const [isEbay, setIsEbay] = useState(!!order.isEbayOrder);
  const [collectionCode, setCollectionCode] = useState(order.collectionCode || "");
  const [orderRef, setOrderRef] = useState(order.customerOrderNumber || "");

  const openEdit = () => {
    changeBikes(computeBikesFromOrder());
    setIsEbay(!!order.isEbayOrder || !!order.collectionCode);
    setCollectionCode(order.collectionCode || "");
    setOrderRef(order.customerOrderNumber || "");
    setEditOpen(true);
  };

  const handleSaveBikes = async () => {
    if (!order.id) return;
    if (quantityInvalid || valueInvalid) {
      toast.error(quantityInvalid ? `Total quantity must be between 1 and ${MAX_STAFF_BIKES}` : "Check the bike values");
      return;
    }
    const target = parseBikeQuantity(quantityText)!;
    const bikes = target === editBikes.length ? editBikes : bikesAtQuantity(target);
    if (!bikes) return;
    setSavingBikes(true);
    const ok = await updateOrderBikes(order.id, bikesToSave(bikes));
    const extrasChanged =
      isEbay !== !!order.isEbayOrder ||
      collectionCode.trim() !== (order.collectionCode || "") ||
      orderRef.trim() !== (order.customerOrderNumber || "");
    let extrasOk = true;
    if (ok && extrasChanged) {
      const { error } = await (supabase as any).rpc("cs_update_order_item_extras", {
        p_order_id: order.id,
        p_is_ebay: isEbay,
        p_collection_code: collectionCode,
        p_customer_order_number: orderRef,
      });
      extrasOk = !error;
    }
    setSavingBikes(false);
    if (!ok || !extrasOk) {
      toast.error(!ok ? "Failed to update bikes" : "Failed to update eBay / order details");
      return;
    }
    toast.success("Bikes updated");
    setEditOpen(false);
    if (onRefresh) await onRefresh();
  };


  const bikes = getIndividualBikes(order);
  const quantity = bikes.length;


  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center space-x-2 min-w-0 flex-1">
          <Package className="text-primary shrink-0" />
          <h3 className="font-semibold break-words">Item Details</h3>
        </div>

        {canEditBikes && (
          <Button variant="outline" size="sm" onClick={openEdit} className="gap-1">
            <Pencil className="h-3.5 w-3.5" /> Edit Bikes
          </Button>

        )}
      </div>

      <div className="bg-muted p-3 rounded-md">
        <p><span className="font-medium">Total Quantity:</span> {quantity}</p>
        
        <div className="mt-2 space-y-1">
          {bikes.map((bike, idx) => (
            <div key={idx} className="text-sm">
              <span className="font-medium">Bike {idx + 1}:</span> {bike.label}
              <p className="text-muted-foreground">Declared value: <span className="font-medium text-foreground tabular-nums">{formatDeclaredBikeValue(bike.value)}</span></p>
            </div>
          ))}
        </div>

        {order.customerOrderNumber && (
          <p className="mt-2"><span className="font-medium">Order #:</span> {order.customerOrderNumber}</p>
        )}
        {order.collectionCode && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="font-medium">eBay collection code:</span>
            <span className="font-mono text-base font-semibold tracking-wide">{order.collectionCode}</span>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 gap-1 px-2"
              onClick={() => {
                navigator.clipboard?.writeText(order.collectionCode || "");
                toast.success("Collection code copied");
              }}
            >
              <Copy className="h-3.5 w-3.5" /> Copy
            </Button>
          </div>
        )}
        {order.isEbayOrder && !order.collectionCode && (
          <p className="text-primary font-medium mt-2">eBay order (no collection code provided)</p>
        )}

        {order.isBikeSwap && (
          <p className="text-primary font-medium mt-2">This is a bike swap</p>
        )}
        {order.needsPaymentOnCollection && (
          <p className="text-primary font-medium">Payment required on collection</p>
        )}
        <PayOnDeliveryEditor order={order} canEdit={canEditBikes} onSaved={onRefresh} />
        {order.needsInspection && (
          <div className="flex items-center gap-2 text-status-waiting font-medium mt-2">
            <Wrench className="h-4 w-4" />
            {order.inspectionType === 'inspection_only' ? 'Bike will be inspected' : 'Bike will be inspected and serviced'}
          </div>
        )}
        {order.isBoxMyBike && (
          <div className="flex items-center gap-2 text-primary font-medium mt-2">
            <Box className="h-4 w-4" />
            Box My Bike order
          </div>
        )}
      </div>
      
      {order.deliveryInstructions && (
        <div className="mt-4">
          <div className="flex items-center space-x-2 mb-2">
            <FileText className="text-primary" />
            <h3 className="font-semibold">Delivery Instructions</h3>
          </div>
          <div className="bg-muted p-3 rounded-md">
            <p className="whitespace-pre-line">{order.deliveryInstructions}</p>
          </div>
        </div>
      )}

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit Bikes</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 max-h-[60vh] overflow-y-auto">
            <div className="space-y-1">
              <Label htmlFor="bike-quantity">Total quantity</Label>
              <Input
                id="bike-quantity"
                type="number"
                inputMode="numeric"
                min={1}
                max={MAX_STAFF_BIKES}
                step={1}
                value={quantityText}
                aria-invalid={quantityInvalid}
                aria-describedby="bike-quantity-help"
                onChange={(e) => typeQuantity(e.target.value)}
                onBlur={commitQuantity}
              />
              <p id="bike-quantity-help" className={`text-xs ${quantityInvalid ? "text-destructive" : "text-muted-foreground"}`}>
                {quantityInvalid ? `Enter a whole number from 1 to ${MAX_STAFF_BIKES}.` : `Up to ${MAX_STAFF_BIKES} bikes. Each bike gets its own details and value below.`}
              </p>
            </div>
            {editBikes.map((b, idx) => (
              <div key={idx} className="border rounded-md p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="text-sm font-medium">Bike {idx + 1}{b.type ? ` — ${b.type}` : ""}</div>
                  <div className="flex items-center gap-1">
                  {editBikes.length < MAX_STAFF_BIKES && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="gap-1"
                      aria-label={`Duplicate bike ${idx + 1}`}
                      onClick={() => changeBikes(duplicateBike(editBikes, idx))}
                    >
                      <Copy className="h-3.5 w-3.5" /> Duplicate
                    </Button>
                  )}
                  {editBikes.length > 1 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Remove bike ${idx + 1}`}
                      onClick={() => {
                        const hasData = b.brand || b.model || b.type || (b as any).value;
                        if (hasData && !window.confirm("Remove this bike?")) return;
                        changeBikes(editBikes.filter((_, i) => i !== idx));
                      }}
                    >
                      Remove
                    </Button>
                  )}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label htmlFor={`brand-${idx}`}>Brand</Label>
                    <Input
                      id={`brand-${idx}`}
                      value={b.brand}
                      onChange={(e) => {
                        const next = [...editBikes];
                        next[idx] = { ...next[idx], brand: e.target.value };
                        setEditBikes(next);
                      }}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`model-${idx}`}>Model</Label>
                    <Input
                      id={`model-${idx}`}
                      value={b.model}
                      onChange={(e) => {
                        const next = [...editBikes];
                        next[idx] = { ...next[idx], model: e.target.value };
                        setEditBikes(next);
                      }}
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`type-${idx}`}>Type</Label>
                  <Select
                    value={b.type || ""}
                    onValueChange={(value) => {
                      const next = [...editBikes];
                      next[idx] = { ...next[idx], type: value };
                      setEditBikes(next);
                    }}
                  >
                    <SelectTrigger id={`type-${idx}`}>
                      <SelectValue placeholder="Select bike type" />
                    </SelectTrigger>
                    <SelectContent>
                      {BIKE_TYPE_OPTIONS.map((type) => (
                        <SelectItem key={type} value={type}>
                          {type}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`value-${idx}`}>Value (£)</Label>
                  <Input
                    id={`value-${idx}`}
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="0.01"
                    placeholder="e.g. 2000"
                    value={b.value ?? ""}
                    aria-invalid={bikeValueError(b.value) !== null}
                    aria-describedby={bikeValueError(b.value) ? `value-error-${idx}` : undefined}
                    onChange={(e) => {
                      const next = [...editBikes];
                      next[idx] = { ...next[idx], value: e.target.value };
                      setEditBikes(next);
                    }}
                  />
                  {bikeValueError(b.value) && (
                    <p id={`value-error-${idx}`} className="text-xs text-destructive">{bikeValueError(b.value)}</p>
                  )}
                </div>
              </div>
            ))}
            {editBikes.length < MAX_STAFF_BIKES && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => changeBikes([...editBikes, { brand: "", model: "", type: "", value: "" }])}
              >
                Add bike
              </Button>
            )}
            <div className="border rounded-md p-3 space-y-3">
              <div className="space-y-1">
                <Label htmlFor="order-ref">Customer order number</Label>
                <Input id="order-ref" value={orderRef} maxLength={100} onChange={(e) => setOrderRef(e.target.value)} />
              </div>
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="is-ebay">eBay order</Label>
                <Switch id="is-ebay" checked={isEbay} onCheckedChange={setIsEbay} />
              </div>
              {isEbay && (
                <div className="space-y-1">
                  <Label htmlFor="ebay-code">eBay collection code</Label>
                  <Input id="ebay-code" value={collectionCode} maxLength={100} placeholder="Enter eBay collection code" onChange={(e) => setCollectionCode(e.target.value)} />
                </div>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditOpen(false)} disabled={savingBikes}>
              Cancel
            </Button>
            <Button onClick={handleSaveBikes} disabled={savingBikes}>
              {savingBikes ? "Saving..." : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
};

export default ItemDetails;

