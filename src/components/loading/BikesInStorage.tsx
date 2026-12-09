import { allocatedByLabel } from "@/lib/bayOverride";
import { useState } from "react";
import { isInspectionDoneForRouting } from "@/lib/inspectionRouting";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StorageAllocation } from "@/pages/LoadingUnloadingPage";
import { Order } from "@/types/order";
import { Package, MapPin, Truck, Edit, Clock, Printer, Image, Wrench, ChevronDown, X } from "lucide-react";
import { notify } from "@/lib/notify";
import { DamagePhotosButton } from "@/components/loading/DamageCheck";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { format, differenceInDays } from "date-fns";
import { toast } from "sonner";
import { getCompletedDriverName, getDriverAssignment, normaliseDriverName } from "@/utils/driverAssignmentUtils";
import { generateSingleOrderLabel } from "@/utils/labelUtils";

import { ChangeStorageLocationDialog } from "@/components/loading/ChangeStorageLocationDialog";
import { getOrderCollectionPhotos } from "@/utils/collectionPhotos";
import { STORAGE_SORT_OPTIONS, sortStorageGroups, type StorageSortKey } from "@/lib/storageSort";
import { cn } from "@/lib/utils";

// Collection images come from the pickup-leg proof-of-delivery photos
const getCollectionImages = (order: Order | undefined): string[] => getOrderCollectionPhotos(order);


interface BikesInStorageProps {
  bikesInStorage: { allocation: StorageAllocation; order: Order | undefined }[];
  onRemoveFromStorage: (allocationId: string) => void;
  onRemoveAllBikesFromOrder: (orderId: string) => void;
  onChangeLocation: (allocationId: string, newBay: string, newPosition: number) => void;
  onClearBayPosition: (allocationId: string) => void;
  isAdmin?: boolean;
}

export const BikesInStorage = ({ bikesInStorage, onRemoveFromStorage, onRemoveAllBikesFromOrder, onChangeLocation, onClearBayPosition, isAdmin = false }: BikesInStorageProps) => {
  const [editingAllocation, setEditingAllocation] = useState<StorageAllocation | null>(null);
  const [editingOrderAllocations, setEditingOrderAllocations] = useState<StorageAllocation[]>([]);
  const [imageDialogOrder, setImageDialogOrder] = useState<Order | null>(null);
  const [sortBy, setSortBy] = useState<StorageSortKey>("bay");

  const handleChangeLocation = (locations: { bay: string; position: number }[]) => {
    editingOrderAllocations.forEach((allocation, index) => {
      const next = locations[index];
      if (!next) return;
      onChangeLocation(allocation.id, next.bay, next.position);
    });

    toast.success(
      editingOrderAllocations.length > 1
        ? `Updated locations for all ${editingOrderAllocations.length} bikes`
        : "Location updated successfully"
    );

    setEditingAllocation(null);
    setEditingOrderAllocations([]);
  };


  const openEditDialog = (allocation: StorageAllocation) => {
    // Find all allocations for this order
    const orderAllocations = bikesInStorage
      .filter(({ allocation: a }) => a.orderId === allocation.orderId)
      .map(({ allocation }) => allocation)
      .sort((a, b) => {
        if (a.bay !== b.bay) return a.bay.localeCompare(b.bay);
        return a.position - b.position;
      });
    
    setEditingOrderAllocations(orderAllocations);
    setEditingAllocation(allocation);
  };


  const confirmClearBays = (orderAllocations: StorageAllocation[], customerName: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const bayList = orderAllocations
      .slice()
      .sort((a, b) => (a.bay !== b.bay ? a.bay.localeCompare(b.bay) : a.position - b.position))
      .map((a) => `Bay ${a.bay}${a.position}`)
      .join(", ");
    notify.confirm({
      title: orderAllocations.length > 1
        ? `Remove from ${bayList}?`
        : `Remove from Bay ${orderAllocations[0].bay}${orderAllocations[0].position}?`,
      description: `${customerName} — ${orderAllocations[0].bikeBrand} ${orderAllocations[0].bikeModel} will stay on the order but lose ${orderAllocations.length > 1 ? "these storage positions" : "this storage position"}, so it will need re-allocating before loading.`,
      confirmLabel: "Remove",
      destructive: true,
      onConfirm: () => orderAllocations.forEach((a) => onClearBayPosition(a.id)),
    });
  };

  const BayBadge = ({ allocation }: { allocation: StorageAllocation }) => (
    <Badge variant="secondary" className="font-mono text-xs">
      {allocation.bay}{allocation.position}
    </Badge>
  );

  if (bikesInStorage.length === 0) {
    return (
      <div className="text-center py-8 text-muted-foreground">
        <Package className="h-12 w-12 mx-auto mb-4 opacity-50" />
        <p>No bikes currently in storage</p>
      </div>
    );
  }

  // Group bikes by order to show multiple positions for multi-bike orders
  const groupedByOrder = bikesInStorage.reduce((acc, { allocation, order }) => {
    if (!acc[allocation.orderId]) {
      acc[allocation.orderId] = {
        order,
        allocations: []
      };
    }
    acc[allocation.orderId].allocations.push(allocation);
    return acc;
  }, {} as Record<string, { order: Order | undefined; allocations: StorageAllocation[] }>);

  // One row per order, carrying the fields the sort filter needs.
  const grouped = Object.entries(groupedByOrder).map(([orderId, { order, allocations }]) => {
    const first = allocations[0];
    const storedAt = allocations.reduce(
      (earliest, a) => (a.allocatedAt < earliest ? a.allocatedAt : earliest),
      first.allocatedAt
    );
    return {
      orderId,
      order,
      allocations,
      name: (first.customerName || order?.sender?.name || "").trim(),
      storedAt,
      bay: first.bay,
      position: first.position,
    };
  });

  const sortedOrders = sortStorageGroups(grouped, sortBy);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Sort bikes in storage">
        <span className="text-xs font-medium text-muted-foreground">Sort</span>
        {STORAGE_SORT_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={sortBy === option.value}
            onClick={() => setSortBy(option.value)}
            className={cn(
              "min-h-9 rounded-full border px-3 text-xs font-medium transition-colors",
              sortBy === option.value
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-muted text-muted-foreground hover:bg-accent hover:text-accent-foreground"
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
      {sortedOrders.map(({ orderId, order, allocations }) => {
        const isMultiBike = allocations.length > 1;
        const daysInStorage = differenceInDays(new Date(), allocations[0].allocatedAt);
        
        return (
          <Card key={orderId} className="p-2 sm:p-3">
            <CardContent className="space-y-3 p-0">
              <Collapsible defaultOpen={false} className="group/bike space-y-3">
                <CollapsibleTrigger className="w-full flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between text-left hover:bg-muted/40 rounded-sm p-1 -m-1">
                  <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-data-[state=closed]/bike:-rotate-90 sm:hidden" />
                <div className="flex items-center gap-2 flex-wrap">
                  {isMultiBike ? (
                    <div className="flex flex-wrap gap-1">
                      {allocations.map((allocation) => (
                        <BayBadge key={allocation.id} allocation={allocation} />
                      ))}
                    </div>
                  ) : (
                    <BayBadge allocation={allocations[0]} />
                  )}
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <h4 className="font-medium text-sm truncate">{allocations[0].customerName}</h4>
                    <p className="text-xs text-muted-foreground truncate">
                      {allocations[0].bikeBrand} {allocations[0].bikeModel}
                      {order?.trackingNumber && (
                        <>
                          {" • "}
                          <span className="font-mono">{order.trackingNumber}</span>
                        </>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground truncate">
                      By {allocatedByLabel(allocations[0])} · {format(allocations[0].allocatedAt, "d MMM HH:mm")}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1 flex-wrap">
                  <Badge
                    variant={daysInStorage > 7 ? "destructive" : daysInStorage > 3 ? "default" : "secondary"}
                    className="text-xs flex items-center gap-1"
                  >
                    <Clock className="h-3 w-3" />
                    {daysInStorage} {daysInStorage === 1 ? 'day' : 'days'}
                  </Badge>
                  {isMultiBike && (
                    <Badge variant="outline" className="text-xs">
                      {allocations.length} bikes
                    </Badge>
                  )}
                  <Badge 
                    variant={order?.status === 'delivery_scheduled' ? 'default' : 'outline'}
                    className="text-xs"
                  >
                    {order?.status || 'Unknown'}
                  </Badge>
                   {(() => {
                     // Find driver name from collection completion event
                     const collectionDriverName = getCompletedDriverName(order, 'pickup');
                     // Get delivery driver name from order column
                     const deliveryDriverName = normaliseDriverName(order.delivery_driver_name);
                    
                    return (
                      <div className="flex flex-wrap gap-1">
                        {collectionDriverName && (
                          <Badge variant="default" className="text-xs bg-blue-600 text-white">
                            Collected by {collectionDriverName}
                          </Badge>
                        )}
                        {deliveryDriverName && (
                          <Badge variant="default" className="text-xs bg-orange-600 text-white">
                            Load onto {deliveryDriverName} van
                          </Badge>
                        )}
                      </div>
                    );
                  })()}
                  {/* Inspection Status Badge */}
                  {order?.needsInspection && (() => {
                    const isComplete = isInspectionDoneForRouting(order.inspection_status);
                    return (
                      <Badge className={`text-xs flex items-center gap-1 ${
                        isComplete 
                          ? 'bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-300'
                          : 'bg-status-waiting/10 text-status-waiting dark:bg-status-waiting/20 dark:text-status-waiting'
                      }`}>
                        <Wrench className="h-3 w-3" />
                        {isComplete ? 'Inspection Done' : 'Inspection Pending'}
                      </Badge>
                    );
                  })()}
                </div>
                <button
                  type="button"
                  aria-label={`Remove from ${isMultiBike ? `bays ${allocations.map((a) => `${a.bay}${a.position}`).join(", ")}` : `bay ${allocations[0].bay}${allocations[0].position}`}`}
                  title="Remove from bay"
                  onClick={(e) => confirmClearBays(allocations, allocations[0].customerName, e)}
                  className="inline-flex items-center justify-center h-6 w-6 shrink-0 self-end sm:self-auto rounded-md text-muted-foreground hover:bg-destructive hover:text-destructive-foreground transition-colors"
                >
                  <X className="h-4 w-4" />
                </button>
              </CollapsibleTrigger>

              <CollapsibleContent>
                <div className="text-sm text-muted-foreground">
                <p className="font-medium">
                  {allocations[0].bikeBrand} {allocations[0].bikeModel}
                  {isAdmin && order?.bikeValue ? ` • £${order.bikeValue.toLocaleString()}` : ''}
                </p>
                {order && (
                  <>
                    <div className="flex items-center gap-1 text-xs mt-1">
                      <MapPin className="h-3 w-3" />
                      To: {order.receiver.address.city}, {order.receiver.address.zipCode}
                    </div>
                    <p className="text-xs mt-1">
                      Tracking: {order.trackingNumber}
                    </p>
                  </>
                )}
                <p className="text-xs mt-1">
                  Stored: {format(allocations[0].allocatedAt, 'MMM dd, yyyy HH:mm')}
                </p>
                <div className="flex flex-col gap-2 mt-3">
                  <DamagePhotosButton
                    orderId={orderId}
                    label={[order?.sender?.name, [order?.bikeBrand, order?.bikeModel].filter(Boolean).join(" "), order?.trackingNumber].filter(Boolean).join(" · ") || "Bike"}
                    className="h-9 text-xs min-h-[44px]"
                  />
                  <div className="flex flex-col sm:flex-row gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => openEditDialog(allocations[0])}
                      className="h-9 text-xs flex-1 min-h-[44px]"
                    >
                      <Edit className="h-3 w-3 sm:mr-1" />
                      <span className="hidden sm:inline ml-1">
                        {isMultiBike ? 'Manage Locations' : 'Change Location'}
                      </span>
                      <span className="sm:hidden ml-1">
                        {isMultiBike ? 'Manage' : 'Change'}
                      </span>
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => {
                        if (isMultiBike) {
                          onRemoveAllBikesFromOrder(orderId);
                        } else {
                          onRemoveFromStorage(allocations[0].id);
                        }
                      }}
                      className="h-9 text-xs flex-1 min-h-[44px] bg-green-600 hover:bg-green-700 text-white"
                    >
                      <Truck className="h-3 w-3 sm:mr-1" />
                      <span className="hidden sm:inline ml-1">
                        {isMultiBike ? `Load All ${allocations.length}` : 'Load onto Van'}
                      </span>
                      <span className="sm:hidden ml-1">
                        Load {isMultiBike ? `All ${allocations.length}` : ''}
                      </span>
                    </Button>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => order && generateSingleOrderLabel(order)}
                      disabled={!order}
                      className="h-9 text-xs flex-1 min-h-[44px] border-blue-500 text-blue-600 hover:bg-blue-50"
                    >
                      <Printer className="h-3 w-3 sm:mr-1" />
                      <span className="ml-1">Print Label</span>
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => order && setImageDialogOrder(order)}
                      disabled={!order || getCollectionImages(order).length === 0}
                      className="h-9 text-xs flex-1 min-h-[44px]"
                    >
                      <Image className="h-3 w-3 sm:mr-1" />
                      <span className="ml-1">See Image</span>
                    </Button>
                  </div>
                </div>
                </div>
              </CollapsibleContent>
              </Collapsible>
            </CardContent>
          </Card>
        );
      })}
      
      {/* Change Location Dialog */}
      <ChangeStorageLocationDialog
        open={!!editingAllocation}
        onOpenChange={(open) => {
          if (!open) {
            setEditingAllocation(null);
            setEditingOrderAllocations([]);
          }
        }}
        subtitle={
          editingAllocation
            ? `Order: ${editingAllocation.customerName} - ${editingAllocation.bikeBrand} ${editingAllocation.bikeModel}`
            : undefined
        }
        initialLocations={editingOrderAllocations.map((a) => ({ bay: a.bay, position: a.position }))}
        onSave={handleChangeLocation}
      />

      {/* Collection Images Dialog */}
      <Dialog open={!!imageDialogOrder} onOpenChange={(open) => !open && setImageDialogOrder(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              Collection Photos - {imageDialogOrder?.sender?.name || 'Unknown'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {imageDialogOrder && getCollectionImages(imageDialogOrder).length > 0 ? (
              <div className="grid gap-4">
                {getCollectionImages(imageDialogOrder).map((url, index) => (
                  <div key={index} className="rounded-lg overflow-hidden border">
                    <img 
                      src={url} 
                      alt={`Collection photo ${index + 1}`} 
                      className="w-full h-auto object-contain max-h-[400px]"
                    />
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-8 text-muted-foreground">
                <Image className="h-12 w-12 mx-auto mb-4 opacity-50" />
                <p>No collection images available yet</p>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};