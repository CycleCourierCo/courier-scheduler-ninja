import { CardListSkeleton } from "@/components/ui/table-states";
import { ferryStageLabel, ferryRefLabel, localiseFerryText } from "@/utils/northernIreland";
import React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, Ship, ExternalLink, CheckCircle, Pencil, CalendarDays } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import {
  NiInboundStatus,
  NI_INBOUND_STATUS_LABELS,
  NI_INBOUND_STATUS_ORDER,
} from "@/types/order";
import { ferryPartnerFor } from "@/constants/depot";
import { ferryRegionOf } from "@/utils/northernIreland";
import { sendOrderUpdateEmail } from "@/lib/sendOrderUpdateEmail";
import OrderSearchBar from "@/components/boxmybike/OrderSearchBar";
import { filterOrdersBySearch } from "@/utils/orderSearch";
import { toPublicFileUrl } from "@/lib/publicFileUrl";
import { useAuth } from "@/contexts/AuthContext";
import StageDateTimeDialog, { formatStageDate } from "@/components/boxmybike/StageDateTimeDialog";
import CollectionDayDialog, { formatCollectionDay, toDayValue } from "@/components/boxmybike/CollectionDayDialog";

interface InboundOrder {
  id: string;
  tracking_number: string | null;
  status: string;
  ni_inbound_status: NiInboundStatus | null;
  sender: any;
  receiver: any;
  bike_brand: string | null;
  bike_model: string | null;
  bike_quantity: number | null;
  user_id: string;
  created_at: string;
  ni_partner_label_url: string | null;
  ni_partner_label_uploaded_at: string | null;
  ni_bfs_number: string | null;
  ni_inbound_collected_at: string | null;
  ni_inbound_ferry_crossed_at: string | null;
  ni_inbound_received_at: string | null;
  /** Collection day(s) the NI customer confirmed. */
  pickup_date: string[] | string | null;
}

function inboundTimestampColumn(s: NiInboundStatus): string | null {
  switch (s) {
    case "awaiting_ni_collection":
      return null;
    case "collected_in_ni":
      return "ni_inbound_collected_at";
    case "crossed_ferry":
      return "ni_inbound_ferry_crossed_at";
    case "collected_from_partner":
      return "ni_inbound_received_at";
    default:
      return null;
  }
}

function nextInboundStage(s: NiInboundStatus | null): NiInboundStatus | null {
  if (!s) return NI_INBOUND_STATUS_ORDER[0];
  const i = NI_INBOUND_STATUS_ORDER.indexOf(s);
  if (i < 0 || i === NI_INBOUND_STATUS_ORDER.length - 1) return null;
  return NI_INBOUND_STATUS_ORDER[i + 1];
}
function prevInboundStage(s: NiInboundStatus | null): NiInboundStatus | null {
  if (!s) return null;
  const i = NI_INBOUND_STATUS_ORDER.indexOf(s);
  if (i <= 0) return null;
  return NI_INBOUND_STATUS_ORDER[i - 1];
}

const InboundNiSection: React.FC<{ isStaff: boolean; region?: "all" | "northern_ireland" | "isle_of_man" }> = ({ isStaff, region = "all" }) => {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [activeTab, setActiveTab] = React.useState<NiInboundStatus>("awaiting_ni_collection");
  const [search, setSearch] = React.useState("");
  const [pendingStage, setPendingStage] = React.useState<{
    order: InboundOrder;
    stage: NiInboundStatus;
  } | null>(null);
  const [editing, setEditing] = React.useState<{
    order: InboundOrder;
    column: string;
    current: string | null;
    label: string;
  } | null>(null);
  const [dayEditing, setDayEditing] = React.useState<InboundOrder | null>(null);


  const { data: orders = [], isLoading } = useQuery({
    queryKey: ["inbound-ni-orders", region],
    queryFn: async () => {
      let q = supabase
        .from("orders")
        .select(
          "id, tracking_number, status, ni_inbound_status, sender, receiver, bike_brand, bike_model, bike_quantity, user_id, created_at, ni_partner_label_url, ni_partner_label_uploaded_at, ni_bfs_number, ni_inbound_collected_at, ni_inbound_ferry_crossed_at, ni_inbound_received_at, pickup_date"
        )
        .eq("is_northern_ireland", true)
        .eq("ni_direction", "inbound")
        .neq("status", "cancelled")
        .order("created_at", { ascending: false });
      if (region !== "all") q = q.eq("ferry_region", region);
      const { data, error } = await q;
      if (error) throw error;
      return (data || []) as InboundOrder[];
    },
    enabled: isStaff,
  });

  const updateStage = useMutation({
    mutationFn: async ({
      id,
      newStage,
      occurredAt,
      notify,
    }: {
      id: string;
      newStage: NiInboundStatus;
      occurredAt?: string;
      notify?: boolean;
    }) => {
      const patch: any = {
        ni_inbound_status: newStage,
        updated_at: new Date().toISOString(),
      };
      const col = inboundTimestampColumn(newStage);
      if (col) patch[col] = occurredAt || new Date().toISOString();
      // When the ferry partner has handed it to us, the bike is back in our
      // network and can follow the normal mainland lifecycle.
      if (newStage === "collected_from_partner") {
        patch.status = "awaiting_depot";
      }
      const { error } = await supabase.from("orders").update(patch).eq("id", id);
      if (error) throw error;
      // Forward moves tell the customer where their bike is, right away.
      if (notify) await sendOrderUpdateEmail(id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["inbound-ni-orders"] });
      toast.success("Inbound ferry stage updated");
    },
    onError: (e: any) => toast.error(e?.message || "Failed to update stage"),
  });


  const updateStageTime = useMutation({
    mutationFn: async ({
      id,
      column,
      occurredAt,
    }: {
      id: string;
      column: string;
      occurredAt: string;
    }) => {
      const { error } = await supabase
        .from("orders")
        .update({ [column]: occurredAt, updated_at: new Date().toISOString() } as any)
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["inbound-ni-orders"] });
      toast.success("Date and time updated");
    },
    onError: (e: any) => toast.error(e?.message || "Failed to update date and time"),
  });

  // Staff can set the Northern Ireland collection day themselves, or change one
  // the customer picked. Either way the ferry partner is emailed with the new day.
  const setCollectionDay = useMutation({
    mutationFn: async ({
      id,
      day,
      hadDay,
    }: {
      id: string;
      day: string;
      hadDay: boolean;
    }) => {
      const { error } = await supabase
        .from("orders")
        .update({ pickup_date: [day], updated_at: new Date().toISOString() } as any)
        .eq("id", id);
      if (error) throw error;
      const { error: mailError } = await supabase.functions.invoke(
        "send-ferry-partner-notification",
        { body: { orderId: id, force: true, updated: hadDay } }
      );
      if (mailError) throw new Error("Day saved, but the partner email could not be sent");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["inbound-ni-orders"] });
      toast.success("Collection day saved and emailed to City Air Express");
    },
    onError: (e: any) => toast.error(e?.message || "Failed to save the collection day"),
  });


  const filtered = React.useMemo(
    () => filterOrdersBySearch(orders, search),
    [orders, search]
  );

  const grouped = React.useMemo(() => {
    const map: Record<NiInboundStatus, InboundOrder[]> = {
      awaiting_ni_collection: [],
      collected_in_ni: [],
      crossed_ferry: [],
      collected_from_partner: [],
    };
    for (const o of filtered) {
      const stage = o.ni_inbound_status || "awaiting_ni_collection";
      map[stage as NiInboundStatus].push(o);
    }
    return map;
  }, [filtered]);

  if (!isStaff) {
    return (
      <div className="text-sm text-muted-foreground py-8 text-center">
        Inbound ferry (NI / Isle of Man) tracking is only available to staff.
      </div>
    );
  }

  if (isLoading) {
    return <CardListSkeleton rows={3} label="Loading" />;
  }

  return (
    <div className="space-y-4">
      <OrderSearchBar value={search} onChange={setSearch} />
      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as NiInboundStatus)}
      >
        <TabsList className="flex flex-wrap h-auto">
          {NI_INBOUND_STATUS_ORDER.map((s) => (
            <TabsTrigger key={s} value={s} className="text-xs sm:text-sm">
              {ferryStageLabel(region, NI_INBOUND_STATUS_LABELS[s])}{" "}
              <Badge variant="outline" className="ml-2">
                {grouped[s].length}
              </Badge>
            </TabsTrigger>
          ))}
        </TabsList>
        {NI_INBOUND_STATUS_ORDER.map((s) => (
          <TabsContent key={s} value={s} className="mt-4">
            {grouped[s].length === 0 ? (
              <div className="text-sm text-muted-foreground py-8 text-center">
                {search.trim()
                  ? "No orders match your search."
                  : "No inbound NI or Isle of Man orders in this stage."}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {grouped[s].map((order) => (
                  <InboundCard
                    key={order.id}
                    order={order}
                    onAdvance={() => {
                      const next = nextInboundStage(order.ni_inbound_status);
                      if (next) setPendingStage({ order, stage: next });
                    }}
                    onBack={() =>
                      updateStage.mutate({
                        id: order.id,
                        newStage: prevInboundStage(order.ni_inbound_status) as NiInboundStatus,
                      })
                    }
                    onEditTime={(column, current, label) =>
                      setEditing({ order, column, current, label })
                    }
                    onEditDay={() => setDayEditing(order)}
                    disabled={updateStage.isPending}
                  />
                ))}
              </div>
            )}
          </TabsContent>
        ))}
      </Tabs>

      <StageDateTimeDialog
        open={!!pendingStage}
        onOpenChange={(o) => !o && setPendingStage(null)}
        title={
          pendingStage
            ? `Mark as “${ferryStageLabel(region, NI_INBOUND_STATUS_LABELS[pendingStage.stage])}”`
            : ""
        }
        description="When did this step actually happen? This is what the customer sees on tracking."
        confirmLabel="Update stage"
        saving={updateStage.isPending}
        onConfirm={(iso) => {
          if (!pendingStage) return;
          updateStage.mutate(
            { id: pendingStage.order.id, newStage: pendingStage.stage, occurredAt: iso, notify: true },
            { onSuccess: () => setPendingStage(null) }
          );
        }}
      />

      <StageDateTimeDialog
        open={!!editing}
        onOpenChange={(o) => !o && setEditing(null)}
        title={editing ? `Edit “${editing.label}” date` : ""}
        initial={editing?.current || null}
        confirmLabel="Save date"
        saving={updateStageTime.isPending}
        onConfirm={(iso) => {
          if (!editing) return;
          updateStageTime.mutate(
            { id: editing.order.id, column: editing.column, occurredAt: iso },
            { onSuccess: () => setEditing(null) }
          );
        }}
      />

      <CollectionDayDialog
        open={!!dayEditing}
        onOpenChange={(o) => !o && setDayEditing(null)}
        initial={dayEditing?.pickup_date || null}
        ferryRegion={dayEditing ? ferryRegionOf(dayEditing) : null}
        saving={setCollectionDay.isPending}
        onConfirm={(day) => {
          if (!dayEditing) return;
          setCollectionDay.mutate(
            {
              id: dayEditing.id,
              day,
              hadDay: Boolean(toDayValue(dayEditing.pickup_date)),
            },
            { onSuccess: () => setDayEditing(null) }
          );
        }}
      />
    </div>
  );
};

const InboundCard: React.FC<{
  order: InboundOrder;
  onAdvance: () => void;
  onBack: () => void;
  onEditTime: (column: string, current: string | null, label: string) => void;
  onEditDay: () => void;
  disabled: boolean;
}> = ({ order, onAdvance, onBack, onEditTime, onEditDay, disabled }) => {
  const [signedLabel, setSignedLabel] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!order.ni_partner_label_url) {
      setSignedLabel(null);
      return;
    }
    let cancelled = false;
    Promise.resolve(
      supabase.storage
        .from("foam-my-bike-labels")
        .createSignedUrl(order.ni_partner_label_url, 60 * 30)
    ).then(({ data, error }) => {
      if (cancelled) return;
      setSignedLabel(error ? null : toPublicFileUrl(data?.signedUrl || null));
    });
    return () => {
      cancelled = true;
    };
  }, [order.ni_partner_label_url]);

  const niParty = order.sender;
  const address = [niParty?.address?.street, niParty?.address?.city, niParty?.address?.zipCode]
    .filter(Boolean)
    .join(", ");

  const canAdvance = Boolean(nextInboundStage(order.ni_inbound_status));
  const canBack = Boolean(prevInboundStage(order.ni_inbound_status));

  // The collection day — chosen by the NI customer or set by staff.
  const collectionDay = formatCollectionDay(order.pickup_date);

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-base">
            {order.tracking_number || "No tracking number"}
          </CardTitle>
          <Badge variant="outline" className="shrink-0">
            {localiseFerryText(order, NI_INBOUND_STATUS_LABELS[order.ni_inbound_status || "awaiting_ni_collection"])}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div>
          <p className="font-medium">{order.bike_brand || ""} {order.bike_model || "Bike"}</p>
          <p className="text-muted-foreground">Quantity: {order.bike_quantity || 1}</p>
        </div>
        <p className="flex flex-wrap items-center gap-1">
          <CalendarDays className="h-3.5 w-3.5 text-muted-foreground" />
          <span className="font-medium">Collection day:</span>{" "}
          {collectionDay ? (
            <span>{collectionDay}</span>
          ) : (
            <span className="text-muted-foreground">No date yet</span>
          )}
          <Button
            variant="ghost"
            size="sm"
            className="h-6 px-2 text-xs"
            disabled={disabled}
            onClick={onEditDay}
          >
            <Pencil className="h-3 w-3 mr-1" /> {collectionDay ? "Change" : "Set"}
          </Button>
        </p>
        <div className="rounded border bg-muted/30 p-3 space-y-1">
          <p className="font-medium flex items-center gap-1">
            <Ship className="h-3.5 w-3.5" /> {ferryRegionOf(order) === "isle_of_man" ? "IoM" : "NI"} collection point
          </p>
          <p>{niParty?.name || "—"}</p>
          <p className="text-muted-foreground">{address || "—"}</p>
        </div>
        {true && (
          <p className="text-muted-foreground">
            <strong>{ferryRefLabel(order)}:</strong> {order.ni_bfs_number || "not added yet"}
          </p>
        )}
        {order.ni_partner_label_url && (
          <div className="text-xs flex items-center gap-2">
            <CheckCircle className="h-3.5 w-3.5 text-emerald-600" />
            <span className="text-muted-foreground">
              Label uploaded{" "}
              {order.ni_partner_label_uploaded_at
                ? new Date(order.ni_partner_label_uploaded_at).toLocaleString("en-GB")
                : ""}
            </span>
            {signedLabel && (
              <a
                href={signedLabel}
                target="_blank"
                rel="noreferrer"
                className="text-primary underline inline-flex items-center gap-1"
              >
                <ExternalLink className="h-3 w-3" /> View
              </a>
            )}
          </div>
        )}
        {(
          [
            ["ni_inbound_collected_at", order.ni_inbound_collected_at, ferryRegionOf(order) === "isle_of_man" ? "Collected in Isle of Man" : "Collected in Northern Ireland"],
            ["ni_inbound_ferry_crossed_at", order.ni_inbound_ferry_crossed_at, "Crossed the ferry"],
            ["ni_inbound_received_at", order.ni_inbound_received_at, "Collected from partner"],
          ] as Array<[string, string | null, string]>
        )
          .filter(([, value]) => Boolean(value))
          .map(([column, value, label]) => (
            <div key={column} className="text-xs flex flex-wrap items-center gap-2">
              <span className="text-muted-foreground">
                {label}: {formatStageDate(value)}
              </span>
              <Button
                variant="ghost"
                size="sm"
                className="h-6 px-2 text-xs"
                disabled={disabled}
                onClick={() => onEditTime(column, value, label)}
              >
                <Pencil className="h-3 w-3 mr-1" /> Edit
              </Button>
            </div>
          ))}
        <div className="flex flex-wrap gap-2 pt-2">
          <Button
            variant="outline"
            size="sm"
            disabled={disabled || !canBack}
            onClick={onBack}
          >
            <ChevronLeft className="h-4 w-4 mr-1" /> Back
          </Button>
          <Button
            size="sm"
            disabled={disabled || !canAdvance}
            onClick={onAdvance}
          >
            {order.ni_inbound_status === "crossed_ferry"
              ? "Collected from partner"
              : "Advance"}
            <ChevronRight className="h-4 w-4 ml-1" />
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Handover at {ferryPartnerFor(ferryRegionOf(order)).name} — {ferryPartnerFor(ferryRegionOf(order)).formatted}
        </p>
      </CardContent>
    </Card>
  );
};

export default InboundNiSection;
