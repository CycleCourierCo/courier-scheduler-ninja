import { useState, useEffect, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { format, startOfMonth } from "date-fns";
import { Calendar, TrendingUp, ChevronLeft, ChevronRight, Bike } from "lucide-react";
import Layout from "@/components/Layout";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Calendar as CalendarComponent } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  getTimeslipsForDate,
  updateTimeslipMileage,
  calculateProfitability,
  aggregateProfitability,
  getTotalJobs,
  getRevenueForTimeslip,
  getDraftTimeslipCount,
  getCurrentWeekRange,
  getTimeslipsForWeek,
  calculateDailyProfitability,
  getTimeslipsForMonth,
  getTimeslipsForYear,
  calculateWeeklyProfitabilityForMonth,
  calculateMonthlyProfitabilityForYear,
  prepareCostContext,
  CostMode,
} from "@/services/profitabilityService";
import { Timeslip } from "@/types/timeslip";
import WeeklyProfitabilityChart from "@/components/analytics/WeeklyProfitabilityChart";
import MonthlyProfitabilityChart from "@/components/analytics/MonthlyProfitabilityChart";
import YearlyProfitabilityChart from "@/components/analytics/YearlyProfitabilityChart";
import UnitEconomicsCard from "@/components/analytics/UnitEconomicsCard";
import RevenueReconciliationCard from "@/components/analytics/RevenueReconciliationCard";
import InvoiceVsCostComparison from "@/components/analytics/InvoiceVsCostComparison";
import { TableError, TableSkeleton } from "@/components/ui/table-states";


const RouteProfitabilityPage = () => {
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [revenuePerStop, setRevenuePerStop] = useState<number>(32);
  const [costPerMile, setCostPerMile] = useState<number>(0.45);
  const [costMode, setCostMode] = useState<CostMode>('actual');
  const [useBikeTypePricing, setUseBikeTypePricing] = useState<boolean>(true);
  const queryClient = useQueryClient();

  // State for selected week (defaults to current week)
  const [selectedWeekStart, setSelectedWeekStart] = useState<Date>(() => {
    const { monday } = getCurrentWeekRange();
    return monday;
  });

  // State for monthly and yearly views
  const [selectedMonth, setSelectedMonth] = useState<Date>(startOfMonth(new Date()));
  const [selectedYear, setSelectedYear] = useState<number>(new Date().getFullYear());

  const dateString = format(selectedDate, 'yyyy-MM-dd');

  // Calculate week range from selected start date
  const monday = selectedWeekStart;
  const sunday = new Date(selectedWeekStart);
  sunday.setDate(sunday.getDate() + 6); // Add 6 days to get Sunday
  
  const weekStartString = format(monday, 'yyyy-MM-dd');
  const weekEndString = format(sunday, 'yyyy-MM-dd');

  // Week navigation functions
  const goToPreviousWeek = () => {
    setSelectedWeekStart(prev => {
      const newDate = new Date(prev);
      newDate.setDate(newDate.getDate() - 7);
      return newDate;
    });
  };

  const goToNextWeek = () => {
    setSelectedWeekStart(prev => {
      const newDate = new Date(prev);
      newDate.setDate(newDate.getDate() + 7);
      return newDate;
    });
  };

  const goToCurrentWeek = () => {
    const { monday } = getCurrentWeekRange();
    setSelectedWeekStart(monday);
  };

  const isCurrentWeek = () => {
    const { monday: currentMonday } = getCurrentWeekRange();
    return format(selectedWeekStart, 'yyyy-MM-dd') === format(currentMonday, 'yyyy-MM-dd');
  };

  const { data: weekTimeslips = [] } = useQuery({
    queryKey: ['profitability-week', weekStartString, weekEndString],
    queryFn: () => getTimeslipsForWeek(weekStartString, weekEndString),
  });

  const { data: weekAggregated } = useQuery({
    queryKey: ['profitability-week-summary', weekStartString, weekEndString, revenuePerStop, costPerMile, useBikeTypePricing, costMode],
    queryFn: () => aggregateProfitability(weekTimeslips, revenuePerStop, costPerMile, useBikeTypePricing, costMode),
    enabled: weekTimeslips.length > 0,
  });

  const { data: dailyChartData = [] } = useQuery({
    queryKey: ['profitability-daily-chart', weekStartString, weekEndString, revenuePerStop, costPerMile, useBikeTypePricing, costMode],
    queryFn: () => calculateDailyProfitability(weekTimeslips, monday, sunday, revenuePerStop, costPerMile, useBikeTypePricing, costMode),
    enabled: weekTimeslips.length > 0,
  });

  const { data: timeslips = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['profitability-timeslips', dateString],
    queryFn: () => getTimeslipsForDate(dateString),
  });

  // Monthly profitability queries
  const selectedMonthNum = selectedMonth.getMonth();
  const selectedMonthYear = selectedMonth.getFullYear();

  const { data: monthTimeslips = [] } = useQuery({
    queryKey: ['profitability-month', selectedMonthYear, selectedMonthNum],
    queryFn: () => getTimeslipsForMonth(selectedMonthYear, selectedMonthNum),
  });

  const { data: weeklyChartData = [] } = useQuery({
    queryKey: ['profitability-weekly-chart', selectedMonthYear, selectedMonthNum, monthTimeslips.length, revenuePerStop, costPerMile, useBikeTypePricing, costMode],
    queryFn: () => calculateWeeklyProfitabilityForMonth(monthTimeslips, selectedMonthYear, selectedMonthNum, revenuePerStop, costPerMile, useBikeTypePricing, costMode),
    enabled: monthTimeslips.length > 0,
  });

  const monthlyTotals = weeklyChartData.reduce(
    (acc, week) => ({
      revenue: acc.revenue + week.revenue,
      costs: acc.costs + week.costs,
      profit: acc.profit + week.profit,
    }),
    { revenue: 0, costs: 0, profit: 0 }
  );

  // Yearly profitability queries
  const { data: yearTimeslips = [] } = useQuery({
    queryKey: ['profitability-year', selectedYear],
    queryFn: () => getTimeslipsForYear(selectedYear),
  });

  const { data: monthlyChartData = [] } = useQuery({
    queryKey: ['profitability-monthly-chart', selectedYear, yearTimeslips.length, revenuePerStop, costPerMile, useBikeTypePricing, costMode],
    queryFn: () => calculateMonthlyProfitabilityForYear(yearTimeslips, selectedYear, revenuePerStop, costPerMile, useBikeTypePricing, costMode),
    enabled: yearTimeslips.length > 0,
  });

  const yearlyTotals = monthlyChartData.reduce(
    (acc, month) => ({
      revenue: acc.revenue + month.revenue,
      costs: acc.costs + month.costs,
      profit: acc.profit + month.profit,
    }),
    { revenue: 0, costs: 0, profit: 0 }
  );

  const { data: draftCount = 0 } = useQuery({
    queryKey: ['profitability-drafts', selectedYear],
    queryFn: () => getDraftTimeslipCount(`${selectedYear}-01-01`, `${selectedYear}-12-31`),
  });

  const updateMileageMutation = useMutation({
    mutationFn: ({ id, mileage }: { id: string; mileage: number }) =>
      updateTimeslipMileage(id, mileage),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['profitability-timeslips'] });
      toast.success("Mileage updated");
    },
    onError: (error) => {
      toast.error("Failed to update mileage");
      console.error(error);
    },
  });

  const handleMileageChange = (id: string, value: string) => {
    const mileage = parseFloat(value);
    if (!isNaN(mileage) && mileage >= 0) {
      updateMileageMutation.mutate({ id, mileage });
    }
  };

  const { data: aggregated } = useQuery({
    queryKey: ['profitability-summary', dateString, timeslips.length, revenuePerStop, costPerMile, useBikeTypePricing, costMode],
    queryFn: () => aggregateProfitability(timeslips, revenuePerStop, costPerMile, useBikeTypePricing, costMode),
    enabled: timeslips.length > 0,
  });

  // Keep the per-timeslip rows on the same cost basis as the summary cards
  const [costCtxReady, setCostCtxReady] = useState(0);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (timeslips.length > 0) await prepareCostContext(costMode, timeslips);
      if (!cancelled) setCostCtxReady(n => n + 1);
    })();
    return () => { cancelled = true; };
  }, [timeslips, costMode]);

  return (
    <Layout>
      
      <div className="office-density container mx-auto space-y-6 p-4 sm:p-6" data-cost-version={costCtxReady}>

        <div className="flex items-center gap-2">
          <TrendingUp className="h-8 w-8 text-primary" />
          <h1>Route profitability</h1>
        </div>

        {/* Current Week Summary */}
        <Card className="border-l-4 border-l-primary">
          <CardHeader>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Calendar className="h-5 w-5" />
                  Week Overview
                </CardTitle>
                <CardDescription>
                  {format(monday, "MMM d")} - {format(sunday, "MMM d, yyyy")}
                </CardDescription>
              </div>
              
              <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={goToPreviousWeek}
                  className="flex-1 sm:flex-none"
                >
                  <ChevronLeft className="h-4 w-4" />
                  <span className="hidden xs:inline">Previous</span>
                </Button>
                
                {!isCurrentWeek() && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={goToCurrentWeek}
                    className="flex-1 sm:flex-none"
                  >
                    Current Week
                  </Button>
                )}
                
                <Button
                  variant="outline"
                  size="sm"
                  onClick={goToNextWeek}
                  className="flex-1 sm:flex-none"
                >
                  <span className="hidden xs:inline">Next</span>
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 md:grid-cols-3">
              <div className="space-y-1">
                <p className="text-sm font-medium text-muted-foreground">Weekly Revenue</p>
                <p className="text-2xl font-bold text-green-600">
                  £{weekAggregated?.totalRevenue.toFixed(2) || '0.00'}
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium text-muted-foreground">Weekly Costs</p>
                <p className="text-2xl font-bold text-orange-600">
                  £{weekAggregated?.totalCosts.toFixed(2) || '0.00'}
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium text-muted-foreground">Weekly Profit</p>
                <p className={cn(
                  "text-2xl font-bold",
                  (weekAggregated?.totalProfit || 0) >= 0 ? "text-green-600" : "text-red-600"
                )}>
                  £{weekAggregated?.totalProfit.toFixed(2) || '0.00'}
                </p>
              </div>
            </div>
            <div className="mt-4 pt-4 border-t">
              <div className="flex justify-between text-sm text-muted-foreground">
                <span>Total Timeslips</span>
                <span className="font-medium text-foreground">{weekTimeslips.length}</span>
              </div>
              <div className="flex justify-between text-sm text-muted-foreground mt-1">
                <span>Active Drivers</span>
                <span className="font-medium text-foreground">{weekAggregated?.driverCount || 0}</span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Weekly Profitability Chart */}
        {weekTimeslips.length > 0 && (
          <WeeklyProfitabilityChart data={dailyChartData} />
        )}

        <RevenueReconciliationCard year={selectedYear} />

        {/* Unit Economics */}
        <UnitEconomicsCard
          dayData={{
            timeslips,
            revenue: aggregated?.totalRevenue || 0,
            costs: aggregated?.totalCosts || 0,
            profit: aggregated?.totalProfit || 0,
            label: "Day",
          }}
          weekData={{
            timeslips: weekTimeslips,
            revenue: weekAggregated?.totalRevenue || 0,
            costs: weekAggregated?.totalCosts || 0,
            profit: weekAggregated?.totalProfit || 0,
            label: "Week",
          }}
          monthData={{
            timeslips: monthTimeslips,
            revenue: monthlyTotals.revenue,
            costs: monthlyTotals.costs,
            profit: monthlyTotals.profit,
            label: "Month",
          }}
          costPerMileRate={costPerMile}
          costMode={costMode}
          draftCount={draftCount}
          yearData={{
            timeslips: yearTimeslips,
            revenue: yearlyTotals.revenue,
            costs: yearlyTotals.costs,
            profit: yearlyTotals.profit,
            label: "Year",
          }}
        />

        {/* Monthly Profitability Chart */}
        <MonthlyProfitabilityChart
          data={weeklyChartData}
          selectedMonth={selectedMonth}
          onMonthChange={setSelectedMonth}
          totals={weeklyChartData.length > 0 ? monthlyTotals : undefined}
        />

        {/* Yearly Profitability Chart */}
        <YearlyProfitabilityChart
          data={monthlyChartData}
          selectedYear={selectedYear}
          onYearChange={setSelectedYear}
          totals={monthlyChartData.length > 0 ? yearlyTotals : undefined}
        />

        {/* Invoice vs Route Comparison */}
        <InvoiceVsCostComparison
          costPerMile={costPerMile}
          costMode={costMode}
          revenuePerStop={revenuePerStop}
          useBikeTypePricing={useBikeTypePricing}
        />





        {/* Settings Section */}
        <Card>
          <CardHeader>
            <CardTitle>Settings</CardTitle>
            <CardDescription>Configure profitability calculation parameters</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="flex items-center justify-between rounded-lg border p-4">
              <div className="space-y-0.5">
                <Label htmlFor="bike-type-pricing" className="flex items-center gap-2 text-base">
                  <Bike className="h-4 w-4" />
                  Use bike-type pricing
                </Label>
                <p className="text-sm text-muted-foreground">
                  Calculate revenue based on each order's bike type (halved per stop)
                </p>
              </div>
              <Switch
                id="bike-type-pricing"
                checked={useBikeTypePricing}
                onCheckedChange={setUseBikeTypePricing}
              />
            </div>

            <div className="flex items-center justify-between rounded-lg border p-4">
              <div className="space-y-0.5">
                <Label htmlFor="real-costs" className="text-base">
                  Use real costs (fuel + van maintenance)
                </Label>
                <p className="text-sm text-muted-foreground">
                  Costs use driver pay plus each van's real fuel (net, from fuel invoices) and maintenance
                  costs, spread by the van's miles each month. Turn off to use a flat per-mile estimate instead.
                </p>
              </div>
              <Switch
                id="real-costs"
                checked={costMode === 'actual'}
                onCheckedChange={(checked) => setCostMode(checked ? 'actual' : 'flat')}
              />
            </div>

            <div className="grid gap-6 md:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="date">Date</Label>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      className={cn(
                        "w-full justify-start text-left font-normal",
                        !selectedDate && "text-muted-foreground"
                      )}
                    >
                      <Calendar className="mr-2 h-4 w-4" />
                      {selectedDate ? format(selectedDate, "PPP") : "Pick a date"}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <CalendarComponent
                      mode="single"
                      selected={selectedDate}
                      onSelect={(date) => date && setSelectedDate(date)}
                      initialFocus
                      className="pointer-events-auto"
                    />
                  </PopoverContent>
                </Popover>
              </div>

              {!useBikeTypePricing && (
                <div className="space-y-2">
                  <Label htmlFor="revenue">Fallback per Job (£) — used only with bike-type pricing off</Label>
                  <Input
                    id="revenue"
                    type="number"
                    step="0.01"
                    min="0"
                    value={revenuePerStop}
                    onChange={(e) => setRevenuePerStop(parseFloat(e.target.value) || 0)}
                  />
                </div>
              )}

              {costMode === 'flat' && (
                <div className="space-y-2">
                  <Label htmlFor="cost">Estimate cost per mile (£) — used only with real costs off</Label>
                  <Input
                    id="cost"
                    type="number"
                    step="0.01"
                    min="0"
                    value={costPerMile}
                    onChange={(e) => setCostPerMile(parseFloat(e.target.value) || 0)}
                  />
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Summary Section */}
        <div className="grid gap-4 md:grid-cols-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Total Revenue</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-green-600">
                £{aggregated?.totalRevenue.toFixed(2) || '0.00'}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Total Costs</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-orange-600">
                £{aggregated?.totalCosts.toFixed(2) || '0.00'}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Total Profit</CardTitle>
            </CardHeader>
            <CardContent>
              <div className={cn(
                "text-2xl font-bold",
                (aggregated?.totalProfit || 0) >= 0 ? "text-green-600" : "text-red-600"
              )}>
                £{aggregated?.totalProfit.toFixed(2) || '0.00'}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Drivers</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{aggregated?.driverCount || 0}</div>
            </CardContent>
          </Card>
        </div>

        {/* Timeslips Table */}
        <Card>
          <CardHeader>
            <CardTitle>Timeslips for {format(selectedDate, "PPP")}</CardTitle>
            <CardDescription>
              {timeslips.length} timeslip{timeslips.length !== 1 ? 's' : ''} found
            </CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <TableSkeleton columns={9} rows={8} />
            ) : isError ? (<TableError message="Timeslips didn't load." onRetry={() => refetch()} />) : timeslips.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                No timeslips found for this date
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Driver</TableHead>
                      <TableHead className="text-right">Total Jobs</TableHead>
                      <TableHead className="text-right">Stops</TableHead>
                      <TableHead className="text-right">Mileage</TableHead>
                      <TableHead className="text-right">Driver Pay</TableHead>
                      <TableHead className="text-right">Custom Addons</TableHead>
                      <TableHead className="text-right">Revenue</TableHead>
                      <TableHead className="text-right">Total Costs</TableHead>
                      <TableHead className="text-right">Profit</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {timeslips.map((timeslip) => (
                      <TimeslipRow 
                        key={timeslip.id} 
                        timeslip={timeslip} 
                        revenuePerStop={revenuePerStop}
                        costPerMile={costPerMile}
                        onMileageChange={handleMileageChange}
                        useBikeTypePricing={useBikeTypePricing}
                      />
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </Layout>
  );
};

const TimeslipRow = ({ 
  timeslip, 
  revenuePerStop, 
  costPerMile, 
  onMileageChange,
  useBikeTypePricing
}: { 
  timeslip: Timeslip; 
  revenuePerStop: number;
  costPerMile: number;
  onMileageChange: (id: string, value: string) => void;
  useBikeTypePricing: boolean;
}) => {
  const [totalJobs, setTotalJobs] = useState<number>(0);
  const [bikeTypeRevenue, setBikeTypeRevenue] = useState<number | undefined>(undefined);
  const [isLoadingJobs, setIsLoadingJobs] = useState(true);

  useEffect(() => {
    const load = async () => {
      const jobs = await getTotalJobs(timeslip);
      setTotalJobs(jobs);
      if (useBikeTypePricing) {
        const revenue = await getRevenueForTimeslip(timeslip);
        setBikeTypeRevenue(revenue);
      } else {
        setBikeTypeRevenue(undefined);
      }
      setIsLoadingJobs(false);
    };
    load();
  }, [timeslip, useBikeTypePricing]);

  const metrics = calculateProfitability(totalJobs, timeslip, revenuePerStop, costPerMile, bikeTypeRevenue);

  return (
    <TableRow>
      <TableCell className="font-medium">
        {timeslip.driver?.name || 'Unknown Driver'}
      </TableCell>
      <TableCell className="text-right">
        {isLoadingJobs ? (
          <span className="text-muted-foreground">...</span>
        ) : (
          <div className="flex items-center justify-end gap-2">
            <span className="font-semibold">{totalJobs}</span>
            {timeslip.total_jobs === null && (
              <span className="text-xs text-muted-foreground">(calc)</span>
            )}
          </div>
        )}
      </TableCell>
      <TableCell className="text-right">{timeslip.total_stops}</TableCell>
      <TableCell className="text-right">
        <Input
          type="number"
          step="0.1"
          min="0"
          placeholder="Enter miles"
          value={timeslip.mileage || ''}
          onChange={(e) => onMileageChange(timeslip.id, e.target.value)}
          className="w-24 text-right"
        />
      </TableCell>
      <TableCell className="text-right">
        £{(timeslip.total_pay || 0).toFixed(2)}
      </TableCell>
      <TableCell className="text-right">
        £{(metrics?.customAddonCosts ?? 0).toFixed(2)}
      </TableCell>
      <TableCell className="text-right text-green-600 font-medium">
        £{(metrics?.revenue ?? 0).toFixed(2)}
      </TableCell>
      <TableCell className="text-right text-orange-600">
        £{(metrics?.totalCosts ?? 0).toFixed(2)}
      </TableCell>
      <TableCell className={cn(
        "text-right font-bold",
        (metrics?.profit ?? 0) >= 0 ? "text-green-600" : "text-red-600"
      )}>
        £{(metrics?.profit ?? 0).toFixed(2)}
      </TableCell>
    </TableRow>
  );
};

export default RouteProfitabilityPage;
