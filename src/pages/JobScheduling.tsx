import React, { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { isInspectionDoneForRouting } from "@/lib/inspectionRouting";
import { useSearchParams } from "react-router-dom";
import Layout from "@/components/Layout";
import { useQuery } from "@tanstack/react-query";
import DashboardHeader from "@/components/DashboardHeader";
import { supabase } from "@/integrations/supabase/client";
import { ContactInfo, Address, OrderStatus } from "@/types/order";
import ClusterMap from "@/components/scheduling/ClusterMap";
import JobAgeHeatMap from "@/components/scheduling/JobAgeHeatMap";
import ViableJobsHeatMap from "@/components/scheduling/ViableJobsHeatMap";
import DriverHoursMileagePanel from "@/components/scheduling/DriverHoursMileagePanel";

import RouteBuilder, { MapJobCommand } from "@/components/scheduling/RouteBuilder";
import BusinessPlannerPanel from "@/components/scheduling/BusinessPlannerPanel";
import { useSchedulingBusinessContext } from "@/hooks/useSchedulingBusinessContext";
import { viableBusinessJobs } from "@/lib/businessJobs";
import GenerateRoutesDialog from "@/components/scheduling/generate/GenerateRoutesDialog";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Cluster } from "@/services/clusteringService";
import { format } from "date-fns";
import { toast } from "sonner";

export type JobTypeFilter = 'all' | 'collection' | 'delivery';
export type MapView = 'clusters' | 'age' | 'viable';

export interface OrderData {
  id: string;
  user_id: string;
  status: OrderStatus;
  tracking_number: string;
  bike_brand: string | null;
  bike_model: string | null;
  bike_quantity: number | null;
  bike_type?: string | null;
  bikes?: any[] | null;

  created_at: string;
  sender: ContactInfo & { address: Address };
  receiver: ContactInfo & { address: Address };
  scheduled_pickup_date: string | null;
  scheduled_delivery_date: string | null;
  pickup_date: string[] | null;
  delivery_date: string[] | null;
  collection_confirmation_sent_at: string | null;
  order_collected: boolean | null;
  order_delivered: boolean | null;
  needs_inspection: boolean | null;
  inspection_status: 'pending' | 'inspected' | 'issues_found' | 'in_repair' | 'repaired' | null;
  shipday_pickup_id: string | null;
  shipday_delivery_id: string | null;
  delivery_instructions: string | null;
  sender_notes: string | null;
  receiver_notes: string | null;
  is_box_my_bike: boolean | null;
  ni_direction?: string | null;
  ni_inbound_status?: string | null;
  ni_inbound_ferry_crossed_at?: string | null;
}

export type ShipdayVerificationResults = Record<string, boolean>;
export type ShipdayPickupAddresses = Record<string, string>;

const JobScheduling = () => {
  const [searchParams] = useSearchParams();
  const [showClusters, setShowClusters] = useState(true);
  const [mapView, setMapView] = useState<MapView>('clusters');
  const [heatMapDate, setHeatMapDate] = useState<Date>(new Date());
  const [clusters, setClusters] = useState<Cluster[]>([]);
  const [shipdayVerification, setShipdayVerification] = useState<ShipdayVerificationResults>({});
  const [shipdayPickupAddresses, setShipdayPickupAddresses] = useState<ShipdayPickupAddresses>({});
  const [shipdayExpectedDates, setShipdayExpectedDates] = useState<Record<string, string>>({});
  const [isVerifyingShipday, setIsVerifyingShipday] = useState(false);
  const shipdayVerificationRun = useRef(0);
  const [routeJobKeys, setRouteJobKeys] = useState<Set<string>>(new Set());
  const [mapJobCommand, setMapJobCommand] = useState<MapJobCommand | null>(null);
  const [selectedBusinessId, setSelectedBusinessId] = useState<string | null>(null);
  const businessContext = useSchedulingBusinessContext();
  const handleRouteJobsChange = useCallback((jobs: { orderId: string; type: string }[]) => {
    setRouteJobKeys(new Set(jobs.map(j => `${j.orderId}-${j.type}`)));
  }, []);
  
  
  // Lifted filter state from RouteBuilder
  const [filterDate, setFilterDate] = useState<Date | undefined>(undefined);
  const [showCollectedOnly, setShowCollectedOnly] = useState(false);
  const [showCollectionToday, setShowCollectionToday] = useState(false);
  const [showExpiredDatesOnly, setShowExpiredDatesOnly] = useState(false);
  const [showInspectedOnly, setShowInspectedOnly] = useState(false);
  const [jobTypeFilter, setJobTypeFilter] = useState<JobTypeFilter>('all');
  
  // Initial jobs from URL parameters
  const [initialJobs, setInitialJobs] = useState<{ orderId: string; type: 'pickup' | 'delivery' }[]>([]);
  
  // Parse URL parameters on mount
  useEffect(() => {
    const jobsParam = searchParams.get('jobs');
    const dateParam = searchParams.get('date');
    
    if (jobsParam) {
      const jobs = jobsParam.split(',').map(j => {
        const [orderId, type] = j.split(':');
        return { orderId, type: type as 'pickup' | 'delivery' };
      }).filter(j => j.orderId && (j.type === 'pickup' || j.type === 'delivery'));
      setInitialJobs(jobs);
    }
    
    if (dateParam) {
      const parsedDate = new Date(dateParam);
      if (!isNaN(parsedDate.getTime())) {
        setFilterDate(parsedDate);
      }
    }
  }, [searchParams]);
  
  // Keep the viable-jobs date in step with the route filter date
  useEffect(() => {
    if (filterDate) setHeatMapDate(filterDate);
  }, [filterDate]);

  const { data: orders, isLoading } = useQuery({
    queryKey: ['scheduling-orders'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('orders')
        .select('*, bicycle_inspections(status)')
        .not('status', 'in', '(cancelled,delivered)')
        .order('created_at', { ascending: false });
      
      if (error) throw error;
      
      return data.map(order => ({
        ...order,
        sender: order.sender as ContactInfo & { address: Address },
        receiver: order.receiver as ContactInfo & { address: Address },
        status: order.status as OrderStatus,
        inspection_status: (order.bicycle_inspections as { status: string }[] | null)?.[0]?.status || null
      })) as OrderData[];
    },
    staleTime: 60 * 1000,
  });

  // Shipday verification
  const verifyShipdayIds = useCallback(async (idsToVerify: string[]) => {
    const shipdayIds = [...new Set(idsToVerify.filter(Boolean))];
    const runId = shipdayVerificationRun.current + 1;
    shipdayVerificationRun.current = runId;

    if (shipdayIds.length === 0) return;

    setIsVerifyingShipday(true);
    try {
      const batchSize = 200;

      for (let start = 0; start < shipdayIds.length; start += batchSize) {
        const batch = shipdayIds.slice(start, start + batchSize);
        const { data, error } = await supabase.functions.invoke('verify-shipday-orders', {
          body: { shipdayIds: batch }
        });

        if (error) throw error;
        if (shipdayVerificationRun.current !== runId) return;

        // Merge so earlier results (e.g. route jobs) aren't wiped by later checks
        setShipdayVerification(prev => ({ ...prev, ...(data.results || {}) }));
        setShipdayPickupAddresses(prev => ({ ...prev, ...(data.pickupAddresses || {}) }));
        setShipdayExpectedDates(prev => ({ ...prev, ...(data.expectedDates || {}) }));
      }
    } catch (err) {
      console.error('Error verifying Shipday orders:', err);
      toast.error('Failed to verify Shipday orders');
    } finally {
      if (shipdayVerificationRun.current === runId) setIsVerifyingShipday(false);
    }
  }, []);

  const verifyShipdayOrders = useCallback((ordersToVerify: OrderData[]) => {
    const shipdayIds = ordersToVerify.flatMap(order =>
      [order.shipday_pickup_id, order.shipday_delivery_id].filter((id): id is string => Boolean(id))
    );
    return verifyShipdayIds(shipdayIds);
  }, [verifyShipdayIds]);
  // This ensures both ClusterMap and RouteBuilder show the same filtered data
  const filteredOrdersForMap = useMemo(() => {
    if (!orders) return [];
    
    const targetDate = filterDate || new Date();
    const targetDateStr = format(targetDate, 'yyyy-MM-dd');
    const todayStr = format(new Date(), 'yyyy-MM-dd');
    const allDatesExpired = (dates: string[] | null | undefined) => {
      if (!dates || dates.length === 0) return false;
      return dates.every(d => format(new Date(d), 'yyyy-MM-dd') < todayStr);
    };
    
    return orders.filter(order => {
      const pickupDates = order.pickup_date as string[] | null;
      const deliveryDates = order.delivery_date as string[] | null;
      const isCollected = order.order_collected === true;
      const needsInspection = order.needs_inspection === true;
      const isInspectionComplete = isInspectionDoneForRouting(order.inspection_status);
      // Inspected-only only suppresses DELIVERIES for orders that actually need inspection
      // and haven't completed it. Pickups are unaffected.
      const passesInspected = !showInspectedOnly || !needsInspection || isInspectionComplete;

      const pickupPassesDateFilter = !filterDate ||
        !pickupDates ||
        pickupDates.length === 0 ||
        pickupDates.some(date => format(new Date(date), 'yyyy-MM-dd') === targetDateStr);
      const pickupBaseVisible = pickupPassesDateFilter;
      const pickupExpiredVisible = showExpiredDatesOnly && allDatesExpired(pickupDates);
      const pickupVisibleByDate = pickupBaseVisible || pickupExpiredVisible;

      const deliveryPassesDateFilter = !filterDate ||
        !deliveryDates ||
        deliveryDates.length === 0 ||
        deliveryDates.some(date => format(new Date(date), 'yyyy-MM-dd') === targetDateStr);
      const deliveryBaseVisible = deliveryPassesDateFilter;
      const deliveryExpiredVisible = showExpiredDatesOnly && allDatesExpired(deliveryDates);
      const deliveryVisibleByDate = deliveryBaseVisible || deliveryExpiredVisible;

      const hasUnscheduledPickup = !order.scheduled_pickup_date;
      // Box My Bike orders never have a delivery leg — 3rd party collects from depot
      const hasUnscheduledDelivery = !order.scheduled_delivery_date && !order.is_box_my_bike;
      const hasValidPickup = hasUnscheduledPickup && pickupVisibleByDate;

      // "Collecting before delivery date" filter: deliveries only appear if the order
      // is already collected OR has a pickup date strictly before the target date.
      if (showCollectionToday) {
        const collectedBeforeTarget = isCollected || (
          !!pickupDates && pickupDates.some(date =>
            format(new Date(date), 'yyyy-MM-dd') < targetDateStr
          )
        );
        const hasValidDelivery = hasUnscheduledDelivery
          && deliveryVisibleByDate
          && collectedBeforeTarget
          && passesInspected;
        const showPickup = jobTypeFilter !== 'delivery';
        const showDelivery = jobTypeFilter !== 'collection';
        return (showPickup && hasValidPickup) || (showDelivery && hasValidDelivery);
      }

      const deliveryPassesCollectedFilter = !showCollectedOnly || isCollected;
      const hasValidDelivery = hasUnscheduledDelivery
        && deliveryVisibleByDate
        && deliveryPassesCollectedFilter
        && passesInspected;

      const showPickup = jobTypeFilter !== 'delivery';
      const showDelivery = jobTypeFilter !== 'collection';
      return (showPickup && hasValidPickup) || (showDelivery && hasValidDelivery);
    });

  }, [orders, filterDate, showCollectedOnly, showCollectionToday, showExpiredDatesOnly, showInspectedOnly, jobTypeFilter]);

  // Jobs of the business being planned, picked out on the map
  const highlightJobKeys = useMemo(() => {
    if (!selectedBusinessId || !orders) return undefined;
    return new Set(
      viableBusinessJobs(orders.filter(o => o.user_id === selectedBusinessId), businessContext.businesses, { heldOrderIds: businessContext.heldOrderIds })
        .map(j => j.key)
    );
  }, [selectedBusinessId, orders, businessContext.businesses, businessContext.heldOrderIds]);

  return (
    <Layout>
      <div className="office-density container py-6">
        <DashboardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h1>Job scheduling</h1>
              <p className="text-muted-foreground">
                Review viable work, route urgency and operational capacity.
              </p>
            </div>
            <GenerateRoutesDialog />
          </div>
        </DashboardHeader>

        {isLoading ? (
          <div className="flex items-center justify-center h-64">
            <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-primary"></div>
          </div>
        ) : (
          <>
            {/* Filter row */}
            <div className="mb-4 flex flex-col gap-3 border-y bg-card px-3 py-3 sm:flex-row sm:items-center sm:gap-6">
              <div className="flex items-center gap-2">
                <Label className="text-sm text-muted-foreground">Map:</Label>
                <ToggleGroup
                  type="single"
                  value={mapView}
                  onValueChange={(v) => v && setMapView(v as MapView)}
                  variant="outline"
                  size="sm"
                >
                  <ToggleGroupItem value="clusters">Clusters</ToggleGroupItem>
                  <ToggleGroupItem value="age">Job age</ToggleGroupItem>
                  <ToggleGroupItem value="viable">Viable on date</ToggleGroupItem>
                </ToggleGroup>
              </div>
              {mapView === 'clusters' && (
                <div className="flex items-center space-x-2">
                  <Switch
                    id="cluster-mode"
                    checked={showClusters}
                    onCheckedChange={setShowClusters}
                  />
                  <Label htmlFor="cluster-mode">
                    Show K-means Clusters
                  </Label>
                </div>
              )}
              <div className="flex items-center gap-2">
                <Label className="text-sm text-muted-foreground">Show:</Label>
                <ToggleGroup
                  type="single"
                  value={jobTypeFilter}
                  onValueChange={(v) => v && setJobTypeFilter(v as JobTypeFilter)}
                  variant="outline"
                  size="sm"
                >
                  <ToggleGroupItem value="all">All</ToggleGroupItem>
                  <ToggleGroupItem value="collection">Collections</ToggleGroupItem>
                  <ToggleGroupItem value="delivery">Deliveries</ToggleGroupItem>
                </ToggleGroup>
              </div>
            </div>
            
            <div className="mb-8">
              {mapView === 'clusters' && (
                <ClusterMap 
                  orders={filteredOrdersForMap} 
                  showClusters={showClusters}
                  jobTypeFilter={jobTypeFilter}
                  onClusterChange={setClusters}
                  routeJobKeys={routeJobKeys}
                  highlightJobKeys={highlightJobKeys}
                  onAddJobs={(jobs) => setMapJobCommand({ id: Date.now(), action: 'add', jobs })}
                  onRemoveJobs={(jobs) => setMapJobCommand({ id: Date.now(), action: 'remove', jobs })}
                />
              )}
              {mapView === 'age' && (
                <JobAgeHeatMap orders={orders || []} jobTypeFilter={jobTypeFilter} />
              )}
              {mapView === 'viable' && (
                <ViableJobsHeatMap
                  orders={orders || []}
                  jobTypeFilter={jobTypeFilter}
                  selectedDate={heatMapDate}
                  onSelectedDateChange={setHeatMapDate}
                />
              )}
            </div>

            <div className="mb-4">
              <DriverHoursMileagePanel />
            </div>

            <div className="mb-4">
              <BusinessPlannerPanel
                orders={orders || []}
                businesses={businessContext.businesses}
                heldOrderIds={businessContext.heldOrderIds}
                isLoading={businessContext.isLoading}
                isError={businessContext.isError}
                routeDate={filterDate}
                routeJobKeys={routeJobKeys}
                selectedBusinessId={selectedBusinessId}
                onSelectBusiness={setSelectedBusinessId}
                onAddJobs={(jobs) => setMapJobCommand({ id: Date.now(), action: 'add', jobs })}
              />
            </div>
            

            
            <div className="mb-8">
              <RouteBuilder 
                orders={orders || []}
                filterDate={filterDate}
                showCollectedOnly={showCollectedOnly}
                showCollectionToday={showCollectionToday}
                showExpiredDatesOnly={showExpiredDatesOnly}
                showInspectedOnly={showInspectedOnly}
                jobTypeFilter={jobTypeFilter}
                onFilterDateChange={setFilterDate}
                onShowCollectedOnlyChange={setShowCollectedOnly}
                onShowCollectionTodayChange={setShowCollectionToday}
                onShowExpiredDatesOnlyChange={setShowExpiredDatesOnly}
                onShowInspectedOnlyChange={setShowInspectedOnly}
                initialJobs={initialJobs}
                shipdayVerification={shipdayVerification}
                shipdayPickupAddresses={shipdayPickupAddresses}
                shipdayExpectedDates={shipdayExpectedDates}
                isVerifyingShipday={isVerifyingShipday}
                onVerifyVisibleShipday={verifyShipdayIds}
                onReVerifyShipday={() => orders && verifyShipdayOrders(orders)}
                onSelectedJobsChange={handleRouteJobsChange}
                mapJobCommand={mapJobCommand}
              />
            </div>
          </>
        )}
      </div>
    </Layout>
  );
};

export default JobScheduling;
