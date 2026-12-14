
import { CardListSkeleton } from "@/components/ui/table-states";
import { useState, useMemo, useEffect, useRef, lazy, Suspense } from "react";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { CalendarIcon } from "lucide-react";
import Layout from "@/components/Layout";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import { 
  fetchOrdersForAnalytics, 
  getOrderStatusAnalytics,
  // getOrderTimeAnalytics no longer used here
  getCustomerTypeAnalytics,
  getTopCustomersAnalytics,
  getPartExchangeAnalytics,
  getPaymentRequiredAnalytics,
  getBikeBrandAnalytics,
  getCollectionTimeAnalytics,
  getDeliveryTimeAnalytics,
  getStorageAnalytics,
  getAllCustomersAnalytics,
  type TimeRange,
  type Granularity,
} from "@/services/analyticsService";
import {
  fetchInspectionsForAnalytics,
  getInspectionsOverTime,
  getInspectionsWithIssuesRate,
  getAverageRepairCost,
  getAveragePartsAndLabourPerBike,
  getAverageBikeValue,
  getIssueApprovalRate,
  getInspectionStageDurations,
} from "@/services/inspectionAnalyticsService";
import InspectionStageDurationsChart from "@/components/analytics/InspectionStageDurationsChart";
import {
  fetchTimeslipsForAnalytics,
  getWeeklyVehicleStats,
  getVehicleTotals,
  getVehicleLeaderboard,
  type DateRange,
} from "@/services/vehicleAnalyticsService";
import { listVehicles } from "@/services/vehicleService";
import WeeklyVehicleStatsChart from "@/components/analytics/WeeklyVehicleStatsChart";
import VehicleMileageChart from "@/components/analytics/VehicleMileageChart";
import VehicleLeaderboardCard from "@/components/analytics/VehicleLeaderboardCard";
import OrderStatusChart from "@/components/analytics/OrderStatusChart";
import OrdersCreatedChart from "@/components/analytics/OrdersCreatedChart";
import OrdersCompletedChart from "@/components/analytics/OrdersCompletedChart";
import CustomerTypeChart from "@/components/analytics/CustomerTypeChart";
import TopCustomersChart from "@/components/analytics/TopCustomersChart";
import B2BLeaderboard from "@/components/analytics/B2BLeaderboard";
import BikeBrandsChart from "@/components/analytics/BikeBrandsChart";
import CollectionTimeChart from "@/components/analytics/CollectionTimeChart";
import DeliveryTimeChart from "@/components/analytics/DeliveryTimeChart";
import StorageAnalyticsChart from "@/components/analytics/StorageAnalyticsChart";
import StorageLevelsChart from "@/components/analytics/StorageLevelsChart";
import PerformanceTrendChart from "@/components/analytics/PerformanceTrendChart";
import PerformanceLeaderboard from "@/components/analytics/PerformanceLeaderboard";
import TimeSeriesFilters from "@/components/analytics/TimeSeriesFilters";
import InspectionsOverTimeChart from "@/components/analytics/InspectionsOverTimeChart";
import DriverAnalyticsSection from "@/components/analytics/DriverAnalyticsSection";
import CustomerServiceAnalyticsSection from "@/components/analytics/CustomerServiceAnalyticsSection";
import { MessageSquare } from "lucide-react";
import StatsCard from "@/components/analytics/StatsCard";
import SameDayAnalyticsSection from "@/components/analytics/SameDayAnalyticsSection";
import ApiWebhookSection from "@/components/analytics/ApiWebhookSection";
import IntegrationsSection from "@/components/analytics/IntegrationsSection";
import { Bike, Calendar as CalendarLucide, Package, Truck, BarChart, PieChart, LineChart, Clock, CheckCircle2, Target, Warehouse, Timer, ClipboardCheck, AlertTriangle, PoundSterling, ThumbsUp, Route, Users, Webhook, PlugZap } from "lucide-react";
import DashboardHeader from "@/components/DashboardHeader";
import { Boxes, Fuel } from "lucide-react";

const FuelAnalyticsSection = lazy(() => import("@/components/analytics/FuelAnalyticsSection"));
const PartsAnalyticsSection = lazy(() => import("@/components/analytics/PartsAnalyticsSection"));

import {
  getBikeValueMetrics,
  getDailyBikeValueSeries,
  getAllTimeBikeValueStats,
  getCustomerBikeValueLeaderboard,
  type BikeValueRange,
} from "@/services/bikeValueAnalyticsService";
import BikeValueStatsCards from "@/components/analytics/BikeValueStatsCards";
import DailyBikeValueChart from "@/components/analytics/DailyBikeValueChart";
import BikeValueBreakdownChart from "@/components/analytics/BikeValueBreakdownChart";
import BikeValueLeaderboard from "@/components/analytics/BikeValueLeaderboard";

const weeksAgoRange = (weeks: number): DateRange => {
  const end = new Date();
  const start = new Date();
  start.setDate(end.getDate() - weeks * 7);
  return {
    start: format(start, "yyyy-MM-dd"),
    end: format(end, "yyyy-MM-dd"),
  };
};

const AnalyticsPage = () => {
  const [activeTab, setActiveTab] = useState("overview");
  const [vehicleRange, setVehicleRange] = useState<DateRange | undefined>(() => weeksAgoRange(8));

  // Performance tab filters
  const [perfRange, setPerfRange] = useState<TimeRange>(() => {
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - 56);
    return { start, end };
  });
  const [perfGranularity, setPerfGranularity] = useState<Granularity>("week");


  // Fetch orders for analytics
  const { data: orders = [], isLoading, error } = useQuery({
    queryKey: ["ordersAnalytics"],
    queryFn: fetchOrdersForAnalytics,
    staleTime: 5 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  // Bike value tab: preset range in days ("all" = whole history)
  const [bikeValueDays, setBikeValueDays] = useState<number | "all">(30);
  const [bikeValueCustomer, setBikeValueCustomer] = useState<string | null>(null);

  // Business customers leaderboard: preset period ("all" = whole history)
  const [b2bPeriod, setB2bPeriod] = useState<
    "week" | "this-month" | "last-month" | "90" | "365" | "all"
  >("all");

  const { data: inspections = [] } = useQuery({
    queryKey: ["inspectionsAnalytics"],
    queryFn: fetchInspectionsForAnalytics,
    staleTime: 5 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const inspectionsOverTime = useMemo(() => getInspectionsOverTime(inspections), [inspections]);
  const inspectionsWithIssues = useMemo(() => getInspectionsWithIssuesRate(inspections), [inspections]);
  const avgRepairCost = useMemo(() => getAverageRepairCost(inspections), [inspections]);
  const avgBikeValue = useMemo(() => getAverageBikeValue(inspections), [inspections]);
  const avgPartsLabour = useMemo(() => getAveragePartsAndLabourPerBike(inspections), [inspections]);
  const issueApproval = useMemo(() => getIssueApprovalRate(inspections), [inspections]);
  const stageDurations = useMemo(() => getInspectionStageDurations(inspections), [inspections]);

  const { data: vehicleTimeslips = [] } = useQuery({
    queryKey: ["vehiclesAnalytics", vehicleRange?.start ?? "all", vehicleRange?.end ?? "all"],
    queryFn: () => fetchTimeslipsForAnalytics(vehicleRange),
  });
  const { data: vehiclesList = [] } = useQuery({
    queryKey: ["vehiclesListForAnalytics"],
    queryFn: listVehicles,
  });
  const weeklyVehicleStats = getWeeklyVehicleStats(vehicleTimeslips);
  const vehicleTotals = getVehicleTotals(weeklyVehicleStats);

  const vehicleLookup = useMemo(() => {
    const o: Record<string, { registration: string }> = {};
    for (const v of vehiclesList) o[v.id] = { registration: v.registration };
    return o;
  }, [vehiclesList]);
  const vehicleLeaderboard = useMemo(
    () => getVehicleLeaderboard(vehicleTimeslips, vehicleLookup),
    [vehicleTimeslips, vehicleLookup],
  );
  const [selectedVehicleIds, setSelectedVehicleIds] = useState<string[]>([]);
  const seededRef = useRef(false);
  useEffect(() => {
    if (seededRef.current) return;
    if (vehicleLeaderboard.length === 0) return;
    seededRef.current = true;
    setSelectedVehicleIds(vehicleLeaderboard.slice(0, 5).map((r) => r.vehicle_id));
  }, [vehicleLeaderboard]);

  const milesPerRoute = vehicleTotals.totalRoutes > 0
    ? Math.round(vehicleTotals.totalMiles / vehicleTotals.totalRoutes)
    : 0;
  const topVehicle = vehicleLeaderboard[0];

  // Calculate quick stats in a single pass (orders can be thousands of rows)
  const totalOrders = orders.length;
  const { pendingOrders, deliveredOrders, cancelledOrders } = useMemo(() => {
    let pendingOrders = 0;
    let deliveredOrders = 0;
    let cancelledOrders = 0;
    for (const order of orders) {
      if (order.status === "delivered") deliveredOrders++;
      else if (order.status === "cancelled") cancelledOrders++;
      else pendingOrders++;
    }
    return { pendingOrders, deliveredOrders, cancelledOrders };
  }, [orders]);

  // Calculate analytics data (memoised so unrelated state changes don't recompute)
  const orderStatusData = useMemo(() => getOrderStatusAnalytics(orders), [orders]);
  // orderTimeData removed — Orders Created chart now computes its own series
  const customerTypeData = useMemo(() => getCustomerTypeAnalytics(orders), [orders]);
  const topCustomersData = useMemo(() => getTopCustomersAnalytics(orders), [orders]);
  const partExchangeData = useMemo(() => getPartExchangeAnalytics(orders), [orders]);
  const paymentRequiredData = useMemo(() => getPaymentRequiredAnalytics(orders), [orders]);
  const bikeBrandData = useMemo(() => getBikeBrandAnalytics(orders), [orders]);
  
  // Calculate timing analytics (scoped to selected performance range)
  const collectionTimeData = useMemo(() => getCollectionTimeAnalytics(orders, perfRange), [orders, perfRange]);
  const deliveryTimeData = useMemo(() => getDeliveryTimeAnalytics(orders, perfRange), [orders, perfRange]);
  const storageData = useMemo(() => getStorageAnalytics(orders, perfRange), [orders, perfRange]);

  // Get only B2B customers for business tab (scoped to the selected period)
  const b2bRange = useMemo(() => {
    if (b2bPeriod === "all") return undefined;
    const end = new Date();
    const start = new Date();
    switch (b2bPeriod) {
      case "week": {
        const day = start.getDay();
        start.setDate(start.getDate() - (day === 0 ? 6 : day - 1)); // Monday
        start.setHours(0, 0, 0, 0);
        break;
      }
      case "this-month":
        start.setDate(1);
        start.setHours(0, 0, 0, 0);
        break;
      case "last-month":
        start.setDate(1);
        start.setMonth(start.getMonth() - 1);
        start.setHours(0, 0, 0, 0);
        end.setDate(1);
        end.setHours(0, 0, 0, 0);
        end.setMilliseconds(-1); // last moment of previous month
        break;
      case "90":
        start.setDate(end.getDate() - 90);
        break;
      case "365":
        start.setDate(end.getDate() - 365);
        break;
    }
    return { start, end };
  }, [b2bPeriod]);
  const b2bRangeLabel =
    b2bPeriod === "all"
      ? "All time"
      : b2bPeriod === "week"
        ? "This week"
        : b2bPeriod === "this-month"
          ? "This month"
          : b2bPeriod === "last-month"
            ? "Last month"
            : b2bPeriod === "90"
              ? "Last 3 months"
              : "Last 12 months";
  const b2bScopedOrders = useMemo(() => {
    if (!b2bRange) return orders;
    return orders.filter((o) => {
      const d = new Date(o.createdAt);
      return !isNaN(d.getTime()) && d >= b2bRange.start && d <= b2bRange.end;
    });
  }, [orders, b2bRange]);
  const b2bCustomers = useMemo(
    () => getAllCustomersAnalytics(orders, b2bRange).filter((customer) => customer.isB2B),
    [orders, b2bRange],
  );

  // Bike value metrics (scoped + all-time)
  const bikeValueRange = useMemo<BikeValueRange | undefined>(() => {
    if (bikeValueDays === "all") return undefined;
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - bikeValueDays);
    return { start, end };
  }, [bikeValueDays]);
  const bikeValueScoped = useMemo(
    () => getBikeValueMetrics(orders, { range: bikeValueRange, customerName: bikeValueCustomer }),
    [orders, bikeValueRange, bikeValueCustomer],
  );
  const bikeValueAllTime = useMemo(
    () => getAllTimeBikeValueStats(orders, bikeValueCustomer),
    [orders, bikeValueCustomer],
  );
  const bikeValueDaily = useMemo(
    () => getDailyBikeValueSeries(orders, { range: bikeValueRange, customerName: bikeValueCustomer }),
    [orders, bikeValueRange, bikeValueCustomer],
  );
  const bikeValueLeaderboard = useMemo(
    () => getCustomerBikeValueLeaderboard(orders, bikeValueRange),
    [orders, bikeValueRange],
  );
  const bikeValueRangeLabel =
    bikeValueDays === "all" ? "All time" : `Last ${bikeValueDays} days`;

  return (
    <Layout>
      <div className="office-density container mx-auto max-w-7xl px-2 py-4 sm:px-4 sm:py-6">
        <DashboardHeader>
          <div>
            <h1>Order analytics</h1>
            <p className="text-muted-foreground">Orders, customers, workshop, fleet and integration performance.</p>
          </div>
        </DashboardHeader>
        
        {isLoading ? (
          <div className="flex justify-center items-center h-64">
            <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-primary"></div>
          </div>
        ) : error ? (
          <div className="rounded-md border border-l-4 border-destructive bg-card p-4">
            <p className="text-sm text-destructive">Error loading analytics data. Please try again later.</p>
          </div>
        ) : (
          <>
            {/* Quick Stats */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-4 mb-4 sm:mb-8">
              <StatsCard
                title="Total Orders"
                value={totalOrders}
                icon={Package}
              />
              <StatsCard
                title="Pending Orders"
                value={pendingOrders}
                icon={Truck}
              />
              <StatsCard
                title="Delivered Orders"
                value={deliveredOrders}
                icon={CalendarLucide}
              />
              <StatsCard
                title="Cancelled Orders"
                value={cancelledOrders}
                icon={Bike}
              />
            </div>
            
            <Tabs 
              defaultValue="overview" 
              value={activeTab === "business" ? "customers" : activeTab}
              onValueChange={setActiveTab}
              className="mb-4 sm:mb-8"
            >
              <TabsList className="mb-4 grid h-auto w-full grid-cols-2 gap-1 sm:mb-8 sm:grid-cols-3 lg:grid-cols-12">
                <TabsTrigger value="bike-value" className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm px-2 py-2">
                  <PoundSterling className="h-3 w-3 sm:h-4 sm:w-4" />
                  <span className="hidden sm:inline">Bike Value</span>
                  <span className="sm:hidden">Value</span>
                </TabsTrigger>
                <TabsTrigger value="overview" className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm px-2 py-2">
                  <BarChart className="h-3 w-3 sm:h-4 sm:w-4" />
                  <span className="hidden sm:inline">Overview</span>
                  <span className="sm:hidden">Over</span>
                </TabsTrigger>
                <TabsTrigger value="customers" className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm px-2 py-2">
                  <PieChart className="h-3 w-3 sm:h-4 sm:w-4" />
                  <span className="hidden sm:inline">Customers</span>
                  <span className="sm:hidden">Cust</span>
                </TabsTrigger>

                <TabsTrigger value="products" className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm px-2 py-2">
                  <Bike className="h-3 w-3 sm:h-4 sm:w-4" />
                  <span className="hidden sm:inline">Products</span>
                  <span className="sm:hidden">Prod</span>
                </TabsTrigger>
                <TabsTrigger value="performance" className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm px-2 py-2">
                  <Clock className="h-3 w-3 sm:h-4 sm:w-4" />
                  <span className="hidden sm:inline">Performance</span>
                  <span className="sm:hidden">Perf</span>
                </TabsTrigger>
                <TabsTrigger value="inspections" className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm px-2 py-2">
                  <ClipboardCheck className="h-3 w-3 sm:h-4 sm:w-4" />
                  <span className="hidden sm:inline">Inspections</span>
                  <span className="sm:hidden">Insp</span>
                </TabsTrigger>
                <TabsTrigger value="vehicles" className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm px-2 py-2">
                  <Truck className="h-3 w-3 sm:h-4 sm:w-4" />
                  <span className="hidden sm:inline">Vehicles</span>
                  <span className="sm:hidden">Veh</span>
                </TabsTrigger>
                <TabsTrigger value="fuel" className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm px-2 py-2">
                  <Fuel className="h-3 w-3 sm:h-4 sm:w-4" />
                  <span>Fuel</span>
                </TabsTrigger>
                <TabsTrigger value="parts" className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm px-2 py-2">
                  <Boxes className="h-3 w-3 sm:h-4 sm:w-4" />
                  <span>Parts</span>
                </TabsTrigger>
                <TabsTrigger value="drivers" className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm px-2 py-2">
                  <Users className="h-3 w-3 sm:h-4 sm:w-4" />
                  <span className="hidden sm:inline">Drivers</span>
                  <span className="sm:hidden">Drv</span>
                </TabsTrigger>
                <TabsTrigger value="api-webhooks" className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm px-2 py-2 col-span-2 sm:col-span-1">
                  <Webhook className="h-3 w-3 sm:h-4 sm:w-4" />
                  <span className="hidden sm:inline">API &amp; Webhooks</span>
                  <span className="sm:hidden">API</span>
                </TabsTrigger>
                <TabsTrigger value="customer-service" className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm px-2 py-2">
                  <MessageSquare className="h-3 w-3 sm:h-4 sm:w-4" />
                  <span className="hidden sm:inline">Customer Service</span>
                  <span className="sm:hidden">CS</span>
                </TabsTrigger>
                <TabsTrigger value="integrations" className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm px-2 py-2">
                  <PlugZap className="h-3 w-3 sm:h-4 sm:w-4" />
                  <span className="hidden sm:inline">Integrations</span>
                  <span className="sm:hidden">Integ</span>
                </TabsTrigger>
              </TabsList>


              
              <TabsContent value="overview" className="space-y-8">
                <h2 className="text-lg sm:text-xl font-semibold mb-2 sm:mb-4">Order Overview</h2>
                <section>
                  <h3 className="text-base font-semibold mb-3">Order Status</h3>
                  <OrderStatusChart data={orderStatusData} />
                </section>
                <Separator />
                <section>
                  <h3 className="text-base font-semibold mb-3">Orders Created</h3>
                  <OrdersCreatedChart orders={orders} />
                </section>
                <Separator />
                <section>
                  <h3 className="text-base font-semibold mb-3">Orders Completed</h3>
                  <OrdersCompletedChart orders={orders} />
                </section>
              </TabsContent>
              
              <TabsContent value="customers" className="space-y-4 sm:space-y-6">
                <h2 className="text-lg sm:text-xl font-semibold mb-2 sm:mb-4">Customer Analysis</h2>
                <section>
                  <h3 className="text-base font-semibold mb-3">Customer Mix</h3>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-2 sm:gap-4">
                    <CustomerTypeChart data={customerTypeData} title="B2B vs B2C Orders" />
                    <CustomerTypeChart data={partExchangeData} title="Part Exchange Orders" />
                  </div>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-2 sm:gap-4 mt-2 sm:mt-4">
                    <CustomerTypeChart data={paymentRequiredData} title="Payment Required on Delivery" />
                  </div>
                </section>
                <Separator />
                <section>
                  <h3 className="text-base font-semibold mb-3">Top Customers</h3>
                  <TopCustomersChart data={topCustomersData} />
                </section>
                <Separator />
                <section>
                  <h3 className="text-base font-semibold mb-3">Business Customers</h3>
                  <B2BLeaderboard
                    customers={b2bCustomers}
                    orders={b2bScopedOrders}
                    period={b2bPeriod}
                    onPeriodChange={setB2bPeriod}
                    rangeLabel={b2bRangeLabel}
                  />
                </section>
              </TabsContent>

              
              <TabsContent value="products" className="space-y-2 sm:space-y-4">
                <h2 className="text-lg sm:text-xl font-semibold mb-2 sm:mb-4">Bike & Product Analysis</h2>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-2 sm:gap-4">
                  <BikeBrandsChart data={bikeBrandData} />
                  <div className="grid grid-cols-1 gap-2 sm:gap-4">
                    <CustomerTypeChart data={partExchangeData} title="Bike Swap Orders" />
                    <CustomerTypeChart data={paymentRequiredData} title="Payment Required Orders" />
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="bike-value" className="space-y-2 sm:space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-2 sm:mb-4">
                  <h2 className="text-lg sm:text-xl font-semibold">
                    Bike Value
                    {bikeValueCustomer && (
                      <span className="ml-2 text-sm font-normal text-muted-foreground">
                        · {bikeValueCustomer}
                      </span>
                    )}
                  </h2>
                  <div className="flex flex-wrap items-center gap-2">
                    {bikeValueCustomer && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setBikeValueCustomer(null)}
                      >
                        Clear customer
                      </Button>
                    )}
                    <div className="flex flex-wrap gap-1">
                      {([7, 30, 90, 365, "all"] as const).map((d) => (
                        <Button
                          key={String(d)}
                          size="sm"
                          variant={bikeValueDays === d ? "default" : "outline"}
                          onClick={() => setBikeValueDays(d)}
                        >
                          {d === "all" ? "All" : d === 365 ? "1y" : `${d}d`}
                        </Button>
                      ))}
                    </div>
                  </div>
                </div>
                <BikeValueStatsCards
                  scoped={bikeValueScoped}
                  allTime={bikeValueAllTime}
                  rangeLabel={
                    bikeValueCustomer
                      ? `${bikeValueRangeLabel} · ${bikeValueCustomer}`
                      : bikeValueRangeLabel
                  }
                />
                <DailyBikeValueChart data={bikeValueDaily} />
                <BikeValueBreakdownChart
                  byType={bikeValueScoped.valueByBikeType}
                  byBrand={bikeValueScoped.valueByBrand}
                />
                <BikeValueLeaderboard
                  rows={bikeValueLeaderboard}
                  rangeLabel={bikeValueRangeLabel}
                  selectedCustomer={bikeValueCustomer}
                  onSelectCustomer={setBikeValueCustomer}
                />
              </TabsContent>
              
              
              <TabsContent value="performance" className="space-y-2 sm:space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-2 sm:mb-4">
                  <h2 className="text-lg sm:text-xl font-semibold">Performance & Timing Analytics</h2>
                  <TimeSeriesFilters
                    range={perfRange}
                    granularity={perfGranularity}
                    onRangeChange={setPerfRange}
                    onGranularityChange={setPerfGranularity}
                  />
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-4 mb-4 sm:mb-6">
                  <StatsCard
                    title="Avg Order → Collection"
                    value={`${collectionTimeData.averageTimeToCollect.toFixed(1)}h`}
                    description="Creation to collection"
                    icon={Clock}
                  />
                  <StatsCard
                    title="Collection SLA"
                    value={`${collectionTimeData.collectionSLA.toFixed(0)}%`}
                    description="Within 4 days"
                    icon={CheckCircle2}
                  />
                  <StatsCard
                    title="Avg Collection → Delivery"
                    value={`${deliveryTimeData.averageCollectionToDelivery.toFixed(1)}h`}
                    description="Collection to delivery"
                    icon={Truck}
                  />
                  <StatsCard
                    title="Delivery SLA"
                    value={`${deliveryTimeData.deliverySLA.toFixed(0)}%`}
                    description="Within 4 days"
                    icon={Target}
                  />
                  <StatsCard
                    title="Avg Order → Delivery"
                    value={`${deliveryTimeData.averageTotalDuration.toFixed(1)}h`}
                    description="Creation to delivery"
                    icon={Clock}
                  />
                  <StatsCard
                    title="Order → Delivery SLA"
                    value={`${deliveryTimeData.totalDurationSLA.toFixed(0)}%`}
                    description="Within 8 days"
                    icon={Target}
                  />
                  <StatsCard
                    title="Bikes in Storage"
                    value={storageData.currentInStorage}
                    description="Currently stored"
                    icon={Warehouse}
                  />
                  <StatsCard
                    title="Avg Storage Duration"
                    value={`${storageData.averageDaysInStorage.toFixed(1)} days`}
                    description="Average time in storage"
                    icon={Timer}
                  />
                </div>

                <PerformanceTrendChart orders={orders} range={perfRange} granularity={perfGranularity} />

                <PerformanceLeaderboard orders={orders} range={perfRange} />

                <h3 className="text-base sm:text-lg font-semibold pt-4">Same-day collect &amp; deliver</h3>
                <SameDayAnalyticsSection orders={orders} range={perfRange} />


                <div className="grid grid-cols-1 gap-2 sm:gap-4">
                  <StorageLevelsChart orders={orders} range={perfRange} granularity={perfGranularity} />
                  <StorageAnalyticsChart data={storageData} />
                </div>
              </TabsContent>

              <TabsContent value="inspections" className="space-y-2 sm:space-y-4">
                <h2 className="text-lg sm:text-xl font-semibold mb-2 sm:mb-4">Inspections</h2>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-4 mb-4 sm:mb-6">
                  <StatsCard
                    title="% With Issues"
                    value={`${inspectionsWithIssues.percentage.toFixed(0)}%`}
                    description={`${inspectionsWithIssues.withIssues} of ${inspectionsWithIssues.total} inspections`}
                    icon={AlertTriangle}
                  />
                  <StatsCard
                    title="Avg Repair Cost"
                    value={`£${avgRepairCost.average.toFixed(2)}`}
                    description={`Across ${avgRepairCost.sampleSize} repaired inspections`}
                    icon={PoundSterling}
                  />
                  <StatsCard
                    title="Avg Bike Value"
                    value={`£${avgBikeValue.average.toFixed(2)}`}
                    description={`Across ${avgBikeValue.sampleSize} bikes`}
                    icon={Bike}
                  />
                  <StatsCard
                    title="Issues Approved"
                    value={`${issueApproval.percentage.toFixed(0)}%`}
                    description={`${issueApproval.approved} of ${issueApproval.responded} responded`}
                    icon={ThumbsUp}
                  />
                  <StatsCard
                    title="Avg Parts / Bike"
                    value={`£${avgPartsLabour.avgParts.toFixed(2)}`}
                    description={
                      avgPartsLabour.sampleSize === 0
                        ? "No priced bikes with parts/labour split yet"
                        : `Across ${avgPartsLabour.sampleSize}${avgPartsLabour.totalPricedBikes ? ` of ${avgPartsLabour.totalPricedBikes}` : ""} bikes`
                    }
                    icon={PoundSterling}
                  />
                  <StatsCard
                    title="Avg Labour / Bike"
                    value={`£${avgPartsLabour.avgLabour.toFixed(2)}`}
                    description={
                      avgPartsLabour.sampleSize === 0
                        ? "No priced bikes with parts/labour split yet"
                        : `Across ${avgPartsLabour.sampleSize}${avgPartsLabour.totalPricedBikes ? ` of ${avgPartsLabour.totalPricedBikes}` : ""} bikes`
                    }
                    icon={PoundSterling}
                  />
                </div>
                <div className="grid grid-cols-1 gap-2 sm:gap-4">
                  <InspectionsOverTimeChart data={inspectionsOverTime} />
                  <InspectionStageDurationsChart data={stageDurations} />
                </div>


              </TabsContent>

              <TabsContent value="vehicles" className="space-y-2 sm:space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-2 sm:mb-4">
                  <h2 className="text-lg sm:text-xl font-semibold">Vehicles & Routes</h2>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex flex-wrap gap-1">
                      <Button size="sm" variant={vehicleRange && Math.round((new Date(vehicleRange.end).getTime() - new Date(vehicleRange.start).getTime()) / (7 * 86400000)) === 4 ? "default" : "outline"} onClick={() => setVehicleRange(weeksAgoRange(4))}>4w</Button>
                      <Button size="sm" variant={vehicleRange && Math.round((new Date(vehicleRange.end).getTime() - new Date(vehicleRange.start).getTime()) / (7 * 86400000)) === 8 ? "default" : "outline"} onClick={() => setVehicleRange(weeksAgoRange(8))}>8w</Button>
                      <Button size="sm" variant={vehicleRange && Math.round((new Date(vehicleRange.end).getTime() - new Date(vehicleRange.start).getTime()) / (7 * 86400000)) === 12 ? "default" : "outline"} onClick={() => setVehicleRange(weeksAgoRange(12))}>12w</Button>
                      <Button size="sm" variant={!vehicleRange ? "default" : "outline"} onClick={() => setVehicleRange(undefined)}>All</Button>
                    </div>
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button size="sm" variant="outline" className={cn("justify-start text-left font-normal", !vehicleRange && "text-muted-foreground")}>
                          <CalendarIcon className="mr-2 h-4 w-4" />
                          {vehicleRange?.start ? format(new Date(vehicleRange.start), "dd MMM yy") : "Start"}
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0" align="end">
                        <Calendar
                          mode="single"
                          selected={vehicleRange?.start ? new Date(vehicleRange.start) : undefined}
                          onSelect={(d) => d && setVehicleRange((r) => ({ start: format(d, "yyyy-MM-dd"), end: r?.end ?? format(new Date(), "yyyy-MM-dd") }))}
                          initialFocus
                          className={cn("p-3 pointer-events-auto")}
                        />
                      </PopoverContent>
                    </Popover>
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button size="sm" variant="outline" className={cn("justify-start text-left font-normal", !vehicleRange && "text-muted-foreground")}>
                          <CalendarIcon className="mr-2 h-4 w-4" />
                          {vehicleRange?.end ? format(new Date(vehicleRange.end), "dd MMM yy") : "End"}
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0" align="end">
                        <Calendar
                          mode="single"
                          selected={vehicleRange?.end ? new Date(vehicleRange.end) : undefined}
                          onSelect={(d) => d && setVehicleRange((r) => ({ start: r?.start ?? format(new Date(), "yyyy-MM-dd"), end: format(d, "yyyy-MM-dd") }))}
                          initialFocus
                          className={cn("p-3 pointer-events-auto")}
                        />
                      </PopoverContent>
                    </Popover>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 sm:gap-4 mb-4 sm:mb-6">
                  <StatsCard
                    title="Total Miles"
                    value={vehicleTotals.totalMiles.toLocaleString()}
                    description={`Avg ${vehicleTotals.avgMilesPerWeek.toLocaleString()} miles/week`}
                    icon={Truck}
                  />
                  <StatsCard
                    title="Total Routes"
                    value={vehicleTotals.totalRoutes.toLocaleString()}
                    description={`Avg ${vehicleTotals.avgRoutesPerWeek} routes/week`}
                    icon={Route}
                  />
                  <StatsCard
                    title="Avg Drivers / Week"
                    value={vehicleTotals.avgDriversPerWeek}
                    description="Unique drivers active per week"
                    icon={Users}
                  />
                  <StatsCard
                    title="Miles / Route"
                    value={milesPerRoute.toLocaleString()}
                    description="Average miles per completed route"
                    icon={Route}
                  />
                  <StatsCard
                    title="Most-Used Vehicle"
                    value={topVehicle?.registration ?? "—"}
                    description={topVehicle ? `${topVehicle.miles.toLocaleString()} mi · ${topVehicle.routes} routes` : "No data"}
                    icon={Truck}
                  />
                </div>
                <div className="grid grid-cols-1 gap-2 sm:gap-4">
                  <WeeklyVehicleStatsChart data={weeklyVehicleStats} />
                  <VehicleMileageChart
                    rows={vehicleTimeslips}
                    vehicles={vehiclesList}
                    selectedIds={selectedVehicleIds}
                    onSelectedIdsChange={setSelectedVehicleIds}
                  />
                  <VehicleLeaderboardCard rows={vehicleLeaderboard} />
                </div>
              </TabsContent>

              <TabsContent value="fuel" className="space-y-2 sm:space-y-4">
                <Suspense fallback={<CardListSkeleton rows={3} label="Loading fuel records" />}>
                  <FuelAnalyticsSection />
                </Suspense>
              </TabsContent>

              <TabsContent value="parts" className="space-y-2 sm:space-y-4">
                <Suspense fallback={<CardListSkeleton rows={4} label="Loading parts figures" />}>
                  <PartsAnalyticsSection />
                </Suspense>
              </TabsContent>

              <TabsContent value="drivers" className="space-y-2 sm:space-y-4">
                <DriverAnalyticsSection />
              </TabsContent>

              <TabsContent value="api-webhooks" className="space-y-2 sm:space-y-4">
                <h2 className="text-lg sm:text-xl font-semibold mb-2 sm:mb-4">API &amp; Webhook Analytics</h2>
                <ApiWebhookSection />
              </TabsContent>

              <TabsContent value="customer-service">
                <CustomerServiceAnalyticsSection />
              </TabsContent>

              <TabsContent value="integrations" className="space-y-2 sm:space-y-4">
                <h2 className="text-lg sm:text-xl font-semibold mb-2 sm:mb-4">Third-Party Integration Analytics</h2>
                <IntegrationsSection />
              </TabsContent>



            </Tabs>
          </>
        )}
      </div>
    </Layout>
  );
};

export default AnalyticsPage;
