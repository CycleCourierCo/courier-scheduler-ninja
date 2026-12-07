
import React, { useEffect, useState, useMemo, useCallback, memo } from "react";
import { getOrdersWithFilters, getOrdersByScheduledDate } from "@/services/orderService";
import { generateBulkCollectionLabels } from "@/utils/labelUtils";
import { Order } from "@/types/order";
import { toast } from "sonner";
import Layout from "@/components/Layout";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import OrderFilters from "@/components/OrderFilters";
import OrderListContainer from "@/components/OrderListContainer";
import DashboardHeader from "@/components/DashboardHeader";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ChevronLeft, ChevronRight, Printer, Loader2, MessageCircle } from "lucide-react";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Calendar } from "@/components/ui/calendar";
import { format } from "date-fns";
import { cn } from "@/lib/utils";
import MyTasksPanel from "@/components/tasks/MyTasksPanel";
import { hasAnyRole } from "@/lib/roles";


const Dashboard: React.FC = () => {
  const [orders, setOrders] = useState<Order[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [userRole, setUserRole] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [isLabelsDialogOpen, setIsLabelsDialogOpen] = useState(false);
  const [selectedLabelDate, setSelectedLabelDate] = useState<Date | undefined>(undefined);
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);
  const [isChaseOpen, setIsChaseOpen] = useState(false);
  const [isChasing, setIsChasing] = useState(false);
  const [filters, setFilters] = useState({
    status: [] as string[],
    search: "",
    sortBy: "created_desc",
    dateFrom: undefined as Date | undefined,
    dateTo: undefined as Date | undefined,
    customerId: undefined as string | undefined,
    bikeType: [] as string[],
    missingDates: undefined as 'sender' | 'receiver' | 'either' | undefined,
    isleOfMan: false
  });
  const { user, userProfile } = useAuth();
  const isStaff = hasAnyRole(userProfile, [
    'admin', 'loader', 'mechanic', 'driver', 'route_planner', 'sales', 'timeslip_admin', 'cs_agent', 'project_manager',
  ] as any);

  useEffect(() => {
    const fetchUserRole = async () => {
      if (!user) {
        console.log("Dashboard: No user found");
        return;
      }
      
      console.log("Dashboard: Current user:", user.id, user.email);
      
      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('role')
          .eq('id', user.id)
          .single();
        
        if (error) throw error;
        console.log("Dashboard: User role:", data?.role);
        setUserRole(data?.role || null);
      } catch (error) {
        console.error("Dashboard: Failed to fetch user role:", error);
        toast.error("Failed to fetch user role");
      }
    };

    fetchUserRole();
  }, [user]);

  const fetchOrders = useCallback(async () => {
    if (!user || userRole === null) {
      return;
    }
    
    try {
      const response = await getOrdersWithFilters({
        page: currentPage,
        pageSize: itemsPerPage,
        search: filters.search,
        status: filters.status.length > 0 ? filters.status : undefined,
        bikeType: filters.bikeType.length > 0 ? filters.bikeType : undefined,
        dateFrom: filters.dateFrom,
        dateTo: filters.dateTo,
        sortBy: filters.sortBy,
        userId: user.id,
        userRole: userRole,
        customerId: filters.customerId,
        missingDates: filters.missingDates,
        isleOfMan: filters.isleOfMan
      });
      
      setOrders(response.data);
      setTotalCount(response.count);
      setLoading(false);
    } catch (error) {
      console.error("Dashboard: Error fetching orders:", error);
      toast.error("Failed to fetch orders");
      setLoading(false);
    }
  }, [user, userRole, currentPage, itemsPerPage, filters]);

  // Fetch orders when dependencies change
  useEffect(() => {
    if (userRole !== null) {
      fetchOrders();
    }
  }, [fetchOrders, userRole]);

  const totalPages = Math.ceil(totalCount / itemsPerPage);
  const startIndex = totalCount > 0 ? (currentPage - 1) * itemsPerPage + 1 : 0;
  const endIndex = Math.min(currentPage * itemsPerPage, totalCount);

  const handleFilterChange = useCallback((newFilters: {
    status: string[];
    search: string;
    sortBy: string;
    dateFrom: Date | undefined;
    dateTo: Date | undefined;
    customerId?: string | undefined;
    bikeType?: string[];
    missingDates?: 'sender' | 'receiver' | 'either';
    isleOfMan?: boolean;
  }) => {
    setFilters({
      status: newFilters.status,
      search: newFilters.search,
      sortBy: newFilters.sortBy,
      dateFrom: newFilters.dateFrom,
      dateTo: newFilters.dateTo,
      customerId: newFilters.customerId,
      bikeType: newFilters.bikeType || [],
      missingDates: newFilters.missingDates,
      isleOfMan: !!newFilters.isleOfMan,
    });
    setCurrentPage(1); // Reset to first page when filters change
  }, []);

  const handleClearFilters = useCallback(() => {
    setFilters({ status: [], search: "", sortBy: "created_desc", dateFrom: undefined, dateTo: undefined, customerId: undefined, bikeType: [], missingDates: undefined, isleOfMan: false });
    setCurrentPage(1);
  }, []);

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
  };

  const handleItemsPerPageChange = (value: string) => {
    setItemsPerPage(parseInt(value));
    setCurrentPage(1);
  };

  const handleGenerateLabels = async () => {
    if (!selectedLabelDate || !user) return;
    setIsGeneratingPDF(true);
    try {
      const dateStr = format(selectedLabelDate, 'yyyy-MM-dd');
      const { pickupOrders } = await getOrdersByScheduledDate(dateStr, user.id);
      if (pickupOrders.length === 0) {
        toast.info("No orders found for collection on this date");
        return;
      }
      // Sort by pickup timeslot
      pickupOrders.sort((a, b) => (a.pickupTimeslot || '').localeCompare(b.pickupTimeslot || ''));
      await generateBulkCollectionLabels(pickupOrders);
      toast.success(`Generated labels for ${pickupOrders.length} order(s)`);
      setIsLabelsDialogOpen(false);
    } catch (error) {
      console.error("Label generation error:", error);
      toast.error("Failed to generate labels");
    } finally {
      setIsGeneratingPDF(false);
    }
  };

  const handleChase = async () => {
    if (!filters.missingDates || isChasing) return;
    setIsChasing(true);
    try {
      const dateToEnd = filters.dateTo ? new Date(filters.dateTo) : undefined;
      dateToEnd?.setHours(23, 59, 59, 999);
      const { data, error } = await supabase.functions.invoke('chase-missing-dates', {
        body: {
          missingDates: filters.missingDates,
          search: filters.search || undefined,
          status: filters.status.length ? filters.status : undefined,
          bikeType: filters.bikeType.length ? filters.bikeType : undefined,
          customerId: filters.customerId,
          dateFrom: filters.dateFrom?.toISOString(),
          dateTo: dateToEnd?.toISOString(),
        },
      });
      if (error) {
        const details = error instanceof FunctionsHttpError ? await error.context.text() : error.message;
        throw new Error(details);
      }
      const skipped = [
        data.waitingOnSender && `${data.waitingOnSender} waiting on sender`,
        data.awaitingWorkshop && `${data.awaitingWorkshop} in the workshop`,
        data.awaitingRepairPayment && `${data.awaitingRepairPayment} awaiting repair payment`,
        data.noPhone && `${data.noPhone} no phone`,
        data.recentlyChased && `${data.recentlyChased} chased in last 24h`,
        data.testAccount && `${data.testAccount} test account`,
      ].filter(Boolean).join(', ');
      toast.success(`Sent ${data.sent} reminder(s)${data.failed ? `, ${data.failed} failed` : ''}. Texts: ${data.smsSent ?? 0} sent${data.smsFailed ? `, ${data.smsFailed} failed` : ''}${skipped ? `. Skipped: ${skipped}` : ''}`);
      setIsChaseOpen(false);
    } catch (e) {
      console.error('chase-missing-dates failed:', e);
      toast.error('Failed to send reminders');
    } finally {
      setIsChasing(false);
    }
  };

  if (userRole === null) {
    return (
      <Layout>
        <div className="flex items-center justify-center min-h-screen">
          <div className="h-12 w-12 animate-spin rounded-full border-2 border-muted border-t-primary"></div>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="container mx-auto space-y-6 px-4 py-6">
        {isStaff && <MyTasksPanel />}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4">
          <div>
            <h1>Your orders</h1>
            <p className="text-muted-foreground">Manage your delivery orders</p>
          </div>
          <Dialog open={isLabelsDialogOpen} onOpenChange={setIsLabelsDialogOpen}>
            <DialogTrigger asChild>
              <Button variant="outline" size="sm">
                <Printer className="h-4 w-4 mr-2" />
                Print Collection Labels
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Print Collection Labels</DialogTitle>
              </DialogHeader>
              <div className="flex flex-col items-center gap-4">
                <Calendar
                  mode="single"
                  selected={selectedLabelDate}
                  onSelect={setSelectedLabelDate}
                  className={cn("p-3 pointer-events-auto")}
                />
                <Button
                  onClick={handleGenerateLabels}
                  disabled={!selectedLabelDate || isGeneratingPDF}
                  className="w-full"
                >
                  {isGeneratingPDF ? "Generating..." : "Generate Labels"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>


        <OrderFilters 
          onFilterChange={handleFilterChange} 
          initialFilters={filters}
          userRole={userRole}
        />

        {isStaff && filters.missingDates && (
          <div className="flex justify-end">
            <Button onClick={() => setIsChaseOpen(true)} disabled={isChasing}>
              {isChasing ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <MessageCircle className="h-4 w-4 mr-2" />}
              {isChasing ? "Sending…" : "Chase customers for dates"}
            </Button>
          </div>
        )}

        <Dialog open={isChaseOpen} onOpenChange={(o) => !isChasing && setIsChaseOpen(o)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Chase customers for dates</DialogTitle>
            </DialogHeader>
            <p className="text-sm text-muted-foreground">
              Send the WhatsApp dates reminder for all {totalCount} matching order(s)?
              {filters.missingDates !== 'sender' && " Receivers are only chased once the sender has set their dates."}
              {" "}Anyone chased in the last 24 hours is skipped.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" disabled={isChasing} onClick={() => setIsChaseOpen(false)}>Cancel</Button>
              <Button disabled={isChasing} onClick={handleChase}>
                {isChasing && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                {isChasing ? "Sending…" : "Send reminders"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        <OrderListContainer
          orders={orders}
          userRole={userRole}
          totalCount={totalCount}
          loading={loading}
          onClearFilters={handleClearFilters}
        />

        {totalCount > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between border-t pt-4 gap-4">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
              <div className="text-sm text-muted-foreground">
                Showing {startIndex} to {endIndex} of {totalCount} orders
              </div>
              <div className="flex items-center gap-2">
                <span className="text-sm text-muted-foreground">Rows per page:</span>
                <Select value={itemsPerPage.toString()} onValueChange={handleItemsPerPageChange}>
                  <SelectTrigger className="w-20">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="5">5</SelectItem>
                    <SelectItem value="10">10</SelectItem>
                    <SelectItem value="20">20</SelectItem>
                    <SelectItem value="50">50</SelectItem>
                    <SelectItem value="100">100</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            
            <div className="flex items-center gap-2 overflow-x-auto">
              <Button
                variant="outline"
                size="sm"
                onClick={() => handlePageChange(currentPage - 1)}
                disabled={currentPage === 1}
              >
                <ChevronLeft className="h-4 w-4" />
                Previous
              </Button>
              
              <div className="flex items-center gap-1">
                {Array.from({ length: totalPages }, (_, i) => i + 1)
                  .filter(page => {
                    // Show first page, last page, current page, and pages around current page
                    return page === 1 || 
                           page === totalPages || 
                           (page >= currentPage - 1 && page <= currentPage + 1);
                  })
                  .map((page, index, array) => {
                    // Add ellipsis if there's a gap
                    const prevPage = array[index - 1];
                    const showEllipsis = prevPage && page - prevPage > 1;
                    
                    return (
                      <div key={page} className="flex items-center">
                        {showEllipsis && (
                          <span className="px-2 text-muted-foreground">...</span>
                        )}
                        <Button
                          variant={currentPage === page ? "default" : "outline"}
                          size="sm"
                          onClick={() => handlePageChange(page)}
                          className="w-8 h-8 p-0"
                        >
                          {page}
                        </Button>
                      </div>
                    );
                  })
                }
              </div>
              
              <Button
                variant="outline"
                size="sm"
                onClick={() => handlePageChange(currentPage + 1)}
                disabled={currentPage === totalPages}
              >
                Next
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
};

export default Dashboard;
