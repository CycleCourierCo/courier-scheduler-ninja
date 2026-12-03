import React, { useState, useEffect } from "react";
import { routeTabUrl } from "@/lib/routeTabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { FolderOpen, Search, Trash2, Download, AlertTriangle, ExternalLink } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { format } from "date-fns";
import { OrderData } from "@/pages/JobScheduling";
import { getLegContact, isFerryLeg } from "@/utils/niDelivery";
import { useAuth } from "@/contexts/AuthContext";

const formatLegAddress = (a: any) =>
  [a?.street, a?.city, a?.state, a?.zipCode].filter(Boolean).join(", ");

interface SavedJobData {
  orderId: string;
  type: 'pickup' | 'delivery' | 'break';
  address: string;
  contactName: string;
  phoneNumber: string;
  order: number;
  estimatedTime?: string;
  lat?: number;
  lon?: number;
  breakDuration?: number;
  breakType?: 'lunch' | 'stop';
}

interface SavedRoute {
  id: string;
  name: string;
  job_data: SavedJobData[];
  start_time: string;
  starting_bikes: number;
  route_date?: string | null;
  created_by: string;
  created_at: string;
}

interface LoadedJob {
  orderId: string;
  type: 'pickup' | 'delivery' | 'break';
  address: string;
  contactName: string;
  phoneNumber: string;
  order: number;
  estimatedTime?: string;
  lat?: number;
  lon?: number;
  breakDuration?: number;
  breakType?: 'lunch' | 'stop';
  orderData?: OrderData;
}

// Re-hydrate orderData from current orders and re-derive stop details from
// the live order so stale snapshots don't keep old coordinates/contacts.
export const rehydrateSavedJobs = (jobData: SavedJobData[], orders: OrderData[]): LoadedJob[] =>
  (jobData || []).map(savedJob => {
    const order = orders.find(o => o.id === savedJob.orderId);
    if (!order || savedJob.type === 'break') {
      return { ...savedJob, orderData: order };
    }
    const leg = getLegContact(order, savedJob.type);
    // Ferry stops always reload at the hand-off depot, even if saved with a work address
    const isWork = (savedJob as any).addressSource === 'work' && !isFerryLeg(order, savedJob.type);
    return {
      ...savedJob,
      address: isWork ? savedJob.address : (leg.address ? formatLegAddress(leg.address) : savedJob.address),
      contactName: leg.name || savedJob.contactName,
      phoneNumber: leg.phone || savedJob.phoneNumber,
      lat: isWork ? savedJob.lat : (leg.lat ?? savedJob.lat),
      lon: isWork ? savedJob.lon : (leg.lon ?? savedJob.lon),
      ...(isFerryLeg(order, savedJob.type) ? { addressSource: 'home' } : {}),
      ...(isWork ? { homeLat: leg.lat, homeLon: leg.lon, homeAddress: leg.address ? formatLegAddress(leg.address) : undefined } : {}),
      orderData: order
    };
  });

interface LoadRouteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orders: OrderData[];
  onLoadRoute: (jobs: LoadedJob[], startTime: string, startingBikes: number, routeId?: string, routeName?: string, routeDate?: string | null) => void;
}

const LoadRouteDialog: React.FC<LoadRouteDialogProps> = ({
  open,
  onOpenChange,
  orders,
  onLoadRoute
}) => {
  const { user, userProfile } = useAuth();
  const isAdmin = ((userProfile as any)?.roles || []).includes("admin");
  const [savedRoutes, setSavedRoutes] = useState<SavedRoute[]>([]);
  const [creatorNames, setCreatorNames] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (open) {
      fetchSavedRoutes();
    }
  }, [open]);

  const fetchSavedRoutes = async () => {
    setIsLoading(true);
    try {
      const { data, error } = await supabase
        .from('saved_routes')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;

      // Parse job_data from JSON
      const routes = (data || []).map(route => ({
        ...route,
        job_data: (route.job_data as unknown as SavedJobData[]) || []
      }));

      setSavedRoutes(routes);

      // Resolve who saved each route (best effort — ignore if not visible)
      const creatorIds = Array.from(
        new Set(routes.map(r => r.created_by).filter(Boolean))
      ) as string[];
      if (creatorIds.length) {
        const { data: profiles } = await supabase
          .from('profiles')
          .select('id, name, email')
          .in('id', creatorIds);
        const map: Record<string, string> = {};
        (profiles || []).forEach((p: any) => {
          map[p.id] = p.name || p.email || '';
        });
        setCreatorNames(map);
      }
    } catch (error: any) {
      console.error("Error fetching saved routes:", error);
      toast.error(`Failed to load saved routes: ${error.message}`);
    } finally {
      setIsLoading(false);
    }
  };

  const toggleSelected = (id: string) =>
    setSelectedIds(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });

  const handleOpenSelected = () => {
    let blocked = 0;
    savedRoutes
      .filter(r => selectedIds.has(r.id))
      .forEach(r => {
        const w = window.open(routeTabUrl({ savedRouteId: r.id, routeDate: r.route_date ?? null }), '_blank');
        if (!w) blocked++;
      });
    if (blocked > 0) {
      toast.warning(`${blocked} tab(s) were blocked. Allow pop-ups for this site and try again.`);
    } else {
      setSelectedIds(new Set());
    }
  };

  const handleLoadRoute = (route: SavedRoute) => {
    const loadedJobs = rehydrateSavedJobs(route.job_data, orders);



    // Check for stale jobs (jobs that no longer exist in orders)
    const staleCount = loadedJobs.filter(j => j.type !== 'break' && !j.orderData).length;
    
    if (staleCount > 0) {
      toast.warning(`${staleCount} job(s) in this route are no longer available`);
    }

    onLoadRoute(loadedJobs, route.start_time, route.starting_bikes, route.id, route.name, route.route_date ?? null);
    onOpenChange(false);
    toast.success(`Route "${route.name}" loaded successfully`);
  };

  const handleDeleteRoute = async (routeId: string) => {
    setDeletingId(routeId);
    try {
      const { error } = await supabase
        .from('saved_routes')
        .delete()
        .eq('id', routeId);

      if (error) throw error;

      setSavedRoutes(prev => prev.filter(r => r.id !== routeId));
      toast.success("Route deleted");
    } catch (error: any) {
      console.error("Error deleting route:", error);
      toast.error(`Failed to delete route: ${error.message}`);
    } finally {
      setDeletingId(null);
    }
  };

  const filteredRoutes = savedRoutes.filter(route =>
    route.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const getJobStats = (jobData: SavedJobData[]) => {
    const collections = jobData.filter(j => j.type === 'pickup').length;
    const deliveries = jobData.filter(j => j.type === 'delivery').length;
    const total = collections + deliveries;
    return { total, collections, deliveries };
  };

  const checkRouteViability = (jobData: SavedJobData[]) => {
    const nonBreakJobs = jobData.filter(j => j.type !== 'break');
    const matchedCount = nonBreakJobs.filter(j => 
      orders.some(o => o.id === j.orderId)
    ).length;
    return {
      matchedCount,
      totalJobs: nonBreakJobs.length,
      allMatched: matchedCount === nonBreakJobs.length
    };
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[80vh]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FolderOpen className="h-5 w-5" />
            Load Saved Route
          </DialogTitle>
          <DialogDescription>
            Select a previously saved route to load
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search routes..."
              className="pl-9"
            />
          </div>

          {filteredRoutes.length > 0 && (
            <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer">
              <Checkbox
                checked={filteredRoutes.every(r => selectedIds.has(r.id))}
                onCheckedChange={(v) =>
                  setSelectedIds(prev => {
                    const next = new Set(prev);
                    filteredRoutes.forEach(r => (v ? next.add(r.id) : next.delete(r.id)));
                    return next;
                  })
                }
              />
              Select all shown
            </label>
          )}

          <ScrollArea className="h-[300px] pr-4">
            {isLoading ? (
              <div className="flex items-center justify-center h-32 text-muted-foreground">
                Loading saved routes...
              </div>
            ) : filteredRoutes.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-32 text-muted-foreground">
                <FolderOpen className="h-8 w-8 mb-2 opacity-50" />
                <p className="text-sm">
                  {searchQuery ? "No routes match your search" : "No saved routes yet"}
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {filteredRoutes.map(route => {
                  const stats = getJobStats(route.job_data);
                  const viability = checkRouteViability(route.job_data);
                  
                  return (
                    <div
                      key={route.id}
                      className="p-3 border rounded-lg hover:bg-muted/50 transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <Checkbox
                          className="mt-1"
                          checked={selectedIds.has(route.id)}
                          onCheckedChange={() => toggleSelected(route.id)}
                          aria-label={`Select ${route.name}`}
                        />
                        <div className="flex-1 min-w-0">
                          <h4 className="font-medium truncate">{route.name}</h4>
                          <div className="flex items-center gap-2 mt-1 flex-wrap">
                            <Badge variant="outline" className="text-xs">
                              {stats.total} jobs
                            </Badge>
                            <span className="text-xs text-muted-foreground">
                              {stats.collections}C / {stats.deliveries}D
                            </span>
                            {route.route_date && (
                              <Badge variant="secondary" className="text-xs">
                                {format(new Date(`${route.route_date}T12:00:00`), "EEE d MMM")}
                                {route.start_time ? ` · ${route.start_time.slice(0, 5)}` : ""}
                              </Badge>
                            )}
                            {!viability.allMatched && (
                              <Badge variant="outline" className="text-xs bg-status-waiting/10 text-status-waiting border-status-waiting/40">
                                <AlertTriangle className="h-3 w-3 mr-1" />
                                {viability.matchedCount}/{viability.totalJobs} available
                              </Badge>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground mt-1">
                            Saved by {route.created_by === user?.id ? "you" : (creatorNames[route.created_by] || "a colleague")}
                            {" · "}
                            {format(new Date(route.created_at), "MMM d, yyyy 'at' HH:mm")}
                          </p>
                        </div>
                        
                        <div className="flex items-center gap-1">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleLoadRoute(route)}
                            className="h-8"
                          >
                            <Download className="h-3 w-3 mr-1" />
                            Load
                          </Button>
                          
                          {(isAdmin || route.created_by === user?.id) && (
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-8 text-destructive hover:text-destructive hover:bg-destructive/10"
                                disabled={deletingId === route.id}
                              >
                                <Trash2 className="h-3 w-3" />
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>Delete Route</AlertDialogTitle>
                                <AlertDialogDescription>
                                  Are you sure you want to delete "{route.name}"? This action cannot be undone.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Cancel</AlertDialogCancel>
                                <AlertDialogAction
                                  onClick={() => handleDeleteRoute(route.id)}
                                  className="bg-destructive hover:bg-destructive/90"
                                >
                                  Delete
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </ScrollArea>
        </div>

        <DialogFooter className="gap-2">
          {selectedIds.size > 0 && (
            <Button onClick={handleOpenSelected}>
              <ExternalLink className="h-4 w-4 mr-1" />
              Open selected in new tabs ({selectedIds.size})
            </Button>
          )}
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default LoadRouteDialog;
