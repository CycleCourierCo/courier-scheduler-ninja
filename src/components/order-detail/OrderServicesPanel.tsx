import { ferryRegionOf } from "@/utils/northernIreland";
import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import InspectionComments from "@/components/inspections/InspectionComments";
import { Box, Wrench, Ship, CalendarCheck, Receipt, Settings2, Trash2, ExternalLink } from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { hasRole } from "@/lib/roles";

import BoxMyBikeConversion from "./BoxMyBikeConversion";
import BoxBuyerDetails from "./BoxBuyerDetails";
import NorthernIrelandEditor from "./NorthernIrelandEditor";
import GuaranteedDeliveryCard from "./GuaranteedDeliveryCard";
import LargeBikeRateToggle from "./LargeBikeRateToggle";
import {
  enableInspectionWithInvoicing,
  disableInspectionForOrder,
  createInspectionServiceInvoice,
} from "@/services/inspectionService";
import {
  BOX_MY_BIKE_STATUS_LABELS,
  FOAM_STATUS_LABELS,
  Order,
  type BoxMyBikeStatus,
  type FoamStatus,
} from "@/types/order";

interface OrderServicesPanelProps {
  order: Order & Record<string, any>;
  onRefresh: () => Promise<void> | void;
  /** Customer service sees only the workshop inspection and guaranteed date rows. */
  inspectionOnly?: boolean;
}

const InspectServiceSection: React.FC<OrderServicesPanelProps> = ({ order, onRefresh }) => {
  const [isEnabling, setIsEnabling] = useState(false);
  const [isCreatingInvoice, setIsCreatingInvoice] = useState(false);
  const [isRemoving, setIsRemoving] = useState(false);
  const [inspectionId, setInspectionId] = useState<string | null>(null);
  const [serviceInvoice, setServiceInvoice] = useState<{ number: string; url: string | null } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const { userProfile } = useAuth();
  const navigate = useNavigate();
  const isAdmin = hasRole(userProfile, "admin");

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!order.id || !order.needsInspection) {
        setInspectionId(null);
        setServiceInvoice(null);
        return;
      }
      const { data, error } = await supabase
        .from("bicycle_inspections")
        .select("id, service_invoice_id, service_invoice_number")
        .eq("order_id", order.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!cancelled) {
        if (error) console.error("Error loading inspection for order:", error);
        setInspectionId(data?.id ?? null);
        setServiceInvoice(
          data?.service_invoice_number
            ? {
                number: data.service_invoice_number,
                url: data.service_invoice_id ? `https://qbo.intuit.com/app/invoice?txnId=${data.service_invoice_id}` : null,
              }
            : null
        );
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [order.id, order.needsInspection, reloadKey]);

  const invoicesChanged = () => {
    setReloadKey((k) => k + 1);
    window.dispatchEvent(new CustomEvent("order-invoices-changed", { detail: { orderId: order.id } }));
  };



  const handleRemove = async () => {
    if (!order.id) return;
    try {
      setIsRemoving(true);
      await disableInspectionForOrder(order.id);
      await onRefresh();
      toast.success("Inspection removed from this order");
    } catch (error: any) {
      console.error("Error removing inspection:", error);
      toast.error(error?.message || "Failed to remove inspection");
    } finally {
      setIsRemoving(false);
    }
  };

  const handleEnable = async (inspectionType: 'inspection_only' | 'inspection_and_service') => {
    if (!order.id) return;
    try {
      setIsEnabling(true);
      const result = await enableInspectionWithInvoicing(order.id, inspectionType);
      await onRefresh();
      invoicesChanged();
      if (result.error) {
        toast.error(`Inspection added, but the invoice couldn't be raised: ${result.error}. Use Create Inspection Invoice once fixed.`);
      } else if (result.deferred) {
        toast.success("Inspection added — it will be on the next weekly invoice");
      } else if (result.awaitingServiceDecision) {
        toast.success("Inspection added — the service is invoiced if the customer accepts it");
      } else if (result.alreadyInvoiced) {
        toast.success(`Inspection added — already invoiced on ${result.invoiceNumber}`);
      } else {
        toast.success(`Inspection added — invoice ${result.invoiceNumber} created`, {
          action: result.invoiceUrl
            ? { label: "Open", onClick: () => window.open(result.invoiceUrl, "_blank") }
            : undefined,
        });
      }
    } catch (error: any) {
      console.error("Error enabling inspection:", error);
      toast.error(error?.message || "Failed to enable inspection");
    } finally {
      setIsEnabling(false);
    }
  };

  const handleInvoice = async () => {
    if (!order.id) return;
    try {
      setIsCreatingInvoice(true);
      const result = await createInspectionServiceInvoice(order.id);
      invoicesChanged();
      const openAction = result.invoiceUrl
        ? { label: "Open", onClick: () => window.open(result.invoiceUrl!, "_blank") }
        : undefined;
      if (result.alreadyInvoiced) {
        toast.info(`This inspection is already invoiced on #${result.invoiceNumber}`, { action: openAction });
      } else {
        toast.success(`Inspection invoice created: ${result.invoiceNumber}`, { action: openAction });
      }
    } catch (error: any) {
      console.error("Error creating inspection invoice:", error);
      toast.error(error?.message || "Failed to create inspection invoice");
    } finally {
      setIsCreatingInvoice(false);
    }
  };

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {order.needsInspection
          ? order.inspectionType === 'inspection_only'
            ? "This bike is booked for inspection only. The customer chooses service after the report."
            : "This bike is booked in for inspection and servicing before delivery."
          : "Enable inspection to add this bike to the workshop pipeline before delivery."}
      </p>
      <div className="flex flex-wrap gap-2">
        {!order.needsInspection && (
          <Button
            onClick={() => handleEnable('inspection_only')}
            disabled={isEnabling}
            variant="outline"
            size="sm"
            className="flex items-center gap-2"
          >
            <Wrench className="h-4 w-4" />
            {isEnabling ? "Enabling..." : "Inspection only"}
          </Button>
        )}
        {!order.needsInspection && (
          <Button onClick={() => handleEnable('inspection_and_service')} disabled={isEnabling} variant="outline" size="sm" className="flex items-center gap-2">
            <Wrench className="h-4 w-4" /> Inspection and service
          </Button>
        )}
        {order.needsInspection && (
          <Button
            onClick={() =>
              navigate(
                `/bicycle-inspections?q=${encodeURIComponent(order.trackingNumber || "")}`
              )
            }
            variant="outline"
            size="sm"
            className="flex items-center gap-2"
          >
            <ExternalLink className="h-4 w-4" />
            View inspection
          </Button>
        )}

        {order.needsInspection && order.id && serviceInvoice && (
          serviceInvoice.url ? (
            <Button variant="outline" size="sm" asChild className="flex items-center gap-2">
              <a href={serviceInvoice.url} target="_blank" rel="noreferrer">
                <Receipt className="h-4 w-4" />
                Inspection invoice #{serviceInvoice.number}
                <ExternalLink className="h-3 w-3" />
              </a>
            </Button>
          ) : (
            <Badge variant="secondary" className="flex items-center gap-1">
              <Receipt className="h-3 w-3" /> Inspection invoice #{serviceInvoice.number}
            </Badge>
          )
        )}
        {order.needsInspection && order.id && !serviceInvoice && (
          <Button
            onClick={handleInvoice}
            disabled={isCreatingInvoice}
            variant="outline"
            size="sm"
            className="flex items-center gap-2"
          >
            <Receipt className="h-4 w-4" />
            {isCreatingInvoice ? "Creating..." : "Create Inspection Invoice"}
          </Button>
        )}
        {order.needsInspection && order.id && isAdmin && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                variant="destructive"
                size="sm"
                disabled={isRemoving}
                className="flex items-center gap-2"
              >
                <Trash2 className="h-4 w-4" />
                {isRemoving ? "Removing..." : "Remove inspection"}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Remove inspection from this order?</AlertDialogTitle>
                <AlertDialogDescription>
                  This takes the bike off the workshop list. It's only possible while no
                  workshop work has been recorded — if repair items or checks already exist,
                  removal will be blocked.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={handleRemove}>Remove</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>
      {order.id && (
        <InspectionComments inspectionId={inspectionId ?? null} orderId={order.id} />
      )}
    </div>

  );
};

const OrderServicesPanel: React.FC<OrderServicesPanelProps> = ({ order, onRefresh, inspectionOnly }) => {
  const refresh = async () => {
    await onRefresh();
  };

  const boxStatus = (order.boxMyBikeStatus ?? (order as any).box_my_bike_status) as
    | BoxMyBikeStatus
    | null;
  const isBoxMyBike = !!order.isBoxMyBike;

  const isNI = Boolean(order.isNorthernIreland ?? (order as any).is_northern_ireland);
  const niDirection = (order.niDirection ?? (order as any).ni_direction) as
    | "outbound"
    | "inbound"
    | null;
  const foamStatus = (order.foamStatus ?? (order as any).foam_status) as FoamStatus | null;

  const inspectionStatus = order.inspection_status as string | null;
  const guaranteed = Boolean((order as any).guaranteed_delivery ?? order.guaranteedDelivery);
  const bigBikeRate = Boolean((order as any).useLargeBikeRate ?? (order as any).use_large_bike_rate);

  const row = (
    value: string,
    icon: React.ReactNode,
    title: string,
    badges: React.ReactNode,
    content: React.ReactNode
  ) => (inspectionOnly && value !== "inspection" && value !== "guaranteed") ? null : (
    <AccordionItem value={value}>
      <AccordionTrigger className="py-3 hover:no-underline">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 pr-2 text-left">
          <span className="flex items-center gap-2 font-medium">
            {icon}
            <span className="break-words">{title}</span>
          </span>
          <span className="flex flex-wrap items-center gap-1.5">{badges}</span>
        </div>
      </AccordionTrigger>
      <AccordionContent className="pt-1">{content}</AccordionContent>
    </AccordionItem>
  );

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <Settings2 className="h-4 w-4 shrink-0" />
          <span className="min-w-0 break-words">Services &amp; Add-ons</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-0">
        <Accordion type="multiple" className="w-full">
          {row(
            "box",
            <Box className="h-4 w-4 shrink-0" />,
            "Box My Bike",
            <>
              {isBoxMyBike ? (
                <Badge className="bg-primary hover:bg-primary">On</Badge>
              ) : (
                <Badge variant="outline">Not set</Badge>
              )}
              {isBoxMyBike && boxStatus && (
                <Badge variant="secondary">
                  {BOX_MY_BIKE_STATUS_LABELS[boxStatus] || boxStatus}
                </Badge>
              )}
            </>,
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                {isBoxMyBike
                  ? "This order is in the Box My Bike pipeline and appears on the Box My Bike page. Delivery goes to our depot, so the buyer below receives the updates."
                  : "Convert this order so the bike is packed by us and handed to a third-party courier."}
              </p>
              {isBoxMyBike && <BoxBuyerDetails order={order} onRefresh={refresh} />}
              <BoxMyBikeConversion order={order} onRefresh={refresh} />
            </div>
          )}

          {row(
            "inspection",
            <Wrench className="h-4 w-4 shrink-0" />,
            "Workshop inspection",
            <>
              {order.needsInspection ? (
                <Badge variant="inspection">{order.inspectionType === 'inspection_only' ? 'Inspection only' : 'Inspection and service'}</Badge>
              ) : (
                <Badge variant="outline">Not set</Badge>
              )}
              {order.needsInspection && inspectionStatus && (
                <Badge variant="secondary">{inspectionStatus.replace(/_/g, " ")}</Badge>
              )}
            </>,
            <InspectServiceSection order={order} onRefresh={onRefresh} />
          )}

          {row(
            "ni",
            <Ship className="h-4 w-4 shrink-0" />,
            ferryRegionOf(order) === "isle_of_man" ? "Isle of Man" : "Northern Ireland",
            <>
              {isNI ? (
                <Badge className="bg-emerald-600 hover:bg-emerald-600">
                  {niDirection === "inbound" ? "Inbound" : "Outbound"}
                </Badge>
              ) : (
                <Badge variant="outline">Not set</Badge>
              )}
              {isNI && foamStatus && (
                <Badge variant="secondary">{FOAM_STATUS_LABELS[foamStatus] || foamStatus}</Badge>
              )}
            </>,
            <NorthernIrelandEditor order={order} onUpdate={refresh} bare />
          )}

          {row(
            "guaranteed",
            <CalendarCheck className="h-4 w-4 shrink-0" />,
            "Guaranteed delivery date",
            guaranteed ? (
              <Badge className="bg-green-600 hover:bg-green-600 text-white">Guaranteed</Badge>
            ) : (
              <Badge variant="outline">Not set</Badge>
            ),
            <GuaranteedDeliveryCard order={order} onUpdate={refresh} bare />
          )}

          {row(
            "big-bike-rate",
            <Receipt className="h-4 w-4 shrink-0" />,
            "Big-bike rate",
            bigBikeRate ? (
              <Badge className="bg-blue-600 hover:bg-blue-600 text-white">Big-bike rate</Badge>
            ) : (
              <Badge variant="outline">Standard rate</Badge>
            ),
            <LargeBikeRateToggle order={order} onUpdate={refresh} />
          )}
        </Accordion>
      </CardContent>
    </Card>
  );
};

export default OrderServicesPanel;
