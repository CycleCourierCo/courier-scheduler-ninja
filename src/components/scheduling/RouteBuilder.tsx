import React, { useState, useEffect, useRef } from "react";
import { INSPECTION_ROUTING_LABELS, inspectionRoutingState, isInspectionDoneForRouting } from "@/lib/inspectionRouting";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { Calendar as CalendarComponent } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useIsMobile } from "@/hooks/use-mobile";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Clock, MapPin, Send, Route, GripVertical, Plus, Coffee, Edit3, Calendar, Package, PackageX, Filter, X, Wrench, Save, FolderOpen, CheckCircle, XCircle, RefreshCw, Loader2, Zap, Truck, ArrowUpDown, ChevronUp, ChevronDown, Ship, AlertCircle, Copy, Check } from "lucide-react";
import { OrderData, ShipdayVerificationResults } from "@/pages/JobScheduling";
import { toast } from "sonner";
import { notify } from "@/lib/notify";
import { supabase } from "@/integrations/supabase/client";
import { useDraggable } from "@/hooks/useDraggable";
import { useDroppable } from "@/hooks/useDroppable";
import CSVUploadButton from './CSVUploadButton';
import MultiCSVUploadButton, { UploadedFile } from './MultiCSVUploadButton';
import RouteComparisonDialog from './RouteComparisonDialog';
import CSVMatchReviewDialog from './CSVMatchReviewDialog';
import SaveRouteDialog from './SaveRouteDialog';
import LoadRouteDialog, { rehydrateSavedJobs } from './LoadRouteDialog';
import BulkRouteMessageDialog from './BulkRouteMessageDialog';
import SplitRouteDialog from './SplitRouteDialog';
import { MessageSquare, Briefcase, Home, UserRound, ArrowLeftRight } from 'lucide-react';
import { z } from "zod";
import { format, differenceInCalendarDays } from "date-fns";
import { cn } from "@/lib/utils";
import { countJobsForOrders } from "@/utils/jobUtils";
import IomBadges from "@/components/orders/IomBadges";
import { getLegContact, getFoamBadge, resolveStopCoords, isFerryLeg, pinFerryStop, stopAddressText, isFerryHandoffAddress } from "@/utils/niDelivery";
import { parseCSV, matchCSVToOrders, MatchResult, analyzeRouteViability, RouteAnalysis } from "@/utils/csvRouteParser";
import { createShipdayOrder } from "@/services/shipdayService";
import { planRouteShipdayPush } from "@/lib/shipdayRoutePush";
import { getRevenueForRouteStops, clearSpecialRatePriceCache } from "@/services/profitabilityService";
import { useAuth } from "@/contexts/AuthContext";
import { hasRole } from "@/lib/roles";
import { BikeSpaceMap, DEFAULT_VAN_SPACES_CAPACITY, formatSpaces, getOrderSpaces, useBikeSpaces } from "@/lib/bikeSpaces";
import { getGroupedBikes } from "@/utils/bikeSummary";
import {
  AddressSource,
  formatAltAddress,
  hasWorkAddress,
  parseAltLocation,
  resolveStopAddress,
} from "@/lib/altLocation";
import { uuid } from "@/lib/uuid";
import { countChannel, readSendBody, stopChannelResults, whatsappFailureDetails, type StopChannelResults, type TimeslotSendBody } from "@/lib/routeSendResults";
import { routeTabUrl, parseRouteTabParams, stashRouteStops, takeStashedRouteStops, openRouteTabs, blockedTabsMessage } from "@/lib/routeTabs";
import GuaranteedDatePanel from "./GuaranteedDatePanel";
import TimeslotRouteMap from "./TimeslotRouteMap";
import BusinessJobsOnRouteDialog from "./BusinessJobsOnRouteDialog";

// Profitability constants are shared with Generate Routes so rates stay in step.
import { COST_PER_MILE, DRIVER_HOURLY_RATE, formatGBP } from "@/lib/routeCosts";
import { isRemovableUncollectedDelivery, isRemovableNotCustomerDate } from "@/lib/routeCleanFilters";

// Location grouping radius for consolidating messages (in meters)
const describeBikes = (o: any): string => {
  const list = Array.isArray(o?.bikes) ? o.bikes : [];
  const names = list.map((b: any) => [b?.brand, b?.model].filter(Boolean).join(' ').trim()).filter(Boolean);
  if (names.length) return names.join(', ');
  return [o?.bike_brand, o?.bike_model].filter(Boolean).join(' ') || 'Bike';
};
const LOCATION_GROUPING_RADIUS_METERS = 750;

// Coordinate validation schema
const coordinateSchema = z.object({
  lat: z.number().min(-90, "Latitude must be between -90 and 90").max(90, "Latitude must be between -90 and 90"),
  lon: z.number().min(-180, "Longitude must be between -180 and 180").max(180, "Longitude must be between -180 and 180")
});

interface SelectedJob {
  orderId: string;
  type: 'pickup' | 'delivery' | 'break';
  address: string;
  contactName: string;
  phoneNumber: string;
  order: number;
  orderData?: OrderData; // The full order data for accessing bikeQuantity
  estimatedTime?: string;
  actualTime?: string;
  lat?: number;
  lon?: number;
  breakDuration?: number; // Duration in minutes for breaks
  breakType?: 'lunch' | 'stop';
  locationGroupId?: string; // Groups jobs at the same location
  isGroupedLocation?: boolean; // Indicates if this job is part of a grouped location
  groupOrder?: number; // Order within the group at the same location
}

interface RouteBuilderProps {
  orders: OrderData[];
  filterDate?: Date;
  showCollectedOnly?: boolean;
  showCollectionToday?: boolean;
  showExpiredDatesOnly?: boolean;
  showInspectedOnly?: boolean;
  jobTypeFilter?: 'all' | 'collection' | 'delivery';
  onFilterDateChange?: (date: Date | undefined) => void;
  onShowCollectedOnlyChange?: (value: boolean) => void;
  onShowCollectionTodayChange?: (value: boolean) => void;
  onShowExpiredDatesOnlyChange?: (value: boolean) => void;
  onShowInspectedOnlyChange?: (value: boolean) => void;
  initialJobs?: { orderId: string; type: 'pickup' | 'delivery' }[];
  shipdayVerification?: ShipdayVerificationResults;
  shipdayPickupAddresses?: Record<string, string>;
  /** Day each open Shipday job is planned for, keyed by Shipday id (YYYY-MM-DD). */
  shipdayExpectedDates?: Record<string, string>;
  isVerifyingShipday?: boolean;
  onVerifyVisibleShipday?: (shipdayIds: string[]) => void;
  onReVerifyShipday?: () => void;
  onSelectedJobsChange?: (jobs: { orderId: string; type: 'pickup' | 'delivery' }[]) => void;
  mapJobCommand?: MapJobCommand | null;
}

export interface MapJobCommand {
  id: number;
  action: 'add' | 'remove';
  jobs: { orderId: string; type: 'pickup' | 'delivery' }[];
}

// Safe mapping to normalize job type for edge function
// Handles both 'pickup'/'collection' terminology used across codebase
const toEdgeFunctionJobType = (t: string): 'pickup' | 'delivery' =>
  (t === 'pickup' || t === 'collection') ? 'pickup' : 'delivery';

  // JobItem component interface and component for drag and drop functionality
interface OrderComment {
  id: string;
  order_id: string;
  admin_name: string;
  comment: string;
  created_at: string;
}

interface JobItemProps {
  job: SelectedJob;
  index: number;
  onReorder: (dragIndex: number, hoverIndex: number) => void;
  onMove?: (index: number, direction: 'up' | 'down') => void;
  onMoveTo?: (index: number, position: number) => void;
  onUpdateTime?: (index: number, time: string) => void;
  isFirstStop?: boolean;
  isLastStop?: boolean;
  isRetiming?: boolean;
  onAddBreak: (afterIndex: number, breakType: 'lunch' | 'stop') => void;
  onRemove: (job: SelectedJob) => void;
  onSendGroupedTimeslotsWhatsApp?: (locationGroupId: string) => void;

  onUpdateCoordinates: (job: SelectedJob, lat: number, lon: number) => void;
  onToggleAddress?: (job: SelectedJob) => void;
  isSendingTimeslots: boolean;
  allJobs: SelectedJob[]; // To check for grouped locations
  bikeCount: number; // Current van load (spaces) at this stop
  startingBikes: number; // Starting van load (spaces)
  spaceMap: BikeSpaceMap; // Bike type -> van spaces
  vanCapacity: number; // Spaces per van
  selectedDate: Date; // NEW: Pass the selected date for availability comparison
  adminComments?: OrderComment[];
  openingHoursMap?: Record<string, any>; // Map of user_id -> opening hours
}

// Helper function to get availability badge
const getAvailabilityBadge = (
  jobType: 'pickup' | 'delivery' | 'break',
  selectedDate: Date | undefined,
  pickupDates?: string[] | null,
  deliveryDates?: string[] | null
): { text: string; color: string } | null => {
  if (!selectedDate || jobType === 'break') return null;
  
  const relevantDates = jobType === 'pickup' ? pickupDates : deliveryDates;
  
  if (!relevantDates || relevantDates.length === 0) {
    return {
      text: 'No Dates Provided',
      color: 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400'
    };
  }
  
  const selectedDateStr = format(selectedDate, 'yyyy-MM-dd');
  const isMatch = relevantDates.some(date => {
    const customerDateStr = format(new Date(date), 'yyyy-MM-dd');
    return customerDateStr === selectedDateStr;
  });
  
  if (isMatch) {
    return {
      text: 'Customer Available',
      color: 'bg-green-100 dark:bg-green-900 text-green-700 dark:text-green-300'
    };
  }

  // Expired = no customer date left on or after the route date being planned
  // (or today, if planning a past date).
  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const cutoffStr = selectedDateStr > todayStr ? selectedDateStr : todayStr;
  const allExpired = relevantDates.every(date => format(new Date(date), 'yyyy-MM-dd') < cutoffStr);
  if (allExpired) {
    return {
      text: 'Dates Expired',
      color: 'bg-red-100 dark:bg-red-900 text-red-700 dark:text-red-300'
    };
  }

  {
    return {
      text: 'Not Customer Date',
      color: 'bg-status-waiting/10 dark:bg-status-waiting/20 text-status-waiting dark:text-status-waiting'
    };
  }
};

// Helper function: how many of the customer's confirmed availability dates
// remain — dates on or after the route date being planned.
const getAvailabilityDaysLeftBadge = (
  jobType: 'pickup' | 'delivery' | 'break',
  selectedDate: Date | undefined,
  pickupDates?: string[] | null,
  deliveryDates?: string[] | null
): { text: string; color: string; icon: JSX.Element } | null => {
  if (!selectedDate || jobType === 'break') return null;

  const relevantDates = jobType === 'pickup' ? pickupDates : deliveryDates;
  if (!relevantDates || relevantDates.length === 0) return null; // "No Dates Provided" badge covers this

  const dateStrs = relevantDates.map(d => format(new Date(d), 'yyyy-MM-dd'));
  const lastDateStr = [...dateStrs].sort().pop()!;
  const routeDateStr = format(selectedDate, 'yyyy-MM-dd');
  const remaining = dateStrs.filter(d => d >= routeDateStr).length;
  const lastLabel = format(new Date(lastDateStr), 'EEE d MMM');

  if (remaining === 0) {
    return {
      text: `Availability ended (${lastLabel})`,
      color: 'bg-red-100 dark:bg-red-900 text-red-700 dark:text-red-300',
      icon: <Calendar className="h-3 w-3" />
    };
  }
  if (remaining === 1) {
    return {
      text: `1 availability date left (${lastLabel})`,
      color: lastDateStr === routeDateStr
        ? 'bg-red-100 dark:bg-red-900 text-red-700 dark:text-red-300'
        : 'bg-status-waiting/10 dark:bg-status-waiting/20 text-status-waiting dark:text-status-waiting',
      icon: <Calendar className="h-3 w-3" />
    };
  }
  return {
    text: `${remaining} availability dates left`,
    color: remaining === 2
      ? 'bg-status-waiting/10 dark:bg-status-waiting/20 text-status-waiting dark:text-status-waiting'
      : 'bg-green-100 dark:bg-green-900 text-green-700 dark:text-green-300',
    icon: <Calendar className="h-3 w-3" />
  };
};

// Helper function: how long ago the order was booked.
const getJobAgeBadge = (
  createdAt: string | null | undefined
): { text: string; color: string; icon: JSX.Element } | null => {
  if (!createdAt) return null;
  const days = differenceInCalendarDays(new Date(), new Date(createdAt));
  const text = days <= 0 ? 'Booked today' : days === 1 ? 'Booked 1 day ago' : `Booked ${days} days ago`;
  const color = days >= 7
    ? 'bg-red-100 dark:bg-red-900 text-red-700 dark:text-red-300'
    : days >= 3
    ? 'bg-status-waiting/10 dark:bg-status-waiting/20 text-status-waiting dark:text-status-waiting'
    : 'bg-muted text-muted-foreground';
  return { text, color, icon: <Clock className="h-3 w-3" /> };
};

// Helper function to get collection status badge
// Inbound Northern Ireland bikes can only be delivered on the mainland once
// they've crossed the ferry / been collected from City Air Express.
const getNiInboundBadge = (
  orderData: any,
  leg: 'pickup' | 'delivery' = 'delivery'
): { text: string; color: string; icon: JSX.Element } | null => {
  if (!orderData || orderData.ni_direction !== 'inbound') return null;
  const status = orderData.ni_inbound_status as string | null | undefined;
  if (!status) return null;

  const green = 'bg-green-100 dark:bg-green-900 text-green-700 dark:text-green-300';
  const red = 'bg-red-100 dark:bg-red-900 text-red-700 dark:text-red-300';
  const crossedAt = orderData.ni_inbound_ferry_crossed_at as string | null | undefined;
  const crossedLabel = crossedAt ? ` (${format(new Date(crossedAt), 'EEE d MMM')})` : '';
  const icon = <Ship className="h-3 w-3" />;

  if (status === 'collected_from_partner') {
    return {
      text: leg === 'pickup' ? 'Collected from partner' : 'Crossed ferry - with us',
      color: green,
      icon
    };
  }
  if (status === 'crossed_ferry') {
    if (leg === 'pickup') {
      return {
        text: `Crossed ferry - ready to collect${crossedLabel}`,
        color: green,
        icon
      };
    }
    return {
      text: `Not collected from ferry partner${crossedLabel}`,
      color: 'bg-status-waiting/10 dark:bg-status-waiting/20 text-status-waiting dark:text-status-waiting',
      icon
    };
  }
  return {
    text: 'In NI - not crossed',
    color: red,
    icon
  };
};


const getCollectionStatusBadge = (
  collectionConfirmedAt: string | null | undefined,
  orderId: string,
  deliveryIndex: number | undefined,
  allJobs: SelectedJob[],
  scheduledPickupDate?: string | null,
  orderCollected?: boolean | null,
  routeDate?: Date | undefined
): { text: string; color: string; icon: JSX.Element } => {
  // If already collected, show "Collected"
  if (collectionConfirmedAt || orderCollected === true) {
    return {
      text: 'Collected',
      color: 'bg-green-100 dark:bg-green-900 text-green-700 dark:text-green-300',
      icon: <Package className="h-3 w-3" />
    };
  }

  // Check if there's a pickup/collection job for the same order on this route
  const matchingCollection = allJobs.find(
    j => j.orderId === orderId && j.type === 'pickup'
  );
  
  if (matchingCollection && matchingCollection.order !== undefined && deliveryIndex !== undefined) {
    if (matchingCollection.order < deliveryIndex) {
      return {
        text: 'Collecting on Route',
        color: 'bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300',
        icon: <Package className="h-3 w-3" />
      };
    } else {
      return {
        text: 'Collection After Delivery!',
        color: 'bg-orange-100 dark:bg-orange-900 text-orange-700 dark:text-orange-300',
        icon: <PackageX className="h-3 w-3" />
      };
    }
  }

  // Compare the scheduled collection date against the route date being scheduled
  if (scheduledPickupDate) {
    const compareStr = format(routeDate ?? new Date(), 'yyyy-MM-dd');
    const schedStr = format(new Date(scheduledPickupDate), 'yyyy-MM-dd');
    const schedLabel = format(new Date(scheduledPickupDate), 'EEE d MMM');

    if (schedStr === compareStr) {
      return {
        text: `Collected elsewhere same day (${schedLabel})`,
        color: 'bg-orange-100 dark:bg-orange-900 text-orange-700 dark:text-orange-300',
        icon: <PackageX className="h-3 w-3" />
      };
    }

    if (schedStr < compareStr) {
      return {
        text: `Collected earlier (${schedLabel})`,
        color: 'bg-green-100 dark:bg-green-900 text-green-700 dark:text-green-300',
        icon: <Package className="h-3 w-3" />
      };
    }

    return {
      text: `Collection after delivery! (${schedLabel})`,
      color: 'bg-orange-100 dark:bg-orange-900 text-orange-700 dark:text-orange-300',
      icon: <PackageX className="h-3 w-3" />
    };
  }

  return {
    text: 'Not Collected',
    color: 'bg-red-100 dark:bg-red-900 text-red-700 dark:text-red-300',
    icon: <PackageX className="h-3 w-3" />
  };
};

// Helper function to get opening hours badge
const getOpeningHoursBadge = (
  jobType: 'pickup' | 'delivery' | 'break',
  estimatedTime: string | undefined,
  selectedDate: Date | undefined,
  profileEntry: { hours: any; email?: string | null; accounts_email?: string | null } | undefined,
  stopEmail: string | undefined | null
): { text: string; color: string } | null => {
  if (!profileEntry || !profileEntry.hours || !selectedDate || jobType === 'break') return null;

  // Only show hours when the stop's contact email matches the B2B account email
  const normalizedStop = (stopEmail || '').toLowerCase().trim();
  if (!normalizedStop) return null;
  const profileEmail = (profileEntry.email || '').toLowerCase().trim();
  const accountsEmail = (profileEntry.accounts_email || '').toLowerCase().trim();
  if (normalizedStop !== profileEmail && normalizedStop !== accountsEmail) return null;

  const openingHours = profileEntry.hours;

  const days: string[] = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const dayKey = days[selectedDate.getDay()];
  const dayData = openingHours[dayKey];
  if (!dayData) return null;

  if (!dayData.open) {
    return {
      text: `⚠️ Closed (${dayKey.slice(0, 3)})`,
      color: 'bg-red-100 dark:bg-red-900 text-red-700 dark:text-red-300'
    };
  }

  if (dayData.is24h) {
    return {
      text: '✓ Open 24h',
      color: 'bg-green-100 dark:bg-green-900 text-green-700 dark:text-green-300'
    };
  }

  if (!estimatedTime) return null;

  const timeMinutes = parseInt(estimatedTime.split(':')[0]) * 60 + parseInt(estimatedTime.split(':')[1]);
  const startMinutes = parseInt(dayData.start.split(':')[0]) * 60 + parseInt(dayData.start.split(':')[1]);
  const endMinutes = parseInt(dayData.end.split(':')[0]) * 60 + parseInt(dayData.end.split(':')[1]);

  if (timeMinutes < startMinutes || timeMinutes > endMinutes) {
    return {
      text: `⚠️ Outside Hours (${dayData.start}-${dayData.end})`,
      color: 'bg-status-waiting/10 dark:bg-status-waiting/20 text-status-waiting dark:text-status-waiting'
    };
  }

  return {
    text: `✓ Within Hours (${dayData.start}-${dayData.end})`,
    color: 'bg-green-100 dark:bg-green-900 text-green-700 dark:text-green-300'
  };
};

// Helper function to get inspection status badge
const getInspectionStatusBadge = (
  needsInspection: boolean | null | undefined,
  inspectionStatus: string | null | undefined
): { text: string; color: string; icon: JSX.Element } | null => {
  // If inspection is not required, don't show any badge
  if (!needsInspection) return null;
  const state = inspectionRoutingState(inspectionStatus);
  return {
    text: INSPECTION_ROUTING_LABELS[state],
    color: state === 'done'
      ? 'bg-green-100 dark:bg-green-900 text-green-700 dark:text-green-300'
      : 'bg-status-waiting/10 dark:bg-status-waiting/20 text-status-waiting dark:text-status-waiting',
    icon: <Wrench className="h-3 w-3" />
  };
};

interface BikeCountBadgeProps {
  orderData?: OrderData;
  bikeCount: number;
  vanCapacity: number;
  className?: string;
}

const BikeCountBadge: React.FC<BikeCountBadgeProps> = ({ orderData, bikeCount, vanCapacity, className }) => {
  const groupedBikes = getGroupedBikes({
    bikes: orderData?.bikes?.map((bike) => ({
      brand: bike?.brand || "",
      model: bike?.model || "",
      type: bike?.type || "",
      value: bike?.value || "",
    })) || [],
    bikeBrand: orderData?.bike_brand || undefined,
    bikeModel: orderData?.bike_model || undefined,
    bikeType: orderData?.bike_type || undefined,
    bikeQuantity: orderData?.bike_quantity || undefined,
  } as any);

  const hasBikes = groupedBikes.length > 0 && groupedBikes.some((b) => b.brand || b.model || b.type);
  const isMobile = useIsMobile();

  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);

  const badge = (
    <Badge
      variant="outline"
      aria-label="Show bike details"
      className={cn(
        "text-xs px-1.5 py-0 whitespace-nowrap cursor-pointer",
        bikeCount > vanCapacity ? "bg-red-100 text-red-800" : "bg-green-100 text-green-800",
        className
      )}
    >
      🚲 {formatSpaces(bikeCount)}/{formatSpaces(vanCapacity)}
    </Badge>
  );

  const details = (
    <div className="space-y-1">
      <div className="font-medium text-xs">Bike details</div>
      {hasBikes ? (
        <ul className="space-y-0.5 text-xs">
          {groupedBikes.map((bike, index) => (
            <li key={index}>
              {bike.quantity > 1 && <span className="font-medium">{bike.quantity}× </span>}
              {[bike.brand, bike.model].filter(Boolean).join(" ")}
              {bike.type && <span className="text-muted-foreground"> — {bike.type}</span>}
            </li>
          ))}
        </ul>
      ) : (
        <div className="text-xs text-muted-foreground">No bike details available</div>
      )}
      {!isMobile && (
        <div className="pt-1 text-[10px] text-muted-foreground">
          {pinned ? "Click the badge again to unpin" : "Click to keep this open"}
        </div>
      )}
    </div>
  );

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setPinned(false);
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          className="inline-flex"
          onMouseEnter={isMobile ? undefined : () => setOpen(true)}
          onMouseLeave={isMobile ? undefined : () => { if (!pinned) setOpen(false); }}
          onClick={(e) => {
            e.stopPropagation();
            if (isMobile) {
              setOpen((o) => !o);
              return;
            }
            if (pinned) {
              setPinned(false);
              setOpen(false);
            } else {
              setPinned(true);
              setOpen(true);
            }
          }}
        >
          {badge}
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        className="w-auto max-w-[16rem] p-2 z-[60]"
        onOpenAutoFocus={(e) => e.preventDefault()}
        onMouseEnter={isMobile ? undefined : () => setOpen(true)}
        onMouseLeave={isMobile ? undefined : () => { if (!pinned) setOpen(false); }}
      >
        {details}
      </PopoverContent>
    </Popover>
  );
};

interface AvailabilityDatesPopoverProps {
  jobType: 'pickup' | 'delivery' | 'break';
  selectedDate?: Date;
  pickupDates?: string[] | null;
  deliveryDates?: string[] | null;
  badge: React.ReactNode;
}

// Sorted, de-duplicated yyyy-MM-dd list of the dates the customer gave for a leg.
const normaliseAvailabilityDateStrings = (dates?: string[] | null): string[] => {
  const strs = (dates || [])
    .map((d) => {
      const parsed = new Date(d);
      return isNaN(parsed.getTime()) ? null : format(parsed, 'yyyy-MM-dd');
    })
    .filter((d): d is string => !!d);
  return [...new Set(strs)].sort();
};

// Hover (or tap on a phone) the availability badge to see the dates the customer chose.
const AvailabilityDatesPopover: React.FC<AvailabilityDatesPopoverProps> = ({
  jobType,
  selectedDate,
  pickupDates,
  deliveryDates,
  badge,
}) => {
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);

  const dateStrs = normaliseAvailabilityDateStrings(
    jobType === 'pickup' ? pickupDates : deliveryDates
  );

  // Nothing to list until the customer has given dates — leave the badge alone.
  if (dateStrs.length === 0) return <>{badge}</>;

  const plannedStr = selectedDate ? format(selectedDate, 'yyyy-MM-dd') : null;
  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const remaining = dateStrs.filter((d) => d >= todayStr).length;

  const details = (
    <div className="space-y-1">
      <div className="font-medium text-xs">
        {jobType === 'pickup' ? 'Collection dates' : 'Delivery dates'}
      </div>
      <ul className="space-y-0.5 text-xs">
        {dateStrs.map((d) => {
          const isPlanned = d === plannedStr;
          const isPast = d < todayStr && !isPlanned;
          return (
            <li key={d} className="flex items-center gap-1.5">
              <span className="flex w-3 shrink-0 justify-center">
                {isPlanned && <Check className="h-3 w-3 text-green-600" />}
              </span>
              <span
                className={cn(
                  'font-medium',
                  isPast && 'text-muted-foreground line-through',
                  isPlanned && 'text-green-700 dark:text-green-300'
                )}
              >
                {format(new Date(d), 'EEE d MMM')}
              </span>
              {isPast && <span className="text-[10px] text-muted-foreground">(past)</span>}
              {isPlanned && <span className="text-[10px] text-muted-foreground">this day</span>}
            </li>
          );
        })}
      </ul>
      <div className="pt-1 text-[10px] text-muted-foreground">
        {dateStrs.length} {dateStrs.length === 1 ? 'date' : 'dates'} · {remaining} still ahead
      </div>
      {!isMobile && (
        <div className="text-[10px] text-muted-foreground">
          {pinned ? 'Click the badge again to unpin' : 'Click to keep this open'}
        </div>
      )}
    </div>
  );

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setPinned(false);
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Show the dates the customer chose"
          className="inline-flex"
          onMouseEnter={isMobile ? undefined : () => setOpen(true)}
          onMouseLeave={isMobile ? undefined : () => { if (!pinned) setOpen(false); }}
          onClick={(e) => {
            e.stopPropagation();
            if (isMobile) {
              setOpen((o) => !o);
              return;
            }
            if (pinned) {
              setPinned(false);
              setOpen(false);
            } else {
              setPinned(true);
              setOpen(true);
            }
          }}
        >
          {badge}
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        className="w-auto max-w-[16rem] p-2 z-[60]"
        onOpenAutoFocus={(e) => e.preventDefault()}
        onMouseEnter={isMobile ? undefined : () => setOpen(true)}
        onMouseLeave={isMobile ? undefined : () => { if (!pinned) setOpen(false); }}
      >
        {details}
      </PopoverContent>
    </Popover>
  );
};

// One-tap copy button for an address, with a brief "Copied" tick.
const CopyAddressButton: React.FC<{ text: string }> = ({ text }) => {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      data-nodrag
      aria-label="Copy address"
      title="Copy address"
      className="inline-flex h-4 w-4 items-center justify-center rounded text-muted-foreground hover:text-foreground shrink-0"
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        navigator.clipboard.writeText(text).catch(() => {});
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? <Check className="h-3 w-3 text-green-600" /> : <Copy className="h-3 w-3" />}
    </button>
  );
};

// Address text that can be selected/copied instead of starting a drag.
const CopyableAddress: React.FC<{ text: string; className?: string }> = ({ text, className }) => (
  <span className="inline-flex items-start gap-1 min-w-0" data-nodrag>
    <span data-nodrag className={`select-text cursor-text break-words min-w-0 ${className || ''}`}>{text}</span>
    <CopyAddressButton text={text} />
  </span>
);

const JobItem: React.FC<JobItemProps> = ({
  job, 
  index, 
  onReorder, 
  onMove,
  onMoveTo,
  onUpdateTime,
  isFirstStop,
  isLastStop,
  isRetiming,
  onAddBreak, 
  onRemove, 
  onSendGroupedTimeslotsWhatsApp,

  onUpdateCoordinates,
  onToggleAddress,
  isSendingTimeslots,
  allJobs,
  bikeCount,
  startingBikes,
  spaceMap,
  vanCapacity,
  selectedDate,
  adminComments = [],
  openingHoursMap = {}
}) => {
  const { dragRef, isDragging } = useDraggable({
    type: 'job',
    item: { job, index }
  });

  const { dropRef } = useDroppable({
    accept: 'job',
    onDrop: (item: { job: SelectedJob; index: number }) => {
      if (item.index !== index) {
        onReorder(item.index, index);
      }
    }
  });

  // Combine refs for drag and drop
  const combinedRef = (el: HTMLDivElement | null) => {
    if (dragRef) dragRef.current = el;
    if (dropRef) dropRef.current = el;
  };

  // Typed stop position (kept in step with the stop's current number)
  const totalStops = allJobs.length;
  const [positionInput, setPositionInput] = useState(String(job.order));
  useEffect(() => {
    setPositionInput(String(job.order));
  }, [job.order]);

  // Check if this job is part of a group and get all jobs in the same group
  const groupedJobs = job.isGroupedLocation && job.locationGroupId 
    ? allJobs.filter(j => j.locationGroupId === job.locationGroupId && j.type !== 'break')
    : [job];

  // Only render the card for the first job in a group (to avoid duplicates)
  const isFirstInGroup = !job.isGroupedLocation || job.groupOrder === 1;
  
  if (!isFirstInGroup) {
    return null; // Don't render duplicate cards for grouped jobs
  }

  return (
    <div className="space-y-2">
      <div 
        ref={combinedRef}
        className={`flex items-start justify-between p-2 bg-background border rounded-lg transition-opacity ${
          isDragging ? 'opacity-50' : ''
        } hover:shadow-md gap-2`}
      >
        <div className="flex items-start gap-2 min-w-0 flex-1">
          <div className="flex flex-col items-center flex-shrink-0">
            <GripVertical className="h-4 w-4 text-muted-foreground cursor-grab mt-0.5" />
            {onMove && (
              <div className="flex flex-col">
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label="Move stop up"
                  title="Move stop up"
                  className="h-5 w-5 p-0"
                  disabled={!!isFirstStop || !!isRetiming}
                  onClick={(e) => { e.stopPropagation(); onMove(index, 'up'); }}
                >
                  <ChevronUp className="h-3.5 w-3.5" />
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label="Move stop down"
                  title="Move stop down"
                  className="h-5 w-5 p-0"
                  disabled={!!isLastStop || !!isRetiming}
                  onClick={(e) => { e.stopPropagation(); onMove(index, 'down'); }}
                >
                  <ChevronDown className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}
          </div>
          {onMoveTo ? (
            <input
              type="number"
              min={1}
              max={totalStops || undefined}
              value={positionInput}
              disabled={!!isRetiming}
              aria-label="Stop position"
              title="Type a position to move this stop"
              className="h-6 w-12 flex-shrink-0 rounded border bg-background px-1 text-center text-xs"
              draggable={false}
              onPointerDown={(e) => e.stopPropagation()}
              onDragStart={(e) => { e.preventDefault(); e.stopPropagation(); }}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => setPositionInput(e.target.value)}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              }}
              onBlur={() => {
                const next = parseInt(positionInput, 10);
                if (!Number.isNaN(next) && next >= 1 && (!totalStops || next <= totalStops) && next !== job.order) {
                  onMoveTo(index, next);
                } else {
                  setPositionInput(String(job.order));
                }
              }}
            />
          ) : (
            <Badge variant="outline" className="flex-shrink-0 text-xs">#{job.order}</Badge>
          )}
          <div className="flex-1 min-w-0">
            {groupedJobs.length > 1 ? (
              // Multiple jobs at same location
              <div className="space-y-1.5">
                <p className="text-xs font-medium">📍 Multiple stops</p>
                <p className="text-xs text-muted-foreground min-w-0"><CopyableAddress text={job.address} /></p>
                <div className="space-y-1">
                  {(() => {
                    // Sort grouped jobs: deliveries first, then pickups
                    const sortedJobs = [...groupedJobs].sort((a, b) => {
                      if (a.type === 'delivery' && b.type === 'pickup') return -1;
                      if (a.type === 'pickup' && b.type === 'delivery') return 1;
                      return 0;
                    });
                    
                    // Calculate the actual starting bike count for this grouped stop
                    // bikeCount is the final count AFTER the entire stop, so work backwards
                    const totalDeliveries = groupedJobs
                      .filter(j => j.type === 'delivery')
                      .reduce((sum, j) => sum + getOrderSpaces(j.orderData, spaceMap), 0);
                    const totalPickups = groupedJobs
                      .filter(j => j.type === 'pickup')
                      .reduce((sum, j) => sum + getOrderSpaces(j.orderData, spaceMap), 0);
                    
                    let runningBikeCount = bikeCount + totalDeliveries - totalPickups;
                    
                    return sortedJobs.map((groupedJob, idx) => {
                      const quantity = getOrderSpaces(groupedJob.orderData, spaceMap);
                      
                      // Calculate van load after this job
                      if (groupedJob.type === 'delivery') {
                        runningBikeCount -= quantity;
                      } else if (groupedJob.type === 'pickup') {
                        runningBikeCount += quantity;
                      }
                      
                      const bikeCountAfterJob = runningBikeCount;
                      
                      // Get badges for this grouped job
                      const availabilityBadge = getAvailabilityBadge(
                        groupedJob.type,
                        selectedDate,
                        groupedJob.orderData?.pickup_date,
                        groupedJob.orderData?.delivery_date
                      );
                      
                      const collectionBadge = groupedJob.type === 'delivery' 
                        ? getCollectionStatusBadge(
                            groupedJob.orderData?.collection_confirmation_sent_at,
                            groupedJob.orderId,
                            job.order,
                            allJobs,
                            groupedJob.orderData?.scheduled_pickup_date,
                            groupedJob.orderData?.order_collected,
                            selectedDate
                          )
                        : null;
                    
                      return (
                        <div key={`${groupedJob.orderId}-${groupedJob.type}`} className="space-y-1 pl-1.5 border-l border-muted">
                          {/* Job info row */}
                          <div className="flex items-center gap-1 flex-wrap">
                            <Badge variant={groupedJob.type === 'pickup' ? 'default' : 'secondary'} className="text-xs px-1 py-0">
                              {groupedJob.type === 'pickup' ? 'Col' : 'Del'}
                            </Badge>
                            <span className="text-xs font-medium truncate">{groupedJob.contactName}</span>
                            <BikeCountBadge
                              orderData={groupedJob.orderData}
                              bikeCount={bikeCountAfterJob}
                              vanCapacity={vanCapacity}
                              className="px-1 py-0"
                            />
                          </div>
                          
                          {/* Badges row */}
                          <div className="flex gap-1 flex-wrap">
                            {availabilityBadge && (
                              <AvailabilityDatesPopover
                                jobType={groupedJob.type}
                                selectedDate={selectedDate}
                                pickupDates={groupedJob.orderData?.pickup_date}
                                deliveryDates={groupedJob.orderData?.delivery_date}
                                badge={
                                  <Badge className={`text-xs px-1.5 py-0 ${availabilityBadge.color}`}>
                                    {availabilityBadge.text}
                                  </Badge>
                                }
                              />
                            )}
                            {collectionBadge && (
                              <Badge className={`text-xs px-1.5 py-0 flex items-center gap-1 ${collectionBadge.color}`}>
                                {collectionBadge.icon}
                                {collectionBadge.text}
                              </Badge>
                            )}
                            {/* Job Age Badge */}
                            {(() => {
                              const ageBadge = getJobAgeBadge(groupedJob.orderData?.created_at);
                              return ageBadge ? (
                                <Badge className={`text-xs px-1.5 py-0 flex items-center gap-1 ${ageBadge.color}`}>
                                  {ageBadge.icon}
                                  {ageBadge.text}
                                </Badge>
                              ) : null;
                            })()}
                            {/* Days of Availability Left Badge */}
                            {(() => {
                              const daysLeftBadge = getAvailabilityDaysLeftBadge(
                                groupedJob.type,
                                selectedDate,
                                groupedJob.orderData?.pickup_date,
                                groupedJob.orderData?.delivery_date
                              );
                              return daysLeftBadge ? (
                                <Badge className={`text-xs px-1.5 py-0 flex items-center gap-1 ${daysLeftBadge.color}`}>
                                  {daysLeftBadge.icon}
                                  {daysLeftBadge.text}
                                </Badge>
                              ) : null;
                            })()}
                            {/* Northern Ireland ferry status (inbound deliveries + ferry hand-off collections) */}
                            {(groupedJob.type === 'delivery' || isFerryLeg(groupedJob.orderData, 'pickup')) && (() => {
                              const niBadge = getNiInboundBadge(groupedJob.orderData, groupedJob.type === 'pickup' ? 'pickup' : 'delivery');
                              return niBadge ? (
                                <Badge className={`text-xs px-1.5 py-0 flex items-center gap-1 ${niBadge.color}`}>
                                  {niBadge.icon}
                                  {niBadge.text}
                                </Badge>
                              ) : null;
                            })()}

                            <IomBadges order={groupedJob.orderData} className="text-xs px-1.5 py-0" />
                            {/* Inspection Badge */}
                            {(() => {
                              const inspectionBadge = getInspectionStatusBadge(groupedJob.orderData?.needs_inspection, groupedJob.orderData?.inspection_status);
                              return inspectionBadge ? (
                                <Badge className={`text-xs px-1.5 py-0 flex items-center gap-1 ${inspectionBadge.color}`}>
                                  {inspectionBadge.icon}
                                  {inspectionBadge.text}
                                </Badge>
                              ) : null;
                            })()}
                            {/* Opening Hours Badge */}
                            {(() => {
                              const stopEmail = groupedJob.type === 'pickup' ? groupedJob.orderData?.sender?.email : groupedJob.orderData?.receiver?.email;
                              const hoursBadge = getOpeningHoursBadge(groupedJob.type, groupedJob.estimatedTime, selectedDate, openingHoursMap[groupedJob.orderData?.user_id], stopEmail);
                              return hoursBadge ? (
                                <Badge className={`text-xs px-1.5 py-0 ${hoursBadge.color}`}>
                                  {hoursBadge.text}
                                </Badge>
                              ) : null;
                            })()}
                            {/* Foam Badge (Northern Ireland deliveries) */}
                            {(() => {
                              const foamBadge = getFoamBadge(groupedJob.orderData, groupedJob.type);
                              return foamBadge ? (
                                <Badge className={`text-xs px-1.5 py-0 ${foamBadge.color}`}>
                                  {foamBadge.text}
                                </Badge>
                              ) : null;
                            })()}
                          </div>
                          {getFoamBadge(groupedJob.orderData, groupedJob.type) && groupedJob.orderData?.receiver?.address && (
                            <p className="text-[10px] text-muted-foreground" data-nodrag>
                              <span data-nodrag className="select-text cursor-text">Final destination: {groupedJob.orderData.receiver.name} — {[groupedJob.orderData.receiver.address.street, groupedJob.orderData.receiver.address.city, groupedJob.orderData.receiver.address.zipCode].filter(Boolean).join(', ')}</span>
                              <CopyAddressButton text={[groupedJob.orderData.receiver.address.street, groupedJob.orderData.receiver.address.city, groupedJob.orderData.receiver.address.zipCode].filter(Boolean).join(', ')} />
                            </p>
                          )}
                          {groupedJob.orderData?.delivery_instructions && (
                            <p className="text-xs text-muted-foreground mt-1 whitespace-pre-wrap">📋 {groupedJob.orderData.delivery_instructions}</p>
                          )}
                          {groupedJob.type === 'pickup' && groupedJob.orderData?.sender_notes && (
                            <p className="text-xs text-muted-foreground whitespace-pre-wrap">📝 {groupedJob.orderData.sender_notes}</p>
                          )}
                          {groupedJob.type === 'delivery' && groupedJob.orderData?.receiver_notes && (
                            <p className="text-xs text-muted-foreground whitespace-pre-wrap">📝 {groupedJob.orderData.receiver_notes}</p>
                          )}
                          {adminComments.filter(c => c.order_id === groupedJob.orderId).map(c => (
                            <p key={c.id} className="text-xs text-muted-foreground whitespace-pre-wrap">💬 {c.admin_name}: {c.comment}</p>
                          ))}
                        </div>
                      );
                    });
                  })()}
                </div>
              </div>
            ) : (
              // Single job
              <div className="space-y-0.5">
                <p className="text-xs font-medium truncate">{job.contactName}</p>
                <p className="text-xs text-muted-foreground min-w-0"><CopyableAddress text={job.address} /></p>
                <div className="flex gap-1 flex-wrap items-center">
                  {job.type === 'break' ? (
                    <Badge variant="outline" className="text-xs bg-orange-100 text-orange-800 px-1.5 py-0">
                      {job.breakType === 'lunch' ? '🍽️ Lunch' : '☕ Stop'} ({job.breakDuration}min)
                    </Badge>
                  ) : (
                    <>
                      {/* Job Type Badge */}
                      <Badge variant={job.type === 'pickup' ? 'default' : 'secondary'} className="text-xs px-1.5 py-0">
                        {job.type === 'pickup' ? 'Collection' : 'Delivery'}
                      </Badge>
                      
                      {/* Bike Count Badge */}
                      <BikeCountBadge
                        orderData={job.orderData}
                        bikeCount={bikeCount}
                        vanCapacity={vanCapacity}
                      />
                      
                      {/* Availability Badge */}
                      {(() => {
                        const availabilityBadge = getAvailabilityBadge(
                          job.type,
                          selectedDate,
                          job.orderData?.pickup_date,
                          job.orderData?.delivery_date
                        );
                        return availabilityBadge ? (
                          <AvailabilityDatesPopover
                            jobType={job.type}
                            selectedDate={selectedDate}
                            pickupDates={job.orderData?.pickup_date}
                            deliveryDates={job.orderData?.delivery_date}
                            badge={
                              <Badge className={`text-xs px-1.5 py-0 ${availabilityBadge.color}`}>
                                {availabilityBadge.text}
                              </Badge>
                            }
                          />
                        ) : null;
                      })()}

                      {/* Collection Status Badge (only for deliveries) */}
                      {job.type === 'delivery' && (() => {
                        const collectionBadge = getCollectionStatusBadge(
                          job.orderData?.collection_confirmation_sent_at,
                          job.orderId,
                          job.order,
                          allJobs,
                          job.orderData?.scheduled_pickup_date,
                          job.orderData?.order_collected,
                          selectedDate
                        );
                        return collectionBadge ? (
                          <Badge className={`text-xs px-1.5 py-0 flex items-center gap-1 ${collectionBadge.color}`}>
                            {collectionBadge.icon}
                            {collectionBadge.text}
                          </Badge>
                        ) : null;
                      })()}

                      {/* Job Age Badge */}
                      {(() => {
                        const ageBadge = getJobAgeBadge(job.orderData?.created_at);
                        return ageBadge ? (
                          <Badge className={`text-xs px-1.5 py-0 flex items-center gap-1 ${ageBadge.color}`}>
                            {ageBadge.icon}
                            {ageBadge.text}
                          </Badge>
                        ) : null;
                      })()}

                      {/* Days of Availability Left Badge */}
                      {(() => {
                        const daysLeftBadge = getAvailabilityDaysLeftBadge(
                          job.type,
                          selectedDate,
                          job.orderData?.pickup_date,
                          job.orderData?.delivery_date
                        );
                        return daysLeftBadge ? (
                          <Badge className={`text-xs px-1.5 py-0 flex items-center gap-1 ${daysLeftBadge.color}`}>
                            {daysLeftBadge.icon}
                            {daysLeftBadge.text}
                          </Badge>
                        ) : null;
                      })()}
                      

                      {/* Northern Ireland ferry status (inbound deliveries + ferry hand-off collections) */}
                      {(job.type === 'delivery' || isFerryLeg(job.orderData, 'pickup')) && (() => {
                        const niBadge = getNiInboundBadge(job.orderData, job.type === 'pickup' ? 'pickup' : 'delivery');
                        return niBadge ? (
                          <Badge className={`text-xs px-1.5 py-0 flex items-center gap-1 ${niBadge.color}`}>
                            {niBadge.icon}
                            {niBadge.text}
                          </Badge>
                        ) : null;
                      })()}
                      
                      {/* Inspection Status Badge */}
                      {(() => {
                        const inspectionBadge = getInspectionStatusBadge(job.orderData?.needs_inspection, job.orderData?.inspection_status);
                        return inspectionBadge ? (
                          <Badge className={`text-xs px-1.5 py-0 flex items-center gap-1 ${inspectionBadge.color}`}>
                            {inspectionBadge.icon}
                            {inspectionBadge.text}
                          </Badge>
                        ) : null;
                      })()}
                      
                      {/* Opening Hours Badge */}
                      {(() => {
                        const stopEmail = job.type === 'pickup' ? job.orderData?.sender?.email : job.orderData?.receiver?.email;
                        const hoursBadge = getOpeningHoursBadge(job.type, job.estimatedTime, selectedDate, openingHoursMap[job.orderData?.user_id], stopEmail);
                        return hoursBadge ? (
                          <Badge className={`text-xs px-1.5 py-0 ${hoursBadge.color}`}>
                            {hoursBadge.text}
                          </Badge>
                        ) : null;
                      })()}

                      <IomBadges order={job.orderData} className="text-xs px-1.5 py-0" />
                      {/* Foam Badge (Northern Ireland deliveries) */}
                      {(() => {
                        const foamBadge = getFoamBadge(job.orderData, job.type);
                        return foamBadge ? (
                          <Badge className={`text-xs px-1.5 py-0 ${foamBadge.color}`}>
                            {foamBadge.text}
                          </Badge>
                        ) : null;
                      })()}

                      {/* Alternative address (workplace / neighbour) */}
                      {(job as any).altAddressText && (
                        (job as any).addressSource === 'work' ? (
                          <Badge className="text-xs px-1.5 py-0 bg-blue-100 text-blue-800 flex items-center gap-1 max-w-full whitespace-normal">
                            <Briefcase className="h-3 w-3 shrink-0" />
                            Going to: Work address
                          </Badge>
                        ) : (
                          <Badge variant="secondary" className="text-xs px-1.5 py-0 flex items-center gap-1 max-w-full whitespace-normal">
                            <Home className="h-3 w-3 shrink-0" />
                            Going to: Home address
                          </Badge>
                        )
                      )}
                      {(job as any).altAddressText && (job as any).addressSource !== 'work' && (
                        <Badge variant="outline" className="text-xs px-1.5 py-0 text-muted-foreground">
                          Work address on file
                        </Badge>
                      )}
                      {(job as any).neighbourNumber && (
                        <Badge className="text-xs px-1.5 py-0 bg-status-waiting/10 text-status-waiting flex items-center gap-1">
                          <UserRound className="h-3 w-3 shrink-0" />
                          Leave with neighbour: {(job as any).neighbourNumber}
                        </Badge>
                      )}
                      {(job as any).altAddressText && onToggleAddress && (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-6 px-2 text-[11px] gap-1"
                              onClick={() => onToggleAddress(job)}
                            >
                              <ArrowLeftRight className="h-3 w-3" />
                              Switch to {(job as any).addressSource === 'work' ? 'home' : 'work'} address
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent side="top" className="max-w-xs text-xs">
                            {(job as any).addressSource === 'work' ? (
                              <>
                                <div className="font-medium">Currently visiting the work address</div>
                                <div className="text-muted-foreground">{(job as any).altAddressText}</div>
                                <div className="mt-1">Switch to visit the home address instead.</div>
                              </>
                            ) : (
                              <>
                                <div className="font-medium">Currently visiting the home address</div>
                                <div className="text-muted-foreground">Work address: {(job as any).altAddressText}</div>
                                <div className="mt-1">The arrival time falls outside the customer's work hours for this date, so home was chosen automatically.</div>
                              </>
                            )}
                          </TooltipContent>
                        </Tooltip>
                      )}

                    </>
                  )}

                </div>
                {job.type !== 'break' && (
                  <>
                    {getFoamBadge(job.orderData, job.type) && job.orderData?.receiver?.address && (
                      <p className="text-[10px] text-muted-foreground" data-nodrag>
                        <span data-nodrag className="select-text cursor-text">Final destination: {job.orderData.receiver.name} — {[job.orderData.receiver.address.street, job.orderData.receiver.address.city, job.orderData.receiver.address.zipCode].filter(Boolean).join(', ')}</span>
                        <CopyAddressButton text={[job.orderData.receiver.address.street, job.orderData.receiver.address.city, job.orderData.receiver.address.zipCode].filter(Boolean).join(', ')} />
                      </p>
                    )}
                    {job.orderData?.delivery_instructions && (
                      <p className="text-xs text-muted-foreground mt-1 whitespace-pre-wrap">📋 {job.orderData.delivery_instructions}</p>
                    )}
                    {job.type === 'pickup' && job.orderData?.sender_notes && (
                      <p className="text-xs text-muted-foreground whitespace-pre-wrap">📝 {job.orderData.sender_notes}</p>
                    )}
                    {job.type === 'delivery' && job.orderData?.receiver_notes && (
                      <p className="text-xs text-muted-foreground whitespace-pre-wrap">📝 {job.orderData.receiver_notes}</p>
                    )}
                    {adminComments.filter(c => c.order_id === job.orderId).map(c => (
                      <p key={c.id} className="text-xs text-muted-foreground whitespace-pre-wrap">💬 {c.admin_name}: {c.comment}</p>
                    ))}
                  </>
                )}
              </div>
            )}
          </div>
        </div>
        
        <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
          {job.estimatedTime && (
            onUpdateTime ? (
              <div
                className="flex items-center gap-1 border rounded-md px-1.5 py-0.5 bg-background"
                title="Change this stop's time — later stops are re-timed"
                onClick={(e) => e.stopPropagation()}
              >
                <Clock className="h-3 w-3 text-muted-foreground" />
                <Input
                  type="time"
                  value={job.estimatedTime}
                  disabled={!!isRetiming}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (/^\d{2}:\d{2}$/.test(v)) onUpdateTime(index, v);
                  }}
                  className="h-6 w-[76px] border-0 p-0 text-xs shadow-none focus-visible:ring-0"
                />
              </div>
            ) : (
              <Badge variant="outline" className="flex items-center gap-1 text-xs px-1.5 py-0">
                <Clock className="h-3 w-3" />
                {job.estimatedTime}
              </Badge>
            )
          )}
          {job.estimatedTime && job.estimatedTime > '20:30' && (
            <Badge variant="destructive" className="text-xs px-1.5 py-0">After 8:30pm</Badge>
          )}
          
          <div className="flex flex-wrap gap-1 justify-end">
            {job.type !== 'break' && !job.lat && !job.lon && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  const lat = prompt('Enter latitude:');
                  const lon = prompt('Enter longitude:');
                  if (lat && lon && !isNaN(Number(lat)) && !isNaN(Number(lon))) {
                    onUpdateCoordinates(job, Number(lat), Number(lon));
                  }
                }}
                className="flex items-center gap-1 text-orange-600 hover:text-orange-700 h-7 text-xs px-2"
              >
                <Edit3 className="h-3 w-3" />
                Coords
              </Button>
            )}
            
            {job.type !== 'break' && (job.lat && job.lon) && (
              job.isGroupedLocation && job.locationGroupId && onSendGroupedTimeslotsWhatsApp && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => onSendGroupedTimeslotsWhatsApp!(job.locationGroupId!)}
                  disabled={isSendingTimeslots || !job.estimatedTime}
                  className="flex items-center gap-1 text-purple-600 hover:text-purple-700 h-7 text-xs px-2"
                >
                  <MessageSquare className="h-3 w-3" />
                  WA
                </Button>
              )
            )}

            
            <Button
              size="sm"
              variant="outline"
              onClick={() => onRemove(job)}
              className="text-red-600 hover:text-red-700 h-7 w-7 p-0"
            >
              ×
            </Button>
          </div>
        </div>
      </div>
      
      {/* Add break buttons after each job - only show if not at Lawden Road */}
      {!job.address.toLowerCase().includes('lawden road') && (
        <div className="flex gap-1 ml-6">
          <Button 
            onClick={() => onAddBreak(index, 'lunch')} 
            variant="ghost" 
            size="sm"
            className="text-xs h-6 px-2"
          >
            + Lunch
          </Button>
          <Button 
            onClick={() => onAddBreak(index, 'stop')} 
            variant="ghost" 
            size="sm"
            className="text-xs h-6 px-2"
          >
            + Stop
          </Button>
        </div>
      )}
    </div>
  );
};

/** Saved pin for a stop: the work address when the stop uses it, else the order's home/ferry coords. */
const savedStopCoords = (job: any): { lat: number | null; lon: number | null } => {
  const isFerry = job?.orderData && isFerryLeg(job.orderData, job.type);
  if (!isFerry && job?.addressSource === 'work' && job.lat != null && job.lon != null) return { lat: job.lat, lon: job.lon };
  return job?.orderData ? resolveStopCoords(job.orderData, job.type) : { lat: null, lon: null };
};

const RouteBuilder: React.FC<RouteBuilderProps> = ({ 
  orders, 
  filterDate: externalFilterDate,
  showCollectedOnly: externalShowCollectedOnly,
  showCollectionToday: externalShowCollectionToday,
  showExpiredDatesOnly: externalShowExpiredDatesOnly,
  showInspectedOnly: externalShowInspectedOnly,
  jobTypeFilter = 'all',
  onFilterDateChange,
  onShowCollectedOnlyChange,
  onShowCollectionTodayChange,
  onShowExpiredDatesOnlyChange,
  onShowInspectedOnlyChange,
  initialJobs,
  shipdayVerification = {},
  shipdayPickupAddresses = {},
  shipdayExpectedDates = {},
  isVerifyingShipday = false,
  onVerifyVisibleShipday,
  onReVerifyShipday,
  onSelectedJobsChange,
  mapJobCommand
}) => {
  const [isMobile, setIsMobile] = useState<boolean | undefined>(undefined);
  const [selectedJobs, setSelectedJobs] = useState<SelectedJob[]>([]);
  const [orderList, setOrderList] = useState<OrderData[]>(orders);

  // Keep internal orderList in sync with parent-provided orders (useQuery refreshes, refetches, etc.)
  React.useEffect(() => {
    setOrderList(orders);
  }, [orders]);
  const [showTimeslotDialog, setShowTimeslotDialog] = useState(false);
  const [routeStats, setRouteStats] = useState<{ endTime: string; distanceMiles: number; durationMinutes: number } | null>(null);
  // Only the newest timeslot calculation may save its result.
  const calcRunRef = React.useRef(0);
  const [isCalculating, setIsCalculating] = useState(false);
  const [calcProgress, setCalcProgress] = useState({ done: 0, total: 0 });
  const legCacheRef = React.useRef(new Map<string, { minutes: number; meters: number }>());
  const timeslotMapStops = React.useMemo(
    () => selectedJobs.map((job) => ({
      ...job,
      trackingNumber: job.orderData?.tracking_number,
    })),
    [selectedJobs],
  );
  const { userProfile } = useAuth();
  const isAdmin = hasRole(userProfile, 'admin');
  const [profitability, setProfitability] = useState<{
    revenue: number;
    mileageCost: number;
    driverPay: number;
    totalCost: number;
    profit: number;
    stopCount: number;
    orderCount: number;
  } | null>(null);

  // Recalculate route profitability whenever the route or its stats change (admin only)
  useEffect(() => {
    if (!isAdmin) {
      setProfitability(null);
      return;
    }
    const stops = selectedJobs
      .filter(j => j.type !== 'break')
      .map(j => ({ orderId: j.orderId, type: j.type }));
    if (stops.length === 0 || !routeStats) {
      setProfitability(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        clearSpecialRatePriceCache();
        const { revenue, stopCount, orderCount } = await getRevenueForRouteStops(stops);
        const mileageCost = routeStats.distanceMiles * COST_PER_MILE;
        const driverPay = (routeStats.durationMinutes / 60) * DRIVER_HOURLY_RATE;
        const totalCost = mileageCost + driverPay;
        const profit = revenue - totalCost;
        if (!cancelled) {
          setProfitability({ revenue, mileageCost, driverPay, totalCost, profit, stopCount, orderCount });
        }
      } catch (e) {
        if (!cancelled) setProfitability(null);
      }
    })();
    return () => { cancelled = true; };
  }, [selectedJobs, routeStats, isAdmin]);
  const [showCoordinateDialog, setShowCoordinateDialog] = useState(false);
  const [coordinateJobToUpdate, setCoordinateJobToUpdate] = useState<{orderId: string, type: 'pickup' | 'delivery', contactName: string, address: string} | null>(null);
  const [coordinateInputs, setCoordinateInputs] = useState({ lat: '', lon: '' });
  const [startTime, setStartTime] = useState("09:00");
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [startingBikes, setStartingBikes] = useState<number>(0);
  const { data: bikeSpacesData } = useBikeSpaces();
  const spaceMap: BikeSpaceMap = bikeSpacesData?.spaceMap ?? {};
  const vanCapacity = bikeSpacesData?.capacity ?? DEFAULT_VAN_SPACES_CAPACITY;
  const [isSendingTimeslots, setIsSendingTimeslots] = useState(false);
  const [isRetiming, setIsRetiming] = useState(false);
  const [adminComments, setAdminComments] = useState<Record<string, OrderComment[]>>({});
  const [profileOpeningHours, setProfileOpeningHours] = useState<Record<string, any>>({});
  // CSV upload states
  const [csvMatchResults, setCsvMatchResults] = useState<MatchResult[]>([]);
  const [showCsvReviewDialog, setShowCsvReviewDialog] = useState(false);
  const [isProcessingCsv, setIsProcessingCsv] = useState(false);
  
  // Multi-CSV comparison states
  const [routeAnalyses, setRouteAnalyses] = useState<RouteAnalysis[]>([]);
  const [showRouteComparisonDialog, setShowRouteComparisonDialog] = useState(false);
  const [isAnalyzingRoutes, setIsAnalyzingRoutes] = useState(false);
  
  // Save/Load route states
  const [showSaveRouteDialog, setShowSaveRouteDialog] = useState(false);
  // True when the save popup was opened by "Send All Timeslots": save first, then send
  const [saveBeforeSend, setSaveBeforeSend] = useState(false);
  const [showLoadRouteDialog, setShowLoadRouteDialog] = useState(false);
  const [showBusinessOnRoute, setShowBusinessOnRoute] = useState(false);
  const [bulkMessageOpen, setBulkMessageOpen] = useState(false);
  const [currentRouteId, setCurrentRouteId] = useState<string | null>(null);
  const [currentRouteName, setCurrentRouteName] = useState<string | null>(null);
  
  // Filter states - use external state if provided, otherwise use internal state
  const [internalFilterDate, setInternalFilterDate] = useState<Date | undefined>(undefined);
  const [internalShowCollectedOnly, setInternalShowCollectedOnly] = useState(false);
  const [internalShowCollectionToday, setInternalShowCollectionToday] = useState(false);
  const [internalShowExpiredDatesOnly, setInternalShowExpiredDatesOnly] = useState(false);
  const [internalShowInspectedOnly, setInternalShowInspectedOnly] = useState(false);
  
  // Use external state if provided, otherwise fall back to internal state
  const filterDate = externalFilterDate !== undefined ? externalFilterDate : internalFilterDate;
  const showCollectedOnly = externalShowCollectedOnly !== undefined ? externalShowCollectedOnly : internalShowCollectedOnly;
  const showCollectionToday = externalShowCollectionToday !== undefined ? externalShowCollectionToday : internalShowCollectionToday;
  const showExpiredDatesOnly = externalShowExpiredDatesOnly !== undefined ? externalShowExpiredDatesOnly : internalShowExpiredDatesOnly;
  const showInspectedOnly = externalShowInspectedOnly !== undefined ? externalShowInspectedOnly : internalShowInspectedOnly;
  
  // Handle filter changes - notify parent if callbacks provided
  const handleFilterDateChange = (date: Date | undefined) => {
    if (onFilterDateChange) {
      onFilterDateChange(date);
    } else {
      setInternalFilterDate(date);
    }
  };
  
  const handleShowCollectedOnlyChange = (value: boolean) => {
    if (onShowCollectedOnlyChange) {
      onShowCollectedOnlyChange(value);
    } else {
      setInternalShowCollectedOnly(value);
    }
  };

  const handleShowCollectionTodayChange = (value: boolean) => {
    if (onShowCollectionTodayChange) {
      onShowCollectionTodayChange(value);
    } else {
      setInternalShowCollectionToday(value);
    }
  };

  const handleShowExpiredDatesOnlyChange = (value: boolean) => {
    if (onShowExpiredDatesOnlyChange) {
      onShowExpiredDatesOnlyChange(value);
    } else {
      setInternalShowExpiredDatesOnly(value);
    }
  };

  const handleShowInspectedOnlyChange = (value: boolean) => {
    if (onShowInspectedOnlyChange) {
      onShowInspectedOnlyChange(value);
    } else {
      setInternalShowInspectedOnly(value);
    }
  };



  // Detect mobile on mount
  React.useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 768);
    };
    
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  // Calculate optimal starting bike count based on route
  const calculateOptimalStartingBikes = (): number => {
    if (selectedJobs.length === 0) return 0;
    
    // Group jobs by order ID to identify orders with both pickup and delivery
    const orderGroups: { [orderId: string]: SelectedJob[] } = {};
    selectedJobs.forEach(job => {
      if (!orderGroups[job.orderId]) {
        orderGroups[job.orderId] = [];
      }
      orderGroups[job.orderId].push(job);
    });
    
    // Only count deliveries that don't have a corresponding pickup in the same route
    let startingBikes = 0;
    Object.values(orderGroups).forEach(jobs => {
      const hasPickup = jobs.some(job => job.type === 'pickup');
      const deliveryJobs = jobs.filter(job => job.type === 'delivery');
      
      // If this order doesn't have a pickup in the route, count its delivery bikes
      if (!hasPickup) {
        deliveryJobs.forEach(job => {
          const quantity = getOrderSpaces(job.orderData, spaceMap);
          startingBikes += quantity;
        });
      }
    });
    
    return startingBikes;
  };

  // Auto-update starting bikes when route changes
  React.useEffect(() => {
    const optimalStarting = calculateOptimalStartingBikes();
    setStartingBikes(optimalStarting);
  }, [selectedJobs, spaceMap]);

  // Fetch admin comments for orders in the route
  React.useEffect(() => {
    const orderIds = [...new Set(selectedJobs.filter(j => j.type !== 'break').map(j => j.orderId))];
    if (orderIds.length === 0) {
      setAdminComments({});
      return;
    }
    const fetchComments = async () => {
      const { data, error } = await supabase
        .from('order_comments')
        .select('*')
        .in('order_id', orderIds)
        .order('created_at', { ascending: false });
      if (error) {
        console.error('Error fetching admin comments:', error);
        return;
      }
      const grouped: Record<string, OrderComment[]> = {};
      (data || []).forEach((c: any) => {
        if (!grouped[c.order_id]) grouped[c.order_id] = [];
        grouped[c.order_id].push(c);
      });
      setAdminComments(grouped);
    };
    fetchComments();
  }, [selectedJobs]);

  // Fetch opening hours for business profiles linked to orders in the route
  React.useEffect(() => {
    const userIds = [...new Set(selectedJobs.filter(j => j.type !== 'break' && j.orderData?.user_id).map(j => j.orderData!.user_id))];
    if (userIds.length === 0) {
      setProfileOpeningHours({});
      return;
    }
    const fetchHours = async () => {
      const { data, error } = await supabase
        .rpc('get_business_opening_hours' as any, { user_ids: userIds });
      if (error) {
        console.error('Error fetching opening hours:', error);
        return;
      }
      const mapped: Record<string, any> = {};
      (data || []).forEach((p: any) => {
        if (p.opening_hours) {
          mapped[p.id] = {
            hours: p.opening_hours,
            email: p.email,
            accounts_email: p.accounts_email,
          };
        }
      });
      setProfileOpeningHours(mapped);
    };
    fetchHours();
  }, [selectedJobs]);

  // Helper function to calculate bike count AFTER a given job is completed
  const calculateBikeCountAtJob = (jobIndex: number): number => {
    let bikeCount = startingBikes;
    
    // Include the current job (jobIndex) in the calculation to show count AFTER this stop
    for (let i = 0; i <= jobIndex; i++) {
      const job = selectedJobs[i];
      if (job.type === 'delivery') {
        // After a delivery, subtract the van spaces for this order
        const quantity = getOrderSpaces(job.orderData, spaceMap);
        bikeCount -= quantity;
      } else if (job.type === 'pickup') {
        // After a pickup, add the van spaces for this order
        const quantity = getOrderSpaces(job.orderData, spaceMap);
        bikeCount += quantity;
      }
      // Breaks don't affect bike count
    }
    
    return bikeCount;
  };

  // Peak van load across the route (in spaces)
  const peakLoad = React.useMemo(() => {
    let load = startingBikes;
    let peak = startingBikes;
    for (const job of selectedJobs) {
      if (job.type === 'delivery') load -= getOrderSpaces(job.orderData, spaceMap);
      else if (job.type === 'pickup') load += getOrderSpaces(job.orderData, spaceMap);
      if (load > peak) peak = load;
    }
    return Math.round(peak * 100) / 100;
  }, [selectedJobs, startingBikes, spaceMap]);

  const capacityWarning = peakLoad > vanCapacity ? (
    <div className="flex items-start gap-2 p-2 rounded-lg border border-destructive/40 bg-destructive/10 text-destructive text-xs">
      <PackageX className="h-4 w-4 flex-shrink-0 mt-0.5" />
      <span>
        Van overloaded: peak load {formatSpaces(peakLoad)} spaces vs capacity {formatSpaces(vanCapacity)} ({formatSpaces(peakLoad - vanCapacity)} over). Split the route or swap bikes between runs.
      </span>
    </div>
  ) : null;

  // Calculate final bike count
  const calculateFinalBikeCount = (): number => {
    let bikeCount = startingBikes;
    
    for (const job of selectedJobs) {
      if (job.type === 'delivery') {
        // After a delivery, subtract the van spaces for this order
        const quantity = getOrderSpaces(job.orderData, spaceMap);
        bikeCount -= quantity;
      } else if (job.type === 'pickup') {
        // After a pickup, add the van spaces for this order
        const quantity = getOrderSpaces(job.orderData, spaceMap);
        bikeCount += quantity;
      }
    }
    
    return bikeCount;
  };

  const getJobsFromOrders = (applyFilters: boolean = true) => {
    const jobs: Array<{ 
      orderId: string; 
      type: 'pickup' | 'delivery'; 
      address: string; 
      contactName: string; 
      phoneNumber: string; 
      order: OrderData;
      lat?: number;
      lon?: number;
    }> = [];
    
    const collectingBeforeTarget = filterDate || new Date();
    const collectingBeforeTargetStr = format(collectingBeforeTarget, 'yyyy-MM-dd');
    // True if the bike will already be (or has been) collected before the target delivery date,
    // i.e. it is available to deliver on the target date.
    const isCollectedBeforeTarget = (order: OrderData): boolean => {
      if (order.order_collected === true) return true;
      const pickupDates = order.pickup_date as string[] | null;
      if (!pickupDates || pickupDates.length === 0) return false;
      return pickupDates.some(date => format(new Date(date), 'yyyy-MM-dd') < collectingBeforeTargetStr);
    };

    // True if every chosen availability date for this job is strictly before today.
    // Used by the "Expired availability dates" filter to surface stale jobs.
    const todayStr = format(new Date(), 'yyyy-MM-dd');
    const hasAllDatesExpired = (dates: string[] | null | undefined): boolean => {
      if (!dates || dates.length === 0) return false;
      return dates.every(d => format(new Date(d), 'yyyy-MM-dd') < todayStr);
    };

    orderList.forEach(order => {
      // Check if order is collected (for "collected only" filter) - use order_collected boolean
      const isCollected = order.order_collected === true;
      const needsInspection = (order as any).needs_inspection === true;
      const isInspectionComplete = isInspectionDoneForRouting(order.inspection_status);
      // Inspected-only only affects DELIVERIES of orders that actually need inspection.
      // Pickups, and deliveries of orders that don't need inspection, are unaffected.
      const passesInspected = !applyFilters || !showInspectedOnly || !needsInspection || isInspectionComplete;

      const allowPickup = !applyFilters || jobTypeFilter !== 'delivery';
      const allowDelivery = !applyFilters || jobTypeFilter !== 'collection';

      // Helper: does this set of dates contain the selected filterDate (or is there no filter to apply)?
      const matchesFilterDate = (dates: string[] | null | undefined): boolean => {
        if (!applyFilters) return true;
        if (!filterDate) return true;
        if (!dates || dates.length === 0) return true; // jobs with no availability dates always pass date filter
        const target = format(filterDate, 'yyyy-MM-dd');
        return dates.some(d => format(new Date(d), 'yyyy-MM-dd') === target);
      };

      // Add pickup job if not scheduled. Pickups always follow the normal date filter,
      // even when "Collecting before delivery date" is on.
      if (allowPickup && !order.scheduled_pickup_date) {
        const pickupDates = order.pickup_date as string[] | null;
        const pickupMatchesDate = matchesFilterDate(pickupDates);
        const pickupIsExpired = hasAllDatesExpired(pickupDates);

        // Expired toggle is ADDITIVE: base visibility OR expired visibility.
        const pickupBaseVisible = !applyFilters || pickupMatchesDate;
        const pickupExpiredVisible = applyFilters && showExpiredDatesOnly && pickupIsExpired;
        const pickupVisible = pickupBaseVisible || pickupExpiredVisible;

        if (pickupVisible) {
          // Inbound Northern Ireland collections happen at the ferry hand-off, not the NI address
          const origin = getLegContact(order, 'pickup');
          jobs.push({
            orderId: order.id,
            type: 'pickup',
            address: formatAddress(origin.address),
            contactName: origin.name,
            phoneNumber: origin.phone,
            order,
            lat: origin.lat,
            lon: origin.lon
          });
        }
      }

      // Add delivery job if not scheduled
      // Add delivery job if not scheduled (Box My Bike orders never have a delivery leg — 3rd party handles it)
      if (allowDelivery && !order.scheduled_delivery_date && !order.is_box_my_bike) {
        const deliveryDates = order.delivery_date as string[] | null;
        const deliveryMatchesDate = matchesFilterDate(deliveryDates);
        const deliveryIsExpired = hasAllDatesExpired(deliveryDates);

        // If "collected only" is on, only show collected deliveries.
        // If "collecting before delivery date" is on, only show deliveries whose
        // order is already collected or has a pickup strictly before the target date.
        const passesCollectingBefore = !applyFilters || !showCollectionToday || isCollectedBeforeTarget(order);
        const passesCollectedOnly = !applyFilters || !showCollectedOnly || isCollected;

        const deliveryBaseVisible = !applyFilters || deliveryMatchesDate;
        const deliveryExpiredVisible = applyFilters && showExpiredDatesOnly && deliveryIsExpired;
        const deliveryDateVisible = deliveryBaseVisible || deliveryExpiredVisible;
        const deliveryVisible = deliveryDateVisible && passesCollectedOnly && passesCollectingBefore && passesInspected;

        if (deliveryVisible) {
          // Northern Ireland deliveries go to City Air Express (Manchester), not the customer
          const dest = getLegContact(order, 'delivery');
          jobs.push({
            orderId: order.id,
            type: 'delivery',
            address: formatAddress(dest.address),
            contactName: dest.name,
            phoneNumber: dest.phone,
            order,
            lat: dest.lat,
            lon: dest.lon
          });
        }
      }
    });

    
    return jobs;
  };

  const updateAvailableJobCoordinates = async (orderId: string, type: 'pickup' | 'delivery', lat: number, lon: number) => {
    try {
      // Validate coordinates
      coordinateSchema.parse({ lat, lon });

      // NI ferry legs are driven to the hand-off point — never override with customer coords
      const targetOrder = orderList.find(o => o.id === orderId);
      if (targetOrder && isFerryLeg(targetOrder, type)) {
        toast.info('This is a ferry (Northern Ireland / Isle of Man) job — the stop always uses the ferry hand-off location.');
        return;
      }

      
      // Update in database
      const addressField = type === 'pickup' ? 'sender' : 'receiver';
      const { data: existingOrder, error: fetchError } = await supabase
        .from('orders')
        .select(addressField)
        .eq('id', orderId)
        .single();

      if (fetchError) {
        throw new Error('Failed to fetch existing order');
      }

      const updatedAddress = {
        ...existingOrder[addressField],
        address: {
          ...existingOrder[addressField].address,
          lat,
          lon
        }
      };

      const { error: updateError } = await supabase
        .from('orders')
        .update({ [addressField]: updatedAddress })
        .eq('id', orderId);

      if (updateError) {
        throw new Error('Failed to update coordinates in database');
      }

      // Update local state
      const updatedOrders = orderList.map(order => {
        if (order.id === orderId) {
          const updatedOrder = { ...order };
          if (type === 'pickup') {
            updatedOrder.sender = {
              ...updatedOrder.sender,
              address: {
                ...updatedOrder.sender.address,
                lat,
                lon
              }
            };
          } else {
            updatedOrder.receiver = {
              ...updatedOrder.receiver,
              address: {
                ...updatedOrder.receiver.address,
                lat,
                lon
              }
            };
          }
          return updatedOrder;
        }
        return order;
      });
      
      setOrderList(updatedOrders);
      toast.success('Coordinates updated successfully');
    } catch (error) {
      if (error instanceof z.ZodError) {
        toast.error(error.issues[0].message);
      } else {
        toast.error('Failed to update coordinates: ' + (error as Error).message);
      }
    }
  };

  const openCoordinateDialog = (orderId: string, type: 'pickup' | 'delivery', contactName: string, address: string) => {
    setCoordinateJobToUpdate({ orderId, type, contactName, address });
    setCoordinateInputs({ lat: '', lon: '' });
    setShowCoordinateDialog(true);
  };

  const handleCoordinateUpdate = () => {
    if (!coordinateJobToUpdate) return;
    
    const lat = parseFloat(coordinateInputs.lat.trim());
    const lon = parseFloat(coordinateInputs.lon.trim());
    
    if (isNaN(lat) || isNaN(lon)) {
      toast.error('Please enter valid numbers for coordinates');
      return;
    }
    
    updateAvailableJobCoordinates(coordinateJobToUpdate.orderId, coordinateJobToUpdate.type, lat, lon);
    setShowCoordinateDialog(false);
    setCoordinateJobToUpdate(null);
  };

  const formatAddress = (address: any) => {
    // Ensure all components exist and handle missing values
    const street = address.street || '';
    const city = address.city || '';
    const state = address.state || '';
    const zipCode = address.zipCode || '';
    const country = address.country || 'United Kingdom';
    
    // Filter out empty components and join with commas
    const components = [street, city, state, zipCode, country].filter(Boolean);
    return components.join(', ');
  };

  const toggleJobSelection = (job: any) => {
    const isSelected = selectedJobs.some(j => j.orderId === job.orderId && j.type === job.type);
    
    if (isSelected) {
      setSelectedJobs(prev => prev.filter(j => !(j.orderId === job.orderId && j.type === job.type)));
    } else {
      const newJob: SelectedJob = {
        orderId: job.orderId,
        type: job.type as 'pickup' | 'delivery',
        address: job.address,
        contactName: job.contactName,
        orderData: job.order, // Include the full order data
        phoneNumber: job.phoneNumber,
        order: selectedJobs.length + 1,
        lat: job.lat,
        lon: job.lon
      };
      setSelectedJobs(prev => [...prev, newJob]);
      // Starting bikes will auto-update via useEffect
    }
  };

  // Add/remove a guaranteed-date job straight from the panel at the top
  const toggleGuaranteedJob = (order: OrderData, type: 'pickup' | 'delivery') => {
    const contact: any = getLegContact(order, type);
    toggleJobSelection({
      orderId: order.id,
      type,
      address: formatAddress(contact.address),
      contactName: contact.name,
      phoneNumber: contact.phone,
      order,
      lat: contact.lat,
      lon: contact.lon,
    });
  };

  // Add a job from the nearby-jobs map and re-time the whole route
  const addJobFromMap = (order: OrderData, type: 'pickup' | 'delivery') => {
    if (selectedJobs.some(j => j.orderId === order.id && j.type === type)) return;
    const contact: any = getLegContact(order, type);
    const newJob: SelectedJob = {
      orderId: order.id,
      type,
      address: formatAddress(contact.address),
      contactName: contact.name,
      orderData: order,
      phoneNumber: contact.phone,
      order: selectedJobs.length + 1,
      lat: contact.lat,
      lon: contact.lon,
    };
    const next = [...selectedJobs, newJob];
    setSelectedJobs(next);
    calculateTimeslots(next);
  };

  // Report route jobs up so the page map can highlight them
  useEffect(() => {
    onSelectedJobsChange?.(selectedJobs
      .filter(j => j.type === 'pickup' || j.type === 'delivery')
      .map(j => ({ orderId: j.orderId, type: j.type as 'pickup' | 'delivery' })));
  }, [selectedJobs, onSelectedJobsChange]);

  // Apply add/remove commands coming from the page map (pin clicks / lasso),
  // the Plan-by-business panel and the Business jobs on route popup
  const applyJobCommand = (cmd: MapJobCommand) => {
    const key = (o: string, t: string) => `${o}-${t}`;
    if (cmd.action === 'remove') {
      const drop = new Set(cmd.jobs.map(j => key(j.orderId, j.type)));
      const next = selectedJobs
        .filter(j => !drop.has(key(j.orderId, j.type)))
        .map((j, i) => ({ ...j, order: i + 1 }));
      const removed = selectedJobs.length - next.length;
      if (removed === 0) { toast.info('None of those jobs are in the route'); return; }
      setSelectedJobs(next);

      toast.success(`Removed ${removed} job${removed === 1 ? '' : 's'} from route`);
      return;
    }
    const existing = new Set(selectedJobs.map(j => key(j.orderId, j.type)));
    const next = [...selectedJobs];
    let added = 0, already = 0, skipped = 0;
    for (const item of cmd.jobs) {
      if (existing.has(key(item.orderId, item.type))) { already++; continue; }
      const order = orderList.find(o => o.id === item.orderId);
      const contact: any = order ? getLegContact(order, item.type) : null;
      const lat = contact?.lat ?? contact?.address?.lat;
      const lon = contact?.lon ?? contact?.address?.lon;
      if (!order || !lat || !lon) { skipped++; continue; }
      next.push({
        orderId: order.id,
        type: item.type,
        address: formatAddress(contact.address),
        contactName: contact.name,
        orderData: order,
        phoneNumber: contact.phone,
        order: next.length + 1,
        lat,
        lon,
      });
      existing.add(key(item.orderId, item.type));
      added++;
    }
    if (added === 0) {
      toast.info(already ? 'Already in the route' : 'No jobs could be added');
      return;
    }
    setSelectedJobs(next);

    const extra = [already && `${already} already in route`, skipped && `${skipped} without location`].filter(Boolean).join(', ');
    toast.success(`Added ${added} job${added === 1 ? '' : 's'} to route${extra ? ` (${extra})` : ''}`);
  };
  const lastMapCommandId = useRef<number | null>(null);
  useEffect(() => {
    if (!mapJobCommand || lastMapCommandId.current === mapJobCommand.id) return;
    lastMapCommandId.current = mapJobCommand.id;
    applyJobCommand(mapJobCommand);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapJobCommand]);

  // CSV Upload handlers
  const handleCsvFileSelect = (content: string) => {
    setIsProcessingCsv(true);
    try {
      const csvRows = parseCSV(content);
      if (csvRows.length === 0) {
        toast.error('No valid rows found in CSV file');
        setIsProcessingCsv(false);
        return;
      }
      
      const results = matchCSVToOrders(csvRows, orderList);
      setCsvMatchResults(results);
      setShowCsvReviewDialog(true);
    } catch (error) {
      console.error('Error parsing CSV:', error);
      toast.error('Failed to parse CSV file');
    } finally {
      setIsProcessingCsv(false);
    }
  };

  const handleCsvConfirm = (selected: { orderId: string; jobType: 'pickup' | 'delivery'; sequence: number }[]) => {
    // Safety net: never load the same order/leg twice, keep the earliest sequence
    const dedupedSelection = Array.from(
      selected
        .slice()
        .sort((a, b) => a.sequence - b.sequence)
        .reduce((acc, sel) => {
          const key = `${sel.orderId}|${sel.jobType}`;
          if (!acc.has(key)) acc.set(key, sel);
          return acc;
        }, new Map<string, { orderId: string; jobType: 'pickup' | 'delivery'; sequence: number }>())
        .values()
    );

    const matchedJobs = dedupedSelection
      .map((sel, index) => {
        const order = orderList.find(o => o.id === sel.orderId);
        if (!order) return null;
        const contact = getLegContact(order, sel.jobType);

        return {
          orderId: order.id,
          type: sel.jobType,
          address: formatAddress(contact.address),
          contactName: contact.name,
          orderData: order,
          phoneNumber: contact.phone,
          order: index + 1,
          lat: contact.lat,
          lon: contact.lon
        } as SelectedJob;
      })
      .filter(Boolean) as SelectedJob[];

    if (matchedJobs.length > 0) {
      setSelectedJobs(matchedJobs);
      toast.success(`Loaded ${matchedJobs.length} jobs from CSV`);
    }
    
    setShowCsvReviewDialog(false);
    setCsvMatchResults([]);
  };

  const handleCsvCancel = () => {
    setShowCsvReviewDialog(false);
    setCsvMatchResults([]);
  };

  // Multi-CSV route comparison handlers
  const handleMultiCsvUpload = (files: UploadedFile[]) => {
    setIsAnalyzingRoutes(true);
    try {
      const analyses = files.map(file => {
        const csvRows = parseCSV(file.content);
        const matchResults = matchCSVToOrders(csvRows, orderList);
        return analyzeRouteViability(matchResults, filterDate, file.fileName);
      });
      
      // Sort by viability (highest first)
      analyses.sort((a, b) => b.viableJobs - a.viableJobs);
      setRouteAnalyses(analyses);
      setShowRouteComparisonDialog(true);
    } catch (error) {
      console.error('Error analyzing routes:', error);
      toast.error('Failed to analyze route files');
    } finally {
      setIsAnalyzingRoutes(false);
    }
  };

  const handleLoadViableRoute = (analysis: RouteAnalysis) => {
    // Build URL with ALL matched jobs (not just viable)
    const jobParams = analysis.matchResults
      .filter(r => r.matchedOrder && r.jobType)
      .map(r => `${r.matchedOrder!.id}:${r.jobType}`)
      .join(',');
    
    const dateParam = filterDate ? `&date=${format(filterDate, 'yyyy-MM-dd')}` : '';
    
    // Open in new tab
    window.open(`/scheduling?jobs=${jobParams}${dateParam}`, '_blank');
  };

  // Handle loading a saved route
  const handleLoadSavedRoute = (
    jobs: SelectedJob[], 
    loadedStartTime: string, 
    loadedStartingBikes: number,
    routeId?: string,
    routeName?: string,
    routeDate?: string | null
  ) => {
    setSelectedJobs(jobs);
    // Restore the day the route was saved for
    if (routeDate && /^\d{4}-\d{2}-\d{2}$/.test(routeDate)) {
      setSelectedDate(new Date(`${routeDate}T12:00:00`));
    }
    setStartTime(loadedStartTime);
    setStartingBikes(loadedStartingBikes);
    setCurrentRouteId(routeId ?? null);
    setCurrentRouteName(routeName ?? null);
  };

  // Stops exactly as they are stored on a saved route (keeps work/home address choice)
  const buildSavedJobData = () => selectedJobs.map(job => {
    const coords = savedStopCoords(job);
    return {
      orderId: job.orderId,
      type: job.type,
      address: job.address,
      contactName: job.contactName,
      phoneNumber: job.phoneNumber,
      order: job.order,
      estimatedTime: job.estimatedTime,
      lat: coords.lat ?? job.lat,
      lon: coords.lon ?? job.lon,
      breakDuration: job.breakDuration,
      breakType: job.breakType,
      addressSource: (job as any).addressSource,
    };
  });

  // Silently update saved_routes row for the currently loaded route
  const updateSavedRouteRow = async (routeId: string) => {
    try {
      const jobData = selectedJobs.map(job => {
        const coords = savedStopCoords(job);
        return {
          orderId: job.orderId,
          type: job.type,
          address: job.address,
          contactName: job.contactName,
          phoneNumber: job.phoneNumber,
          order: job.order,
          estimatedTime: job.estimatedTime,
          lat: coords.lat ?? job.lat,
          lon: coords.lon ?? job.lon,
          breakDuration: job.breakDuration,
          breakType: job.breakType,
          addressSource: (job as any).addressSource,
        };
      });
      const { error } = await supabase
        .from('saved_routes')
        .update({
          job_data: jobData,
          start_time: startTime,
          starting_bikes: startingBikes,
          route_date: format(selectedDate, 'yyyy-MM-dd'),
        })
        .eq('id', routeId);
      if (error) throw error;
    } catch (err: any) {
      console.error('Failed to update saved route:', err);
      toast.warning(`Couldn't update saved route: ${err.message}`);
    }
  };

  // Silently create a saved_routes row named from the route date + short id
  const createSavedRouteRow = async (): Promise<{ id: string; name: string } | null> => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return null;

      const jobData = selectedJobs.map(job => {
        const coords = savedStopCoords(job);
        return {
          orderId: job.orderId,
          type: job.type,
          address: job.address,
          contactName: job.contactName,
          phoneNumber: job.phoneNumber,
          order: job.order,
          estimatedTime: job.estimatedTime,
          lat: coords.lat ?? job.lat,
          lon: coords.lon ?? job.lon,
          breakDuration: job.breakDuration,
          breakType: job.breakType,
          addressSource: (job as any).addressSource,
        };
      });

      const id = uuid();
      const name = `${format(selectedDate, 'yyyy-MM-dd')} — ${id.slice(0, 8)}`;

      const { error } = await supabase
        .from('saved_routes')
        .insert({
          id,
          name,
          job_data: jobData,
          start_time: startTime,
          starting_bikes: startingBikes,
          route_date: format(selectedDate, 'yyyy-MM-dd'),
          created_by: user.id,
        });
      if (error) throw error;

      return { id, name };
    } catch (err: any) {
      console.error('Failed to auto-save route:', err);
      toast.warning(`Couldn't auto-save route: ${err.message}`);
      return null;
    }
  };

  // Register a saved route for the selected date so the Live Map shows it
  const registerRouteForDate = async (routeId: string): Promise<boolean> => {
    const route_date = format(selectedDate, 'yyyy-MM-dd');
    const { error } = await supabase
      .from('saved_route_assignments')
      .upsert({ saved_route_id: routeId, route_date }, { onConflict: 'saved_route_id,route_date', ignoreDuplicates: true });
    if (error) {
      console.error('Failed to register route on Live Map:', error);
      toast.warning(`Couldn't add route to Live Map: ${error.message}`);
      return false;
    }
    return true;
  };

  const sendRouteToLiveMap = async () => {
    let routeId = currentRouteId;
    if (routeId) {
      await updateSavedRouteRow(routeId);
    } else {
      const created = await createSavedRouteRow();
      if (!created) return;
      routeId = created.id;
      setCurrentRouteId(created.id);
      setCurrentRouteName(created.name);
    }
    if (await registerRouteForDate(routeId)) {
      toast.success(`Route added to the Live Map for ${format(selectedDate, 'd MMM')}`);
    }
  };



  // Handle initial jobs from URL parameters
  React.useEffect(() => {
    if (initialJobs?.length && orderList.length && selectedJobs.length === 0) {
      const jobs: SelectedJob[] = [];
      const seen = new Set<string>();

      initialJobs.forEach((ij) => {
        const key = `${ij.orderId}|${ij.type}`;
        if (seen.has(key)) return;
        seen.add(key);

        const order = orderList.find(o => o.id === ij.orderId);
        if (!order) return;
        
        const contact = getLegContact(order, ij.type);
        
        jobs.push({
          orderId: order.id,
          type: ij.type,
          address: formatAddress(contact.address),
          contactName: contact.name,
          orderData: order,
          phoneNumber: contact.phone,
          order: jobs.length + 1,
          lat: contact.lat,
          lon: contact.lon
        });
      });
      
      if (jobs.length > 0) {
        setSelectedJobs(jobs);
        if (routeTabParams.openTimeslots) autoTimeslotsRef.current = true;
        toast.success(`Loaded ${jobs.length} jobs from URL`);
      }
    }
  }, [initialJobs, orderList]);

  // Route opened in a new tab: restore its day/start time, then open Get Timeslots
  const [routeTabParams] = useState(() => parseRouteTabParams(window.location.search));
  const autoTimeslotsRef = useRef(false);
  React.useEffect(() => {
    if (routeTabParams.routeDate) setSelectedDate(new Date(`${routeTabParams.routeDate}T12:00:00`));
    if (routeTabParams.startTime) setStartTime(routeTabParams.startTime);
  }, []);

  // Stops handed over from another tab (e.g. a split route), with work/home choices kept
  const stashLoadedRef = useRef(false);
  React.useEffect(() => {
    if (stashLoadedRef.current || !orderList.length || !routeTabParams.stashKey) return;
    stashLoadedRef.current = true;
    const stops = takeStashedRouteStops(routeTabParams.stashKey);
    if (!stops?.length) {
      toast.error("Couldn't open that route — try opening it again from the original tab");
      return;
    }
    const jobs = rehydrateSavedJobs(stops as any, orderList);
    const stale = jobs.filter(j => j.type !== 'break' && !j.orderData).length;
    if (stale > 0) toast.warning(`${stale} job(s) in this route are no longer available`);
    setSelectedJobs(jobs as SelectedJob[]);
    if (routeTabParams.openTimeslots) autoTimeslotsRef.current = true;
    toast.success(`Loaded ${jobs.length} stops`);
  }, [orderList]);

  // Runs after the restored stops, day and start time are in place
  React.useEffect(() => {
    if (!autoTimeslotsRef.current) return;
    if (!selectedJobs.some(j => j.type !== 'break')) return;
    autoTimeslotsRef.current = false;
    calculateTimeslots();
  }, [selectedJobs, startTime, selectedDate]);

  // Load a saved route from ?savedRoute=<id> (opened from "Open selected in new tabs")
  const savedRouteLoadedRef = useRef(false);
  React.useEffect(() => {
    if (savedRouteLoadedRef.current || !orderList.length) return;
    const routeId = new URLSearchParams(window.location.search).get('savedRoute');
    if (!routeId) return;
    savedRouteLoadedRef.current = true;
    (async () => {
      const { data, error } = await supabase
        .from('saved_routes')
        .select('*')
        .eq('id', routeId)
        .maybeSingle();
      if (error || !data) {
        toast.error("Couldn't open that saved route");
        return;
      }
      const jobs = rehydrateSavedJobs((data.job_data as any) || [], orderList);
      const stale = jobs.filter(j => j.type !== 'break' && !j.orderData).length;
      if (stale > 0) toast.warning(`${stale} job(s) in this route are no longer available`);
      handleLoadSavedRoute(jobs as SelectedJob[], data.start_time, data.starting_bikes, data.id, data.name, (data as any).route_date ?? null);
      if (routeTabParams.routeDate) setSelectedDate(new Date(`${routeTabParams.routeDate}T12:00:00`));
      if (routeTabParams.openTimeslots) autoTimeslotsRef.current = true;
      toast.success(`Route "${data.name}" loaded`);
    })();
  }, [orderList]);

  const reorderJobs = (dragIndex: number, hoverIndex: number) => {
    const reorderedJobs = [...selectedJobs];
    const draggedJob = reorderedJobs[dragIndex];
    reorderedJobs.splice(dragIndex, 1);
    reorderedJobs.splice(hoverIndex, 0, draggedJob);
    
    // Update order numbers
    const updatedJobs = reorderedJobs.map((job, index) => ({
      ...job,
      order: index + 1
    }));
    
    setSelectedJobs(updatedJobs);
    // Starting bikes will auto-update via useEffect
  };

  /** Indices of every job that belongs to the same physical stop as `index`. */
  const getStopBlock = (list: SelectedJob[], index: number): number[] => {
    const groupId = (list[index] as any)?.locationGroupId;
    if (!groupId) return [index];
    const block: number[] = [];
    for (let i = 0; i < list.length; i++) {
      if ((list[i] as any).locationGroupId === groupId) block.push(i);
    }
    return block.length ? block : [index];
  };

  /** Move a whole stop (all jobs at that location) up or down one position. */
  const moveStop = (index: number, direction: 'up' | 'down') => {
    const list = [...selectedJobs];
    const block = getStopBlock(list, index);
    const start = block[0];
    const end = block[block.length - 1];

    if (direction === 'up' && start === 0) return;
    if (direction === 'down' && end === list.length - 1) return;

    const moving = list.slice(start, end + 1);
    const rest = [...list.slice(0, start), ...list.slice(end + 1)];

    let insertAt: number;
    if (direction === 'up') {
      const neighbourBlock = getStopBlock(list, start - 1);
      insertAt = neighbourBlock[0];
    } else {
      const neighbourBlock = getStopBlock(list, end + 1);
      const neighbourEnd = neighbourBlock[neighbourBlock.length - 1];
      insertAt = neighbourEnd + 1 - moving.length;
    }

    rest.splice(insertAt, 0, ...moving);
    const updated = rest.map((job, i) => ({ ...job, order: i + 1 }));
    setSelectedJobs(updated);
    calculateTimeslots(updated);
  };

  /** Planner typed a position: move the whole stop so it lands at that number. */
  const moveStopToPosition = (index: number, position: number) => {
    const list = [...selectedJobs];
    if (!list[index]) return;
    const block = getStopBlock(list, index);
    const start = block[0];
    const end = block[block.length - 1];

    const target = Math.max(1, Math.min(position, list.length)) - 1;
    if (target === start) return;

    const moving = list.slice(start, end + 1);
    const rest = [...list.slice(0, start), ...list.slice(end + 1)];

    // Snap to a stop boundary so grouped stops never get split apart.
    let insertAt = target > start ? target - moving.length + 1 : target;
    insertAt = Math.max(0, Math.min(insertAt, rest.length));
    if (insertAt > 0 && insertAt < rest.length) {
      const prevGroup = (rest[insertAt - 1] as any)?.locationGroupId;
      const nextGroup = (rest[insertAt] as any)?.locationGroupId;
      if (prevGroup && prevGroup === nextGroup) {
        while (insertAt < rest.length && (rest[insertAt] as any)?.locationGroupId === prevGroup) insertAt++;
      }
    }

    rest.splice(insertAt, 0, ...moving);
    const updated = rest.map((job, i) => ({ ...job, order: i + 1 }));
    setSelectedJobs(updated);
    calculateTimeslots(updated);
  };


  /**
   * Planner typed a time for one stop: keep that time, then re-time every later
   * stop from there using real travel times. Earlier stops stay untouched.
   */
  const updateStopTime = async (index: number, newTime: string) => {
    if (!/^\d{2}:\d{2}$/.test(newTime)) return;
    const list = [...selectedJobs];
    if (!list[index]) return;

    setIsRetiming(true);
    try {
      const baseCoords = { lat: 52.4690197, lon: -1.8757663 };
      let currentTime = new Date(`2024-01-01 ${newTime}`);
      let lastLocationCoords: { lat: number; lon: number } | null = null;
      const processedLocationGroups = new Set<string>();

      for (let i = index; i < list.length; i++) {
        const job: any = list[i];

        if (job.type === 'break') {
          currentTime = new Date(currentTime.getTime() + (job.breakDuration || 15) * 60000);
          const rounded = roundTimeToNext5Minutes(currentTime);
          list[i] = { ...job, estimatedTime: rounded.toTimeString().slice(0, 5) };
          currentTime = rounded;
          continue;
        }

        const isNewLocation = !job.locationGroupId || !processedLocationGroups.has(job.locationGroupId);

        if (isNewLocation) {
          let arrival: Date;
          if (lastLocationCoords === null) {
            // The edited stop keeps exactly the time the planner typed
            arrival = new Date(`2024-01-01 ${newTime}`);
          } else if (job.lat && job.lon) {
            const leg = await calculateTravelTime(lastLocationCoords, { lat: job.lat, lon: job.lon });
            arrival = roundTimeToNext5Minutes(new Date(currentTime.getTime() + leg.minutes * 60000));
          } else {
            arrival = roundTimeToNext5Minutes(new Date(currentTime.getTime() + 15 * 60000));
          }

          if (job.locationGroupId) processedLocationGroups.add(job.locationGroupId);
          if (job.lat && job.lon) lastLocationCoords = { lat: job.lat, lon: job.lon };

          list[i] = { ...job, estimatedTime: arrival.toTimeString().slice(0, 5) };
          currentTime = new Date(arrival.getTime() + 15 * 60000);
        } else {
          const arrival = new Date(currentTime.getTime() - 15 * 60000);
          list[i] = { ...job, estimatedTime: arrival.toTimeString().slice(0, 5) };
          currentTime = new Date(currentTime.getTime() + 15 * 60000);
        }
      }

      setSelectedJobs(list);

      // Refresh the end-of-day ETA / route length using the new times.
      // Always runs, even when later stops have no coordinates.
      let returnOrigin: { lat: number; lon: number } | null = lastLocationCoords;
      if (!returnOrigin) {
        for (let i = list.length - 1; i >= 0; i--) {
          const j: any = list[i];
          if (j.type !== 'break' && j.lat && j.lon) {
            returnOrigin = { lat: j.lat, lon: j.lon };
            break;
          }
        }
      }

      // When the loop never advanced past the edited stop, seed from the last stop's time
      let endBase = currentTime;
      if (!lastLocationCoords) {
        const lastTimed = [...list].reverse().find((j) => j.estimatedTime);
        if (lastTimed?.estimatedTime) {
          endBase = new Date(`2024-01-01 ${lastTimed.estimatedTime}`);
          endBase = new Date(endBase.getTime() + 15 * 60000);
        }
      }

      let endMs = endBase.getTime();
      if (returnOrigin) {
        const returnLeg = await calculateTravelTime(returnOrigin, baseCoords);
        endMs += returnLeg.minutes * 60000;
      } else {
        endMs += 30 * 60000;
      }

      const endTimeRounded = roundTimeToNext5Minutes(new Date(endMs));
      const startClock = new Date(`2024-01-01 ${startTime}`);
      let diffMinutes = Math.round((endTimeRounded.getTime() - startClock.getTime()) / 60000);
      if (diffMinutes < 0) diffMinutes += 24 * 60; // overnight rollover
      setRouteStats(prev =>
        prev
          ? {
              ...prev,
              endTime: endTimeRounded.toTimeString().slice(0, 5),
              durationMinutes: diffMinutes,
            }
          : {
              endTime: endTimeRounded.toTimeString().slice(0, 5),
              distanceMiles: 0,
              durationMinutes: diffMinutes,
            }
      );
    } catch (error) {
      console.error('Error re-timing route from manual time:', error);
      toast.error('Failed to re-time later stops');
    } finally {
      setIsRetiming(false);
    }
  };

  const addBreak = (afterIndex: number, breakType: 'lunch' | 'stop') => {
    const newBreak: SelectedJob = {
      orderId: `break-${Date.now()}`,
      type: 'break',
      address: breakType === 'lunch' ? 'Lunch Break' : 'Stop Break',
      contactName: breakType === 'lunch' ? 'Lunch Break' : 'Stop Break',
      phoneNumber: '',
      order: afterIndex + 2,
      breakDuration: breakType === 'lunch' ? 60 : 15, // 60 min for lunch, 15 min for stop
      breakType
    };

    const updatedJobs = [...selectedJobs];
    updatedJobs.splice(afterIndex + 1, 0, newBreak);
    
    // Update order numbers for all jobs after the inserted break
    const reorderedJobs = updatedJobs.map((job, index) => ({
      ...job,
      order: index + 1
    }));
    
    setSelectedJobs(reorderedJobs);
    // Starting bikes will auto-update via useEffect
  };

  const removeJob = (jobToRemove: SelectedJob) => {
    // Recompute grouping so we can detect if this job is bundled with others
    const grouped = groupJobsByLocation(selectedJobs);
    const target = grouped.find(
      j => j.orderId === jobToRemove.orderId && j.type === jobToRemove.type
    );

    let toRemove: Array<{ orderId: string; type: SelectedJob['type'] }> = [
      { orderId: jobToRemove.orderId, type: jobToRemove.type }
    ];

    if (target?.locationGroupId) {
      const groupMembers = grouped.filter(
        j => j.locationGroupId === target.locationGroupId && j.type !== 'break'
      );
      if (groupMembers.length > 1) {
        toRemove = groupMembers.map(j => ({ orderId: j.orderId, type: j.type }));
      }
    }

    const isRemoved = (job: SelectedJob) =>
      toRemove.some(r => r.orderId === job.orderId && r.type === job.type);

    const updatedJobs = selectedJobs
      .filter(job => !isRemoved(job))
      .map((job, index) => ({
        ...job,
        order: index + 1
      }));
    setSelectedJobs(updatedJobs);
    // Starting bikes will auto-update via useEffect
  };

  const updateCoordinates = async (jobToUpdate: SelectedJob, lat: number, lon: number) => {
    try {
      // Only update database for pickup/delivery jobs, not breaks
      if (jobToUpdate.type !== 'break') {
        await updateAvailableJobCoordinates(jobToUpdate.orderId, jobToUpdate.type, lat, lon);
      }
      
      // Update selected jobs list
      const updatedJobs = selectedJobs.map(job => 
        (job.orderId === jobToUpdate.orderId && job.type === jobToUpdate.type) 
          ? { ...job, lat, lon }
          : job
      );
      setSelectedJobs(updatedJobs);
    } catch (error) {
      // Error already handled in updateAvailableJobCoordinates
    }
  };

  const roundTimeToNext5Minutes = (date: Date): Date => {
    const minutes = date.getMinutes();
    const roundedMinutes = Math.ceil(minutes / 5) * 5;
    const newDate = new Date(date);
    
    if (roundedMinutes === 60) {
      newDate.setHours(newDate.getHours() + 1);
      newDate.setMinutes(0);
    } else {
      newDate.setMinutes(roundedMinutes);
    }
    
    return newDate;
  };

  // Helper function to check if two coordinates are the same location (within 50 meters)
  const isSameLocation = (coords1: { lat: number; lon: number }, coords2: { lat: number; lon: number }): boolean => {
    const earthRadius = 6371000; // Earth's radius in meters
    const lat1Rad = coords1.lat * Math.PI / 180;
    const lat2Rad = coords2.lat * Math.PI / 180;
    const deltaLatRad = (coords2.lat - coords1.lat) * Math.PI / 180;
    const deltaLonRad = (coords2.lon - coords1.lon) * Math.PI / 180;

    const a = Math.sin(deltaLatRad / 2) * Math.sin(deltaLatRad / 2) +
      Math.cos(lat1Rad) * Math.cos(lat2Rad) *
      Math.sin(deltaLonRad / 2) * Math.sin(deltaLonRad / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    const distance = earthRadius * c;

    return distance <= LOCATION_GROUPING_RADIUS_METERS; // Within 750 meters
  };

  // Build a stable contact key so different customers at the same address don't merge
  const getContactKey = (job: SelectedJob): string | null => {
    if (job.type === 'break') return null;
    // Northern Ireland delivery legs all hand off to the same ferry contact,
    // so they share a single key and bundle into one multi-job stop.
    if (isFerryLeg(job.orderData, job.type)) {
      return 'ni-ferry-handoff';
    }
    const contact: any = job.type === 'pickup'
      ? job.orderData?.sender
      : job.orderData?.receiver;
    const email = (contact?.email || '').toString().toLowerCase().trim();
    if (email) return `e:${email}`;
    const phone = (contact?.phone || contact?.phoneNumber || '').toString().replace(/\s+/g, '').trim();
    if (phone) return `p:${phone}`;
    return null;
  };

  // Helper function to group jobs by location
  const groupJobsByLocation = (jobs: SelectedJob[]): SelectedJob[] => {
    const routeJobs = jobs.filter(job => job.type !== 'break');
    const breaks = jobs.filter(job => job.type === 'break');
    const groupedJobs: SelectedJob[] = [];
    
    // Group jobs by location
    const locationGroups: { [key: string]: SelectedJob[] } = {};
    
    routeJobs.forEach(job => {
      if (!job.lat || !job.lon) return;
      const jobKey = getContactKey(job);
      
      // Find existing group with same location AND same contact (or both missing keys)
      let groupId = null;
      for (const [existingGroupId, existingJobs] of Object.entries(locationGroups)) {
        const firstJobInGroup = existingJobs[0];
        if (!firstJobInGroup.lat || !firstJobInGroup.lon) continue;
        if (!isSameLocation({ lat: job.lat, lon: job.lon }, { lat: firstJobInGroup.lat, lon: firstJobInGroup.lon })) continue;

        const existingKey = getContactKey(firstJobInGroup);
        // Only merge when contact keys match. If either is missing, fall back to location-only merge.
        const pc = (j: SelectedJob) => {
          const c: any = j.type === 'pickup' ? j.orderData?.sender : j.orderData?.receiver;
          return (c?.address?.zipCode || '').toString().replace(/\s+/g, '').toUpperCase();
        };
        const contactMatches = jobKey && existingKey
          ? jobKey === existingKey
          : !!pc(job) && pc(job) === pc(firstJobInGroup);
        if (!contactMatches) continue;

        groupId = existingGroupId;
        break;
      }
      
      // Create new group if no existing group found
      if (!groupId) {
        groupId = `location-${job.lat}-${job.lon}-${jobKey ?? 'nokey'}-${Object.keys(locationGroups).length}`;
        locationGroups[groupId] = [];
      }
      
      // Add job to group with group metadata
      const jobWithGroup: SelectedJob = {
        ...job,
        locationGroupId: groupId,
        isGroupedLocation: true,
        groupOrder: locationGroups[groupId].length + 1
      };
      
      locationGroups[groupId].push(jobWithGroup);
    });
    
    // Rebuild the jobs list maintaining original order but with group information
    let breakIndex = 0;
    jobs.forEach(job => {
      if (job.type === 'break') {
        groupedJobs.push(job);
      } else {
        // Find the job in the location groups
        for (const group of Object.values(locationGroups)) {
          const groupedJob = group.find(gj => gj.orderId === job.orderId && gj.type === job.type);
          if (groupedJob) {
            groupedJobs.push(groupedJob);
            break;
          }
        }
      }
    });
    
    return groupedJobs;
  };

  // Function to refresh coordinates from database and then calculate timeslots
  const refreshAndCalculateTimeslots = async () => {
    if (selectedJobs.length === 0) return;

    // Get unique order IDs from selected jobs (excluding breaks)
    const orderIds = [...new Set(
      selectedJobs
        .filter(job => job.type !== 'break')
        .map(job => job.orderId)
    )];

    if (orderIds.length === 0) {
      calculateTimeslots();
      return;
    }

    toast.info('Fetching latest coordinates from database...');

    // Fetch latest order data from Supabase
    const { data: freshOrders, error } = await supabase
      .from('orders')
      .select('id, sender, receiver, is_northern_ireland, ni_direction, ni_inbound_status, ni_inbound_ferry_crossed_at, foam_status, scheduled_pickup_date, scheduled_delivery_date, order_collected, order_delivered, collection_confirmation_sent_at, pickup_date, delivery_date, status')
      .in('id', orderIds);

    if (error) {
      console.error('Error fetching latest order data:', error);
      toast.error('Failed to fetch latest data, using cached values');
      calculateTimeslots();
      return;
    }

    // Update selectedJobs with fresh coordinates and order data
    const updatedJobs = selectedJobs.map(job => {
      if (job.type === 'break') return job;
      
      const freshOrder: any = freshOrders?.find(o => o.id === job.orderId);
      if (!freshOrder) return job;

      // NI deliveries must resolve to the ferry hand-off, never the customer coords
      const leg = getLegContact(freshOrder, job.type as 'pickup' | 'delivery');
      const { lat: newLat, lon: newLon } = resolveStopCoords(freshOrder, job.type);
      // Work-address stops keep their work pin; only the home fallback refreshes.
      if (isFerryLeg(freshOrder, job.type)) {
        job = { ...job, addressSource: 'home', altAddressText: '', altLocation: null, neighbourNumber: null } as any;
      }
      if ((job as any).addressSource === 'work') {
        return { ...job, homeLat: newLat ?? (job as any).homeLat, homeLon: newLon ?? (job as any).homeLon };
      }

      if (newLat !== job.lat || newLon !== job.lon) {
        console.log(`Updated coordinates for ${job.contactName}: (${job.lat}, ${job.lon}) -> (${newLat}, ${newLon})`);
      }

      return {
        ...job,
        lat: newLat ?? job.lat,
        lon: newLon ?? job.lon,
        address: leg.address ? formatAddress(leg.address) : job.address,
        contactName: leg.name || job.contactName,
        phoneNumber: leg.phone || job.phoneNumber,
        orderData: job.orderData ? {
          ...job.orderData,
          is_northern_ireland: freshOrder.is_northern_ireland ?? (job.orderData as any).is_northern_ireland,
          ni_direction: (freshOrder as any).ni_direction ?? (job.orderData as any).ni_direction,
          ni_inbound_status: (freshOrder as any).ni_inbound_status ?? (job.orderData as any).ni_inbound_status,
          ni_inbound_ferry_crossed_at: (freshOrder as any).ni_inbound_ferry_crossed_at ?? (job.orderData as any).ni_inbound_ferry_crossed_at,
          foam_status: freshOrder.foam_status ?? (job.orderData as any).foam_status,
          scheduled_pickup_date: freshOrder.scheduled_pickup_date ?? job.orderData.scheduled_pickup_date,
          scheduled_delivery_date: freshOrder.scheduled_delivery_date ?? job.orderData.scheduled_delivery_date,
          order_collected: freshOrder.order_collected ?? job.orderData.order_collected,
          order_delivered: freshOrder.order_delivered ?? job.orderData.order_delivered,
          collection_confirmation_sent_at: freshOrder.collection_confirmation_sent_at ?? job.orderData.collection_confirmation_sent_at,
          pickup_date: (freshOrder.pickup_date as any) ?? job.orderData.pickup_date,
          delivery_date: (freshOrder.delivery_date as any) ?? job.orderData.delivery_date,
          status: (freshOrder.status as any) ?? job.orderData.status,
        } : job.orderData
      };
    });

    setSelectedJobs(updatedJobs);
    
    // Pass the fresh jobs directly instead of relying on state update timing
    calculateTimeslots(updatedJobs);
  };

  const [isReoptimising, setIsReoptimising] = useState(false);
  const handleReoptimise = async () => {
    const stops = selectedJobs.filter((j) => j.type !== 'break');
    if (stops.length < 3) return;
    const missing = stops.filter((j) => !j.lat || !j.lon);
    if (missing.length) {
      toast.error(`Add coordinates first: ${missing.map((j) => j.contactName).join(', ')}`);
      return;
    }
    const previous = [...selectedJobs];
    setIsReoptimising(true);
    try {
      const [h, m] = (startTime || '09:00').split(':');
      const { data, error } = await supabase.functions.invoke('route-optimize', {
        body: {
          mode: 'reorder',
          shift_start: `${h.padStart(2, '0')}:${(m || '00').padStart(2, '0')}`,
          stops: stops.map((j) => ({
            orderId: j.orderId, type: j.type, lat: j.lat, lon: j.lon,
            address: stopAddressText(j),
          })),
        },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      const byKey = new Map(stops.map((j) => [`${j.orderId}:${j.type}`, j]));
      if (data.bad_locations?.length) {
        const names = data.bad_locations.map((k: string) => byKey.get(k)?.contactName || k).join(', ');
        toast.error(`Route not changed — map pin doesn't match the postcode for: ${names}. Fix the location first.`);
        return;
      }
      const ordered = (data.order as string[]).map((k) => byKey.get(k)).filter(Boolean) as typeof stops;
      if (ordered.length !== stops.length) throw new Error('Optimiser returned an incomplete route');
      // Put breaks back at roughly the same point in the day
      const result: any[] = [...ordered];
      previous.forEach((j, i) => {
        if (j.type !== 'break') return;
        const pos = Math.round((i / Math.max(1, previous.length - 1)) * result.length);
        result.splice(Math.min(pos, result.length), 0, j);
      });
      setSelectedJobs(result);
      calculateTimeslots(result);
      const mins = data.duration_s ? Math.round(data.duration_s / 60) : null;
      const miles = data.distance_m ? (data.distance_m / 1609.34).toFixed(1) : null;
      toast.success(
        `Route re-optimised${mins ? ` · ${Math.floor(mins / 60)}h ${mins % 60}m driving` : ''}${miles ? ` · ${miles} miles` : ''}`,
        { action: { label: 'Undo', onClick: () => { setSelectedJobs(previous); calculateTimeslots(previous); } } },
      );
    } catch (err: any) {
      console.error('Re-optimise error:', err?.message);
      toast.error(`Couldn't re-optimise: ${err?.message || 'unknown error'}`);
    } finally {
      setIsReoptimising(false);
    }
  };

  // ---- Quick-clean filters for the Get Timeslots popup ----
  const isUncollectedDelivery = (j: any) => isRemovableUncollectedDelivery(j, selectedJobs, selectedDate);
  const isUninspectedDelivery = (j: any) => {
    if (j.type !== 'delivery') return false;
    const needs = (j.orderData?.needs_inspection ?? j.order?.needs_inspection) === true;
    const st = j.orderData?.inspection_status ?? j.order?.inspection_status;
    return needs && !isInspectionDoneForRouting(st);
  };
  const isNotCustomerDate = (j: any) =>
    isRemovableNotCustomerDate(j.type, selectedDate, j.orderData?.pickup_date, j.orderData?.delivery_date);
  const cleanCounts = {
    notCollected: selectedJobs.filter(isUncollectedDelivery).length,
    notInspected: selectedJobs.filter(isUninspectedDelivery).length,
    notCustomerDate: selectedJobs.filter(isNotCustomerDate).length,
  };
  const removeMatching = (pred: (j: any) => boolean, label: string) => {
    const previous = [...selectedJobs];
    const next = previous.filter((j) => !pred(j));
    const removed = previous.length - next.length;
    if (!removed) return;
    setSelectedJobs(next);
    if (next.some((j) => j.type !== 'break')) calculateTimeslots(next);
    toast.success(`Removed ${removed} ${label}`, {
      action: { label: 'Undo', onClick: () => { setSelectedJobs(previous); calculateTimeslots(previous); } },
    });
  };
  const [splitOpen, setSplitOpen] = useState(false);
  const saveSplitRoute = async (jobs: any[], name: string) => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { toast.error('Please sign in again'); return; }
    const jobData = jobs.map((job) => {
      const coords = savedStopCoords(job);
      return {
        orderId: job.orderId, type: job.type, address: job.address, contactName: job.contactName,
        phoneNumber: job.phoneNumber, order: job.order, estimatedTime: job.estimatedTime,
        lat: coords.lat ?? job.lat, lon: coords.lon ?? job.lon, addressSource: job.addressSource,
      };
    });
    const { error } = await supabase.from('saved_routes').insert({
      id: uuid(), name, job_data: jobData, start_time: startTime, starting_bikes: startingBikes,
      route_date: format(selectedDate, 'yyyy-MM-dd'), created_by: user.id,
    });
    if (error) toast.error(`Couldn't save: ${error.message}`); else toast.success(`Saved "${name}"`);
  };
  const splitStopsForTab = (jobs: any[]) => jobs.map((job, i) => {
    const coords = savedStopCoords(job);
    return {
      orderId: job.orderId, type: job.type, address: job.address, contactName: job.contactName,
      phoneNumber: job.phoneNumber, order: i + 1, lat: coords.lat ?? job.lat, lon: coords.lon ?? job.lon,
      breakDuration: job.breakDuration, breakType: job.breakType, addressSource: job.addressSource,
    };
  });
  const openSplitRoutesInTabs = (routes: any[][]) => {
    const urls = routes.map((jobs) => routeTabUrl({
      stashKey: stashRouteStops(splitStopsForTab(jobs)),
      routeDate: format(selectedDate, 'yyyy-MM-dd'),
      startTime,
    }));
    const blocked = openRouteTabs(urls);
    if (blocked > 0) toast.warning(blockedTabsMessage(blocked));
  };
  const renderCleanBar = (compact: boolean) => {
    const cls = compact ? 'flex-1 h-8 text-xs' : '';
    const stopCount = selectedJobs.filter((j) => j.type !== 'break').length;
    return (
      <div className={cn('flex flex-wrap gap-2', compact ? 'mt-2' : 'mt-3')}>
        <Button size="sm" variant="outline" className={cls} disabled={!cleanCounts.notCollected}
          onClick={() => removeMatching(isUncollectedDelivery, 'not-collected deliveries')}>
          Remove not collected ({cleanCounts.notCollected})
        </Button>
        <Button size="sm" variant="outline" className={cls} disabled={!cleanCounts.notInspected}
          onClick={() => removeMatching(isUninspectedDelivery, 'uninspected deliveries')}>
          Remove not inspected ({cleanCounts.notInspected})
        </Button>
        <Button size="sm" variant="outline" className={cls} disabled={!cleanCounts.notCustomerDate}
          onClick={() => removeMatching(isNotCustomerDate, 'not-customer-date stops')}>
          Remove not customer dates ({cleanCounts.notCustomerDate})
        </Button>
        <Button size="sm" variant="outline" className={cls} disabled={stopCount < 2}
          onClick={() => setSplitOpen(true)}>
          Split route ({stopCount})
        </Button>
      </div>
    );
  };

  const handleFlipRoute = async () => {
    if (selectedJobs.length < 2) return;
    try {
      const reversed = [...selectedJobs].reverse();
      setSelectedJobs(reversed);
      toast.success('Route flipped, recalculating timings...');
      calculateTimeslots(reversed);
    } catch (err: any) {
      console.error('Flip route error:', err);
      toast.error(`Failed to flip route: ${err?.message || err}`);
    }
  };

  /** Payload telling the edge functions which stops use a work address / neighbour */
  const buildAddressOverrides = (jobs: any[]) =>
    jobs
      // Ferry stops are always the hand-off depot — never a customer work address / neighbour
      .filter((j) => j.type !== 'break' && !(j.orderData && isFerryLeg(j.orderData, j.type)) && (j.addressSource === 'work' || j.neighbourNumber))
      .map((j) => ({
        orderId: j.orderId,
        jobType: j.type === 'pickup' ? 'pickup' : 'delivery',
        address: stopAddressText(j),
        source: j.addressSource || 'home',
        neighbourNumber: j.neighbourNumber || null,
      }));

  // Planner overrides for which address a stop should use (home vs work)
  const [addressOverrides, setAddressOverrides] = useState<Record<string, AddressSource>>({});

  // --- Alternative (work / neighbour) address handling -----------------------
  const stopKey = (job: any) => `${job.orderId}-${job.type}`;

  const getAltForJob = (job: any) => {
    if (!job?.orderData || job.type === 'break') return null;
    // The driver goes to the hand-off depot, so a customer's work address never applies
    if (isFerryLeg(job.orderData, job.type)) return null;
    const raw = job.type === 'pickup'
      ? (job.orderData as any).sender_alt_location
      : (job.orderData as any).receiver_alt_location;
    return parseAltLocation(raw);
  };

  /**
   * Decides whether a stop should use the home address or the customer's work
   * address for a given arrival time, honouring any manual planner override.
   */
  const applyAddressChoice = (job: any, timeHHMM?: string) => {
    if (job.type === 'break') return job;
    const alt = getAltForJob(job);
    if (!alt) return { ...job, altLocation: null, addressSource: 'home', altAddressText: '', neighbourNumber: null };

    const override = addressOverrides[stopKey(job)];
    const auto = resolveStopAddress(alt, selectedDate, timeHHMM);
    const source: AddressSource = override || auto.source;
    const workAddress = alt.work_address;
    const canUseWork = source === 'work' && hasWorkAddress(alt) && workAddress?.lat != null && workAddress?.lon != null;

    if (!canUseWork) {
      return {
        ...job,
        lat: job.homeLat ?? job.lat,
        lon: job.homeLon ?? job.lon,
        address: job.homeAddress ?? job.address,
        homeLat: job.homeLat ?? job.lat,
        homeLon: job.homeLon ?? job.lon,
        homeAddress: job.homeAddress ?? job.address,
        altLocation: alt,
        addressSource: 'home' as AddressSource,
        altAddressText: formatAltAddress(workAddress),
        neighbourNumber: alt.neighbour_number || null,
      };
    }

    return {
      ...job,
      homeLat: job.homeLat ?? job.lat,
      homeLon: job.homeLon ?? job.lon,
      homeAddress: job.homeAddress ?? job.address,
      lat: workAddress!.lat as number,
      lon: workAddress!.lon as number,
      address: formatAltAddress(workAddress),
      altLocation: alt,
      addressSource: 'work' as AddressSource,
      altAddressText: formatAltAddress(workAddress),
      neighbourNumber: alt.neighbour_number || null,
    };
  };

  /** Planner override: force a stop to the home or work address and re-time. */
  const toggleStopAddress = (job: any) => {
    const key = stopKey(job);
    const next: AddressSource = (job.addressSource === 'work' ? 'home' : 'work');
    setAddressOverrides((prev) => ({ ...prev, [key]: next }));
    const updated = selectedJobs.map((j: any) =>
      stopKey(j) === key ? applyAddressChoiceWithSource(j, next) : j
    );
    setSelectedJobs(updated as any);
    calculateTimeslots(updated as any);
  };

  const applyAddressChoiceWithSource = (job: any, source: AddressSource) => {
    const alt = getAltForJob(job);
    if (!alt) return job;
    const workAddress = alt.work_address;
    if (source === 'work' && workAddress?.lat != null && workAddress?.lon != null) {
      return {
        ...job,
        homeLat: job.homeLat ?? job.lat,
        homeLon: job.homeLon ?? job.lon,
        homeAddress: job.homeAddress ?? job.address,
        lat: workAddress.lat as number,
        lon: workAddress.lon as number,
        address: formatAltAddress(workAddress),
        addressSource: 'work' as AddressSource,
      };
    }
    return {
      ...job,
      lat: job.homeLat ?? job.lat,
      lon: job.homeLon ?? job.lon,
      address: job.homeAddress ?? job.address,
      addressSource: 'home' as AddressSource,
    };
  };


  const calculateTimeslots = async (jobsToCalculate?: SelectedJob[]) => {
    // Use passed jobs or fall back to state
    const rawJobs = jobsToCalculate || selectedJobs;

    if (rawJobs.length === 0) return;
    const runId = ++calcRunRef.current;
    const isLatest = () => runId === calcRunRef.current;
    setIsCalculating(true);
    setCalcProgress({ done: 0, total: 0 });
    setShowTimeslotDialog(true);

    // Refresh coordinates/contact from the live order so NI deliveries always
    // route to the ferry hand-off, even if the stop was added/saved earlier.
    const jobs = rawJobs.map((job: any) => {
      if (job.type === 'break' || !job.orderData) return job;
      // Ferry stops: address, name and pin all move to the hand-off depot together
      const pinned = pinFerryStop(job);
      if (pinned !== job) return pinned;
      if (job.addressSource === 'work') return job;
      const leg = getLegContact(job.orderData, job.type);
      if (leg.lat == null || leg.lon == null) return job;
      return {
        ...job,
        lat: leg.lat,
        lon: leg.lon,
        contactName: leg.name || job.contactName,
        phoneNumber: leg.phone || job.phoneNumber,
      };
    });

    // Group jobs by location first
    const groupedJobs = groupJobsByLocation(jobs);


    // Filter out breaks for coordinate validation and routing
    const routeJobs = groupedJobs.filter(job => job.type !== 'break');

    // Check for missing coordinates
    const jobsWithoutCoords = routeJobs.filter(job => !job.lat || !job.lon);
    if (jobsWithoutCoords.length > 0) {
      const addressList = jobsWithoutCoords.map(job => `${job.contactName} (${job.address})`).join('\n');
      toast.error(`Missing coordinates for addresses:\n${addressList}\n\nPlease ensure all addresses have latitude/longitude coordinates.`);
      if (isLatest()) setIsCalculating(false);
      return;
    }

    const baseCoords = { lat: 52.4690197, lon: -1.8757663 }; // Birmingham coordinates for Lawden Road, B10 0AD
    
    // Runs the arrival-time chain for a given ordered list of stops
    const legKey = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) =>
      `${a.lat.toFixed(5)},${a.lon.toFixed(5)}>${b.lat.toFixed(5)},${b.lon.toFixed(5)}`;
    const cachedTravel = async (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
      const k = legKey(a, b);
      const hit = legCacheRef.current.get(k);
      if (hit) return hit;
      const leg = await calculateTravelTime(a, b);
      legCacheRef.current.set(k, leg);
      return leg;
    };
    // Fetch every leg of the route in parallel (cap 6 at a time) before timing it
    const prefetchLegs = async (list: any[]) => {
      const points: { lat: number; lon: number }[] = [baseCoords];
      const seen = new Set<string>();
      for (const job of list) {
        if (job.type === 'break') continue;
        if (job.locationGroupId) {
          if (seen.has(job.locationGroupId)) continue;
          seen.add(job.locationGroupId);
        }
        points.push({ lat: job.lat!, lon: job.lon! });
      }
      points.push(baseCoords);
      const pairs: [any, any][] = [];
      const keys = new Set<string>();
      for (let i = 0; i < points.length - 1; i++) {
        const k = legKey(points[i], points[i + 1]);
        if (keys.has(k) || legCacheRef.current.has(k)) continue;
        keys.add(k);
        pairs.push([points[i], points[i + 1]]);
      }
      let done = 0;
      if (isLatest()) setCalcProgress({ done: 0, total: pairs.length });
      let next = 0;
      const worker = async () => {
        while (next < pairs.length) {
          const [a, b] = pairs[next++];
          await cachedTravel(a, b);
          done++;
          if (isLatest()) setCalcProgress({ done, total: pairs.length });
        }
      };
      await Promise.all(Array.from({ length: Math.min(6, pairs.length) }, worker));
    };

    const computeChain = async (list: any[]) => {
      await prefetchLegs(list);
      const updatedJobs: any[] = [];
      let currentTime = new Date(`2024-01-01 ${startTime}`);
      const startClock = new Date(currentTime.getTime());
      let lastLocationCoords = baseCoords;
      let processedLocationGroups = new Set<string>();
      let totalMeters = 0;

      for (let i = 0; i < list.length; i++) {
        const job = list[i];

        if (job.type === 'break') {
          // For breaks, just add the break duration
          currentTime = new Date(currentTime.getTime() + (job.breakDuration || 15) * 60000);
          const roundedBreakTime = roundTimeToNext5Minutes(currentTime);
          updatedJobs.push({
            ...job,
            estimatedTime: roundedBreakTime.toTimeString().slice(0, 5)
          });
          currentTime = roundedBreakTime;
        } else {
          // Check if this is a grouped location and if we've already calculated travel time for this group
          const isNewLocation = !job.locationGroupId || !processedLocationGroups.has(job.locationGroupId);

          if (isNewLocation) {
            // Calculate travel time only for the first job at this location
            const leg = await cachedTravel(lastLocationCoords, { lat: job.lat!, lon: job.lon! });
            currentTime = new Date(currentTime.getTime() + leg.minutes * 60000);
            totalMeters += leg.meters;

            // Round to next 5-minute increment for arrival time
            const roundedJobTime = roundTimeToNext5Minutes(currentTime);

            // Mark this location group as processed
            if (job.locationGroupId) {
              processedLocationGroups.add(job.locationGroupId);
            }

            // Update last location for next calculation
            lastLocationCoords = { lat: job.lat!, lon: job.lon! };

            // Set the arrival time for this job
            updatedJobs.push({
              ...job,
              estimatedTime: roundedJobTime.toTimeString().slice(0, 5)
            });

            // Add 15 minutes service time for this job
            currentTime = new Date(roundedJobTime.getTime() + 15 * 60000);
          } else {
            // This is a subsequent job at the same location - same arrival time, but add service time
            const arrivalTime = new Date(currentTime.getTime() - 15 * 60000); // Subtract the service time from previous job
            updatedJobs.push({
              ...job,
              estimatedTime: arrivalTime.toTimeString().slice(0, 5)
            });

            // Add 15 minutes service time for this additional job
            currentTime = new Date(currentTime.getTime() + 15 * 60000);
          }
        }
      }

      // Return leg to depot
      const returnLeg = await cachedTravel(lastLocationCoords, baseCoords);
      currentTime = new Date(currentTime.getTime() + returnLeg.minutes * 60000);
      totalMeters += returnLeg.meters;
      const endTimeRounded = roundTimeToNext5Minutes(currentTime);
      const durationMinutes = Math.round((endTimeRounded.getTime() - startClock.getTime()) / 60000);

      return {
        updatedJobs,
        stats: {
          endTime: endTimeRounded.toTimeString().slice(0, 5),
          distanceMiles: totalMeters / 1609.34,
          durationMinutes,
        },
      };
    };

    try {
      // First pass uses whatever address the stop already has
      let result = await computeChain(groupedJobs);

      // Second pass: some customers can be collected from / delivered to their
      // workplace during work hours. Now that we have provisional arrival times
      // we can pick the right address and re-time the route.
      const withResolved = result.updatedJobs.map((job) => applyAddressChoice(job, job.estimatedTime));
      const addressChanged = withResolved.some(
        (job, index) => job.lat !== result.updatedJobs[index].lat || job.lon !== result.updatedJobs[index].lon
      );
      if (addressChanged) {
        result = await computeChain(withResolved);
      } else {
        result = { ...result, updatedJobs: withResolved };
      }

      if (!isLatest()) return;
      setRouteStats(result.stats);
      setSelectedJobs(result.updatedJobs);
      setShowTimeslotDialog(true);

    } catch (error) {
      if (!isLatest()) return;
      console.error('Error calculating timeslots:', error);
      toast.error('Failed to calculate timeslots. Please try again.');
      setRouteStats(null);
      
      // Fallback to mock calculation, using the stops this run was given
      const updatedJobs = jobs.map((job: any, index: number) => {
        const startDateTime = new Date(`2024-01-01 ${startTime}`);
        const travelTimeMinutes = (index + 1) * 15; // Mock 15 minutes between stops
        const arrivalTime = new Date(startDateTime.getTime() + travelTimeMinutes * 60000);
        
        return {
          ...job,
          estimatedTime: arrivalTime.toTimeString().slice(0, 5)
        };
      });

      setSelectedJobs(updatedJobs);
      setShowTimeslotDialog(true);
    } finally {
      if (isLatest()) setIsCalculating(false);
    }
  };

  const calculateTravelTime = async (fromCoords: { lat: number; lon: number }, toCoords: { lat: number; lon: number }): Promise<{ minutes: number; meters: number }> => {
    try {
      const apiKey = import.meta.env.VITE_GEOAPIFY_API_KEY;
      if (!apiKey) {
        console.warn('Geoapify API key not found, using default travel time');
        return { minutes: 15, meters: 0 };
      }

      // Format waypoints as lat,lon pairs separated by pipe
      const waypoints = `${fromCoords.lat},${fromCoords.lon}|${toCoords.lat},${toCoords.lon}`;
      const url = `https://api.geoapify.com/v1/routing?waypoints=${waypoints}&mode=light_truck&type=short&traffic=approximated&format=json&apiKey=${apiKey}`;
      
      const response = await fetch(url);
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        console.error('Geoapify API error:', response.status, errorData);
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      
      const data = await response.json();
      
      if (data.results && data.results.length > 0) {
        const travelTimeSeconds = data.results[0].time || 900;
        const distanceMeters = data.results[0].distance || 0;
        return { minutes: Math.ceil(travelTimeSeconds / 60), meters: distanceMeters };
      } else {
        console.warn('No route found, using default travel time');
        return { minutes: 15, meters: 0 };
      }
    } catch (error) {
      console.error('Error calculating travel time:', error);
      return { minutes: 15, meters: 0 };
    }
  };





  // WhatsApp: Send grouped timeslots for a single location
  const sendGroupedTimeslotsWhatsApp = async (locationGroupId: string) => {
    const jobsAtLocation = selectedJobs.filter(job => 
      job.locationGroupId === locationGroupId && job.type !== 'break'
    );
    
    if (jobsAtLocation.length === 0) return;

    setIsSendingTimeslots(true);
    try {
      const primaryJob = jobsAtLocation[0];
      if (!primaryJob.estimatedTime) return;
      
      const deliveryTime = `${primaryJob.estimatedTime}:00`;
      
      const [jobHours, jobMinutes] = primaryJob.estimatedTime.split(':').map(Number);
      const dateStr = format(selectedDate, 'yyyy-MM-dd');
      const [year, month, day] = dateStr.split('-').map(Number);
      const scheduledDateTime = new Date(year, month - 1, day, jobHours, jobMinutes, 0, 0);
      
      // Build collection/delivery job lists
      const collections: string[] = [];
      const deliveries: string[] = [];
      
      jobsAtLocation.forEach(job => {
        const bikeInfo = describeBikes(job.orderData) + ((job.orderData as any)?.customer_order_number ? ` (Order #: ${(job.orderData as any).customer_order_number})` : "");
        if (job.type === 'pickup') collections.push(bikeInfo);
        else if (job.type === 'delivery') deliveries.push(bikeInfo);
      });
      
      // Update ALL jobs at this location in DB
      for (const job of jobsAtLocation) {
        const updateField = job.type === 'pickup' ? 'pickup_timeslot' : 'delivery_timeslot';
        const dateField = job.type === 'pickup' ? 'scheduled_pickup_date' : 'scheduled_delivery_date';
        
        await supabase.from('orders').update({ 
          [updateField]: deliveryTime,
          [dateField]: scheduledDateTime.toISOString()
        }).eq('id', job.orderId);
          
        let newStatus: any = 'scheduled';
        if (job.type === 'pickup') {
          newStatus = "collection_scheduled";
        } else if (job.type === 'delivery') {
          const order = job.orderData;
          const pickupDate = order?.scheduled_pickup_date;
          if (pickupDate) {
            newStatus = new Date(pickupDate).toDateString() === scheduledDateTime.toDateString() ? "scheduled" : "delivery_scheduled";
          } else {
            newStatus = "delivery_scheduled";
          }
        }
        await supabase.from('orders').update({ status: newStatus }).eq('id', job.orderId);
      }
      
      // Send via WhatsApp grouped_timeslot template
      const { data, error } = await supabase.functions.invoke('send-sendzen-whatsapp', {
        body: {
          orderId: primaryJob.orderId,
          type: "grouped_timeslot",
          recipientType: primaryJob.type === 'pickup' ? 'sender' : 'receiver',
          deliveryTime: primaryJob.estimatedTime,
          collectionJobList: collections.length > 0 ? "Collections: " + collections.join(', ') : "",
          deliveryJobList: deliveries.length > 0 ? "Deliveries: " + deliveries.join(', ') : "",
          relatedJobs: jobsAtLocation.slice(1).map(j => ({
            orderId: j.orderId,
            jobType: j.type === 'pickup' ? 'pickup' : 'delivery',
          })),
          addressOverrides: buildAddressOverrides(jobsAtLocation),
        }
      });

      const body = await readSendBody(data, error);
      if (body?.whatsapp?.success || (!error && data?.success)) {
        toast.success(`WhatsApp grouped timeslot sent for ${jobsAtLocation.length} jobs`);
      } else {
        const details = whatsappFailureDetails([body]);
        toast.error(`WhatsApp failed: ${details.reason || body?.error || error?.message || 'Unknown error'}`, {
          description: details.requestIds.length
            ? `SendZen request ID: ${details.requestIds[0]}. The email and Shipday update are sent separately.`
            : 'The email and Shipday update are sent separately.',
          duration: Infinity,
          closeButton: true,
        });
      }
    } catch (error) {
      console.error('Error sending WhatsApp grouped timeslots:', error);
      toast.error('Failed to send WhatsApp grouped timeslots');
    } finally {
      setIsSendingTimeslots(false);
    }
  };

  // WhatsApp: Send all timeslots (no 4-minute delay)
  // Name and save the route first; the save popup then sends the timeslots
  const requestSendAllTimeslots = () => {
    const sendable = selectedJobs.filter(job => job.type !== 'break' && job.estimatedTime && job.lat && job.lon);
    if (sendable.length === 0) {
      toast.error('No jobs with valid timeslots and coordinates to send');
      return;
    }
    setSaveBeforeSend(true);
    setShowSaveRouteDialog(true);
  };

  const sendAllTimeslotsWhatsApp = async () => {
    const jobsToSend = selectedJobs.filter(job => 
      job.type !== 'break' && job.estimatedTime && job.lat && job.lon
    );
    
    if (jobsToSend.length === 0) {
      toast.error('No jobs with valid timeslots and coordinates to send');
      return;
    }

    setIsSendingTimeslots(true);
    let successCount = 0;
    let failureCount = 0;
    // orderId+type -> each channel's own result
    const jobSendResults = new Map<string, StopChannelResults>();
    const sendBodies: (TimeslotSendBody | null)[] = [];
    const recordSend = (jobs: SelectedJob[], body: TimeslotSendBody | null) => {
      sendBodies.push(body);
      jobs.forEach(j => jobSendResults.set(
        `${j.orderId}-${j.type}`,
        stopChannelResults(body, { orderId: j.orderId, jobType: j.type === 'pickup' ? 'pickup' : 'delivery' }),
      ));
      return !!body?.whatsapp?.success;
    };

    try {
      // Group jobs by coordinates (same logic as sendAllTimeslots)
      const processedGroupIds = new Set<string>();
      const groupedLocationMap = new Map<string, SelectedJob[]>();
      const standaloneJobs: SelectedJob[] = [];
      const coordinateGroups: { [key: string]: SelectedJob[] } = {};
      // Same grouping as the stop cards: same place AND same customer.
      for (const job of groupJobsByLocation(jobsToSend)) {
        const key = job.locationGroupId;
        if (!key) { standaloneJobs.push(job); continue; }
        (coordinateGroups[key] ||= []).push(job);
      }
      // Jobs without coordinates are dropped by groupJobsByLocation; keep them standalone.
      for (const job of jobsToSend) {
        if (!job.lat || !job.lon) standaloneJobs.push(job);
      }

      for (const [groupKey, jobs] of Object.entries(coordinateGroups)) {
        if (jobs.length >= 2) groupedLocationMap.set(groupKey, jobs);
        else standaloneJobs.push(jobs[0]);
      }

      // Process grouped locations
      for (const [locationGroupId, jobsAtLocation] of groupedLocationMap.entries()) {
        if (processedGroupIds.has(locationGroupId)) continue;
        processedGroupIds.add(locationGroupId);

        try {
          const primaryJob = jobsAtLocation[0];
          const deliveryTime = `${primaryJob.estimatedTime}:00`;
          const [jobHours, jobMinutes] = primaryJob.estimatedTime!.split(':').map(Number);
          const dateStr = format(selectedDate, 'yyyy-MM-dd');
          const [year, month, day] = dateStr.split('-').map(Number);
          const scheduledDateTime = new Date(year, month - 1, day, jobHours, jobMinutes, 0, 0);
          
          const collections: string[] = [];
          const deliveries: string[] = [];
          jobsAtLocation.forEach(job => {
            const bikeInfo = describeBikes(job.orderData) + ((job.orderData as any)?.customer_order_number ? ` (Order #: ${(job.orderData as any).customer_order_number})` : "");
            if (job.type === 'pickup') collections.push(bikeInfo);
            else if (job.type === 'delivery') deliveries.push(bikeInfo);
          });
          
          // Update all jobs in DB
          for (const job of jobsAtLocation) {
            const updateField = job.type === 'pickup' ? 'pickup_timeslot' : 'delivery_timeslot';
            const dateField = job.type === 'pickup' ? 'scheduled_pickup_date' : 'scheduled_delivery_date';
            await supabase.from('orders').update({ [updateField]: deliveryTime, [dateField]: scheduledDateTime.toISOString() }).eq('id', job.orderId);
            
            let newStatus: any = 'scheduled';
            if (job.type === 'pickup') newStatus = "collection_scheduled";
            else if (job.type === 'delivery') {
              const pickupDate = job.orderData?.scheduled_pickup_date;
              if (pickupDate) newStatus = new Date(pickupDate).toDateString() === scheduledDateTime.toDateString() ? "scheduled" : "delivery_scheduled";
              else newStatus = "delivery_scheduled";
            }
            await supabase.from('orders').update({ status: newStatus }).eq('id', job.orderId);
          }
          
          // Send grouped WhatsApp message
          const { data, error } = await supabase.functions.invoke('send-sendzen-whatsapp', {
            body: {
              orderId: primaryJob.orderId,
              type: "grouped_timeslot",
              recipientType: primaryJob.type === 'pickup' ? 'sender' : 'receiver',
              deliveryTime: primaryJob.estimatedTime,
              collectionJobList: collections.length > 0 ? "Collections: " + collections.join(', ') : "",
              deliveryJobList: deliveries.length > 0 ? "Deliveries: " + deliveries.join(', ') : "",
              relatedJobs: jobsAtLocation.slice(1).map(j => ({
                orderId: j.orderId,
                jobType: j.type === 'pickup' ? 'pickup' : 'delivery',
              })),
              addressOverrides: buildAddressOverrides(jobsAtLocation),
              waitForChannels: true,
            }
          });

          const wasSuccess = recordSend(jobsAtLocation, await readSendBody(data, error));
          if (!wasSuccess) failureCount++;
          else successCount++;
          
          // Throttle to prevent WhatsApp rate limiting
          await new Promise(resolve => setTimeout(resolve, 500));
        } catch {
          failureCount++;
          recordSend(jobsAtLocation, null);
        }
      }

      // Process standalone jobs
      for (const job of standaloneJobs) {
        try {
          const deliveryTime = `${job.estimatedTime}:00`;
          const [hours, minutes] = job.estimatedTime!.split(':').map(Number);
          const dateStr = format(selectedDate, 'yyyy-MM-dd');
          const [year, month, day] = dateStr.split('-').map(Number);
          const scheduledDateTime = new Date(year, month - 1, day, hours, minutes, 0, 0);
          
          const updateField = job.type === 'pickup' ? 'pickup_timeslot' : 'delivery_timeslot';
          const dateField = job.type === 'pickup' ? 'scheduled_pickup_date' : 'scheduled_delivery_date';
          await supabase.from('orders').update({ [updateField]: deliveryTime, [dateField]: scheduledDateTime.toISOString() }).eq('id', job.orderId);
          
          let newStatus: any = 'scheduled';
          if (job.type === 'pickup') newStatus = "collection_scheduled";
          else if (job.type === 'delivery') {
            const pickupDate = job.orderData?.scheduled_pickup_date;
            if (pickupDate) newStatus = new Date(pickupDate).toDateString() === scheduledDateTime.toDateString() ? "scheduled" : "delivery_scheduled";
            else newStatus = "delivery_scheduled";
          }
          await supabase.from('orders').update({ status: newStatus }).eq('id', job.orderId);
          
          const sendzenType = job.type === 'pickup' ? 'collection_timeslots' : 'delivery_timeslot';
          const { data, error } = await supabase.functions.invoke('send-sendzen-whatsapp', {
            body: {
              orderId: job.orderId,
              type: sendzenType,
              recipientType: job.type === 'pickup' ? 'sender' : 'receiver',
              deliveryTime: job.estimatedTime,
              addressOverrides: buildAddressOverrides([job]),
              waitForChannels: true,
            }
          });

          const wasSuccess = recordSend([job], await readSendBody(data, error));
          if (!wasSuccess) failureCount++;
          else successCount++;
          
          // Throttle to prevent WhatsApp rate limiting
          await new Promise(resolve => setTimeout(resolve, 500));
        } catch {
          failureCount++;
          recordSend([job], null);
        }
      }

      // Send route report
      const jobResults = jobsToSend.map(job => {
        const jobIndex = selectedJobs.findIndex(j => j.orderId === job.orderId && j.type === job.type);
        return {
          job,
          bikeCount: jobIndex >= 0 ? calculateBikeCountAtJob(jobIndex) : 0,
          results: jobSendResults.get(`${job.orderId}-${job.type}`)
            ?? stopChannelResults(null, { orderId: job.orderId, jobType: job.type === 'pickup' ? 'pickup' : 'delivery' }),
        };
      });
      const shipdayCounts = countChannel(jobResults.map(r => r.results.shipday));
      const emailCounts = countChannel(jobResults.map(r => r.results.email));
      const whatsappFailure = whatsappFailureDetails(sendBodies);

      // Include breaks
      const breakJobs = selectedJobs.filter(job => job.type === 'break');
      for (const breakJob of breakJobs) {
        const jobIndex = selectedJobs.findIndex(j => j.orderId === breakJob.orderId && j.type === breakJob.type);
        jobResults.push({
          job: breakJob,
          bikeCount: jobIndex >= 0 ? calculateBikeCountAtJob(jobIndex) : startingBikes,
          results: {
            whatsapp: { success: false, skipped: true },
            shipday: { success: false, skipped: true },
            email: { success: false, skipped: true },
          }
        });
      }

      jobResults.sort((a, b) => {
        const indexA = selectedJobs.findIndex(j => j.orderId === a.job.orderId && j.type === a.job.type);
        const indexB = selectedJobs.findIndex(j => j.orderId === b.job.orderId && j.type === b.job.type);
        return indexA - indexB;
      });

      if (jobResults.length > 0) {
        const summary = {
          totalStops: jobResults.length,
          totalPickups: jobResults.filter(r => r.job.type === 'pickup').length,
          totalDeliveries: jobResults.filter(r => r.job.type === 'delivery').length,
          totalBreaks: jobResults.filter(r => r.job.type === 'break').length,
          whatsappSuccess: successCount,
          whatsappFailed: failureCount,
          shipdaySuccess: shipdayCounts.success,
          shipdayFailed: shipdayCounts.failed,
          shipdaySkipped: shipdayCounts.skipped,
          emailSuccess: emailCounts.success,
          emailFailed: emailCounts.failed,
          emailSkipped: emailCounts.skipped,
          whatsappError: whatsappFailure.reason,
          whatsappRequestIds: whatsappFailure.requestIds,
        };

        const reportPayload = {
          date: format(selectedDate, 'EEEE, d MMMM yyyy'),
          startTime,
          startingBikes,
          stops: jobResults.map((result, index) => ({
            sequence: index + 1,
            type: result.job.type,
            contactName: result.job.contactName,
            address: result.job.address,
            estimatedTime: result.job.estimatedTime || '',
            bikesOnboard: result.bikeCount,
            ...(() => {
              const od: any = result.job.orderData || {};
              const groups = new Map<string, { label: string; quantity: number }>();
              const list: any[] = Array.isArray(od.bikes) ? od.bikes : [];
              for (const b of list) {
                const parts = [b?.brand, b?.model].map((s: any) => (s || '').toString().trim()).filter(Boolean).join(' ');
                const type = (b?.type || '').toString().trim();
                const label = type ? `${parts || 'Bike'} — ${type}` : parts || 'Bike';
                const g = groups.get(label.toLowerCase());
                if (g) g.quantity += 1; else groups.set(label.toLowerCase(), { label, quantity: 1 });
              }
              let bikes = Array.from(groups.values());
              if (bikes.length === 0) {
                const label = [od.bike_brand ?? od.bikeBrand, od.bike_model ?? od.bikeModel].filter(Boolean).join(' ') || 'Bike';
                bikes = [{ label, quantity: Number(od.bike_quantity ?? od.bikeQuantity) || 1 }];
              }
              return { bikes, bikeQuantity: bikes.reduce((s, g) => s + g.quantity, 0) };
            })(),
            trackingNumber: result.job.orderData?.tracking_number,
            bikeBrand: result.job.orderData?.bike_brand,
            bikeModel: result.job.orderData?.bike_model,
            breakDuration: result.job.breakDuration,
            breakType: result.job.breakType,
            results: result.results,
          })),
          summary,
        };

        try {
          await supabase.functions.invoke('send-route-report', { body: reportPayload });
          toast.success('Route report emailed');
        } catch {
          toast.warning('Route report failed');
        }
      }

      if (successCount > 0 && failureCount === 0) {
        toast.success(`All ${successCount} WhatsApp messages sent!`);
      } else if (successCount > 0) {
        toast.success(`${successCount} sent, ${failureCount} failed via WhatsApp`);
      } else {
        toast.error(`All ${failureCount} WhatsApp messages failed`);
      }
      if (failureCount > 0) {
        const ids = whatsappFailure.requestIds;
        toast.error(`WhatsApp was refused by SendZen${whatsappFailure.reason ? `: ${whatsappFailure.reason}` : ''}`, {
          description: ids.length
            ? `SendZen request ID${ids.length > 1 ? 's' : ''}: ${ids.join(', ')}`
            : 'SendZen gave no request ID for these sends.',
          duration: Infinity,
          closeButton: true,
          ...(ids.length ? { action: { label: 'Copy', onClick: () => { void navigator.clipboard?.writeText(ids.join('\n')); } } } : {}),
        });
      }
      const part = (c: { success: number; failed: number; skipped: number }, done: string, none: string) =>
        [`${c.success} ${done}`, c.failed ? `${c.failed} failed` : '', c.skipped ? `${c.skipped} ${none}` : ''].filter(Boolean).join(', ');
      const channelLine = `Emails: ${part(emailCounts, 'sent', 'without an address')} · Shipday: ${part(shipdayCounts, 'updated', 'not in Shipday yet')}`;
      if (emailCounts.failed || shipdayCounts.failed) toast.error(channelLine, { duration: Infinity, closeButton: true });
      else toast.success(channelLine);


    } catch (error) {
      console.error('Error in WhatsApp bulk send:', error);
      toast.error('Failed to send WhatsApp timeslots');
    } finally {
      setIsSendingTimeslots(false);
    }
  };

  const availableJobs = getJobsFromOrders();
  const totalUnfilteredJobs = getJobsFromOrders(false).length;
  const hasActiveFilters = filterDate || showCollectedOnly || showCollectionToday || showExpiredDatesOnly;
  const visibleShipdayIds = [...new Set([
    ...availableJobs.flatMap(job => {
      const id = job.type === 'pickup' ? job.order.shipday_pickup_id : job.order.shipday_delivery_id;
      return id ? [id] : [];
    }),
    // Also check jobs on the current route, even if they aren't in the visible list
    ...selectedJobs.flatMap(j => {
      if (!j.orderData || (j.type !== 'pickup' && j.type !== 'delivery')) return [];
      const id = j.type === 'pickup' ? j.orderData.shipday_pickup_id : j.orderData.shipday_delivery_id;
      return id ? [id] : [];
    }),
  ])];
  const visibleShipdaySignature = visibleShipdayIds.slice().sort().join('|');

  React.useEffect(() => {
    if (!onVerifyVisibleShipday) return;
    onVerifyVisibleShipday(visibleShipdayIds);
  }, [onVerifyVisibleShipday, visibleShipdaySignature]);

  if (import.meta.env.DEV) {
    // eslint-disable-next-line no-console
    console.debug('[RouteBuilder] availableJobs', {
      filterDate: filterDate ? format(filterDate, 'yyyy-MM-dd') : null,
      showExpiredDatesOnly,
      showInspectedOnly,
      showCollectedOnly,
      showCollectionToday,
      total: availableJobs.length,
      unfiltered: totalUnfilteredJobs,
    });
  }


  // Helper to get Shipday status for a job
  const getShipdayStatus = (order: OrderData, jobType: 'pickup' | 'delivery', routeDay?: string): 'verified' | 'missing' | 'none' | 'pending' | 'stale' | 'other_day' => {
    const shipdayId = jobType === 'pickup' ? order.shipday_pickup_id : order.shipday_delivery_id;
    if (!shipdayId) return 'none';
    if (shipdayVerification[shipdayId] === true) {
      // Route stops: an open Shipday job on a different day isn't on this route
      const plannedDay = shipdayExpectedDates[shipdayId];
      if (routeDay && plannedDay && plannedDay !== routeDay) return 'other_day';
      // Ferry legs must point at the Manchester hand-off point. Jobs created before
      // the order was flagged as a ferry job still carry the customer's own address.
      if (isFerryLeg(order, jobType)) {
        const addr = (shipdayPickupAddresses[shipdayId] || '').toLowerCase();
        if (addr && !isFerryHandoffAddress(order, addr)) return 'stale';
      }
      return 'verified';
    }
    if (shipdayVerification[shipdayId] === false) return 'missing';
    return 'pending';
  };

  const [syncingShipdayIds, setSyncingShipdayIds] = useState<Set<string>>(new Set());

  const handleAddToShipday = async (e: React.MouseEvent, orderId: string, jobType: 'pickup' | 'delivery') => {
    e.stopPropagation();
    const key = `${orderId}-${jobType}`;
    setSyncingShipdayIds(prev => new Set(prev).add(key));
    try {
      const routeJob = selectedJobs.find((j: any) => j.orderId === orderId && j.type === jobType);
      const ov = routeJob ? buildAddressOverrides([routeJob])[0] : undefined;
      await createShipdayOrder(orderId, jobType, undefined, undefined, ov ? { source: ov.source as any, address: ov.address, neighbourNumber: ov.neighbourNumber } : null);
      toast.success(`${jobType === 'pickup' ? 'Collection' : 'Delivery'} added to Shipday`);
      onReVerifyShipday?.();
    } catch (err: any) {
      toast.error(`Failed to add to Shipday: ${err.message}`);
    } finally {
      setSyncingShipdayIds(prev => { const next = new Set(prev); next.delete(key); return next; });
    }
  };

  const [isLoadingShipday, setIsLoadingShipday] = useState(false);
  const [pendingShipdayPush, setPendingShipdayPush] = useState<{ count: number; moves?: number; dayLabel?: string; run: () => Promise<void> } | null>(null);

  const missingVisibleShipdayJobs = availableJobs.filter(
    (job): job is typeof job & { type: 'pickup' | 'delivery' } =>
      (job.type === 'pickup' || job.type === 'delivery') &&
      getShipdayStatus(job.order, job.type) === 'missing'
  );

  const handleAddAllMissingToShipday = async () => {
    if (missingVisibleShipdayJobs.length === 0) {
      toast.info('No confirmed missing jobs to add');
      return;
    }

    const jobsToAdd = [...missingVisibleShipdayJobs];
    const doPush = async () => {
      setIsLoadingShipday(true);
      toast.info(`Adding ${jobsToAdd.length} missing jobs to Shipday...`);
      let success = 0;
      let failed = 0;

      let blocked = 0;
      for (const job of jobsToAdd) {
        try {
          await createShipdayOrder(job.orderId, job.type);
          success++;
        } catch (err) {
          if ((err as { blocked?: string })?.blocked) { blocked++; continue; }
          console.error('Failed to add missing job to Shipday', job, err);
          failed++;
        }
      }

      const blockedNote = blocked > 0 ? `, ${blocked} skipped (failed or cancelled — needs a new day first)` : '';
      if (failed === 0) toast.success(`${success} missing jobs added to Shipday${blockedNote}`);
      else toast.warning(`${success} added, ${failed} failed${blockedNote}`);
      onReVerifyShipday?.();
      setIsLoadingShipday(false);
    };

    if (jobsToAdd.length > 20) {
      notify.confirm({
        title: `Add ${jobsToAdd.length} missing jobs to Shipday?`,
        confirmLabel: 'Add all',
        onConfirm: doPush,
      });
      return;
    }

    await doPush();
  };

  // Route jobs (timeslot popup) not yet on Shipday for this route's day
  const routeDayStr = format(selectedDate, 'yyyy-MM-dd');
  const routeStops = selectedJobs.filter(
    (j): j is typeof j & { type: 'pickup' | 'delivery' } => j.type === 'pickup' || j.type === 'delivery'
  );
  const routeJobsMissingShipday = routeStops.filter(
    (j) => !j.orderData || getShipdayStatus(j.orderData, j.type, routeDayStr) !== 'verified'
  );

  const describeRouteStop = (job: { orderId: string; type: 'pickup' | 'delivery'; orderData?: any }) => {
    const contact = job.type === 'pickup' ? job.orderData?.sender : job.orderData?.receiver;
    const ref = job.orderData?.tracking_number || job.orderId.slice(0, 8);
    return `${contact?.name || ref} (${job.type === 'pickup' ? 'collection' : 'delivery'})`;
  };

  // Keep route stops in step with the order's real Shipday ids
  const applyShipdayIdsToRoute = (updates: Map<string, { shipday_pickup_id?: string | null; shipday_delivery_id?: string | null }>) => {
    if (updates.size === 0) return;
    setSelectedJobs(prev => prev.map(j => {
      const u = updates.get(j.orderId);
      if (!u || !j.orderData) return j;
      return { ...j, orderData: { ...j.orderData, ...u } };
    }));
  };

  const handleAddRouteJobsToShipday = async () => {
    if (routeStops.length === 0) {
      toast.info('There are no stops on this route');
      return;
    }
    const routeDay = routeDayStr;
    const routeDayLabel = format(selectedDate, 'EEE d MMM');
    const stops = [...routeStops];

    // 1. Read each order's current Shipday ids and ask Shipday which jobs are
    //    still open and for which day, so stops added after the route was built
    //    (or left over from an older route) are never skipped by mistake.
    setIsLoadingShipday(true);
    let decisions: Array<{ job: any; action: 'create' | 'move' | 'skip'; reason: string }> = [];
    try {
      const orderIds = [...new Set(stops.map(j => j.orderId))];
      const fresh = new Map<string, { status: string | null; shipday_pickup_id: string | null; shipday_delivery_id: string | null }>();
      for (let i = 0; i < orderIds.length; i += 100) {
        const { data, error } = await supabase
          .from('orders')
          .select('id, status, shipday_pickup_id, shipday_delivery_id')
          .in('id', orderIds.slice(i, i + 100));
        if (error) throw error;
        (data || []).forEach((o: any) => fresh.set(o.id, o));
      }
      applyShipdayIdsToRoute(new Map([...fresh].map(([id, o]) => [id, { shipday_pickup_id: o.shipday_pickup_id, shipday_delivery_id: o.shipday_delivery_id }])));

      const states = stops.map(j => {
        const o = fresh.get(j.orderId);
        const sid = j.type === 'pickup'
          ? (o ? o.shipday_pickup_id : j.orderData?.shipday_pickup_id)
          : (o ? o.shipday_delivery_id : j.orderData?.shipday_delivery_id);
        return { ...j, shipdayId: sid ? String(sid) : null, orderStatus: o?.status ?? j.orderData?.status ?? null };
      });

      const shipdayIds = [...new Set(states.map(st => st.shipdayId).filter((x): x is string => !!x))];
      const open: Record<string, boolean> = {};
      const days: Record<string, string> = {};
      for (let i = 0; i < shipdayIds.length; i += 200) {
        const { data, error } = await supabase.functions.invoke('verify-shipday-orders', {
          body: { shipdayIds: shipdayIds.slice(i, i + 200) },
        });
        if (error) throw error;
        Object.assign(open, data?.results || {});
        Object.assign(days, data?.expectedDates || {});
      }
      if (shipdayIds.length > 0) onVerifyVisibleShipday?.(shipdayIds);

      decisions = planRouteShipdayPush(
        states.map(st => ({
          ...st,
          onShipday: st.shipdayId ? open[st.shipdayId] : undefined,
          shipdayDate: st.shipdayId ? days[st.shipdayId] ?? null : null,
        })),
        routeDay,
      );
    } catch (err: any) {
      console.error('Could not check route stops against Shipday', err);
      toast.error(`Couldn't check Shipday, nothing was sent: ${err?.message || 'unknown error'}`);
      setIsLoadingShipday(false);
      return;
    }
    setIsLoadingShipday(false);

    const toSend = decisions.filter(d => d.action !== 'skip');
    const moves = toSend.filter(d => d.action === 'move').length;
    const cancelled = decisions.filter(d => d.reason === 'cancelled').length;
    if (toSend.length === 0) {
      toast.info(`All ${decisions.length - cancelled} route stops are already on Shipday for ${routeDayLabel}${cancelled ? ` (${cancelled} cancelled left off)` : ''}`);
      return;
    }

    const doPush = async () => {
      setIsLoadingShipday(true);
      toast.info(`Sending ${toSend.length} route stops to Shipday for ${routeDayLabel}...`);
      let added = 0;
      let moved = 0;
      const blocked: string[] = [];
      const failed: string[] = [];
      const newIds = new Map<string, { shipday_pickup_id?: string | null; shipday_delivery_id?: string | null }>();

      for (const d of toSend) {
        const job = d.job;
        try {
          const ov = buildAddressOverrides([job])[0];
          const time = typeof job.estimatedTime === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(job.estimatedTime) ? job.estimatedTime : null;
          const res = await createShipdayOrder(
            job.orderId,
            job.type,
            undefined,
            d.action === 'move',
            ov ? { source: ov.source as any, address: ov.address, neighbourNumber: ov.neighbourNumber } : null,
            { date: routeDay, time },
          );
          const entry = newIds.get(job.orderId) || {};
          if (job.type === 'pickup' && res?.shipdayPickupId) entry.shipday_pickup_id = String(res.shipdayPickupId);
          if (job.type === 'delivery' && res?.shipdayDeliveryId) entry.shipday_delivery_id = String(res.shipdayDeliveryId);
          newIds.set(job.orderId, entry);
          if (d.action === 'move') moved++; else added++;
        } catch (err: any) {
          if (err?.blocked) { blocked.push(describeRouteStop(job)); continue; }
          console.error('Failed to add route job to Shipday', job, err);
          failed.push(`${describeRouteStop(job)}: ${err?.message || 'unknown error'}`);
        }
      }

      applyShipdayIdsToRoute(newIds);
      const ids = [...newIds.values()].flatMap(v => [v.shipday_pickup_id, v.shipday_delivery_id]).filter((x): x is string => !!x);
      if (ids.length > 0) onVerifyVisibleShipday?.(ids);

      const parts = [`${added} added`];
      if (moved > 0) parts.push(`${moved} moved to ${routeDayLabel}`);
      if (blocked.length > 0) parts.push(`${blocked.length} skipped (cancelled)`);
      if (failed.length > 0) {
        toast.error(`${parts.join(', ')}, ${failed.length} failed`, {
          description: failed.slice(0, 5).join(' · ') + (failed.length > 5 ? ` · and ${failed.length - 5} more` : ''),
          duration: 15000,
        });
      } else if (blocked.length > 0) {
        toast.warning(parts.join(', '), { description: blocked.slice(0, 5).join(' · ') });
      } else {
        toast.success(`${parts.join(', ')} on Shipday`);
      }
      setIsLoadingShipday(false);
    };

    if (moves > 0 || toSend.length > 20) {
      setPendingShipdayPush({ count: toSend.length, moves, dayLabel: routeDayLabel, run: doPush });
      return;
    }

    await doPush();
  };

  const handleLoadFilteredIntoShipday = async () => {
    const jobs = availableJobs.filter(j => j.type === 'pickup' || j.type === 'delivery') as Array<{ orderId: string; type: 'pickup' | 'delivery'; order: OrderData }>;
    if (jobs.length === 0) {
      toast.info('No filtered jobs to load');
      return;
    }
    const toSend = jobs.filter(j => getShipdayStatus(j.order, j.type) !== 'verified');
    const alreadyIn = jobs.length - toSend.length;
    if (toSend.length === 0) {
      toast.info('All filtered jobs are already in Shipday');
      return;
    }
    const doPush = async () => {
      setIsLoadingShipday(true);
      toast.info(`Loading ${toSend.length} jobs into Shipday...`);
      let success = 0;
      let failed = 0;
      let blocked = 0;
      for (const job of toSend) {
        try {
          await createShipdayOrder(job.orderId, job.type);
          success++;
        } catch (err) {
          if ((err as { blocked?: string })?.blocked) { blocked++; continue; }
          console.error('Failed to load job into Shipday', job, err);
          failed++;
        }
      }
      const parts = [`${success} loaded`];
      if (alreadyIn > 0) parts.push(`${alreadyIn} already in Shipday`);
      if (blocked > 0) parts.push(`${blocked} skipped (failed or cancelled — needs a new day first)`);
      if (failed > 0) parts.push(`${failed} failed`);
      const msg = parts.join(', ');
      if (failed === 0) toast.success(msg);
      else toast.warning(msg);
      onReVerifyShipday?.();
      setIsLoadingShipday(false);
    };
    if (toSend.length > 20) {
      notify.confirm({
        title: `Push ${toSend.length} jobs into Shipday?`,
        confirmLabel: "Push all",
        onConfirm: doPush,
      });
      return;
    }
    await doPush();
  };

  const handleReplaceShipdayJob = async (e: React.MouseEvent, orderId: string, jobType: 'pickup' | 'delivery') => {
    e.stopPropagation();
    const key = `${orderId}-${jobType}`;
    setSyncingShipdayIds(prev => new Set(prev).add(key));
    try {
      await createShipdayOrder(orderId, jobType, undefined, true);
      toast.success('Rebuilt for the ferry hand-off address');
      onReVerifyShipday?.();
    } catch (err: any) {
      toast.error(`Could not rebuild this job: ${err.message}`);
    } finally {
      setSyncingShipdayIds(prev => { const next = new Set(prev); next.delete(key); return next; });
    }
  };

  const renderShipdayIcon = (status: 'verified' | 'missing' | 'none' | 'pending' | 'stale' | 'other_day', orderId?: string, jobType?: 'pickup' | 'delivery') => {
    const syncKey = orderId && jobType ? `${orderId}-${jobType}` : '';
    if (syncKey && syncingShipdayIds.has(syncKey)) {
      return <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />;
    }
    if (status === 'verified') return <CheckCircle className="h-4 w-4 text-status-done" aria-label="On Shipday" />;
    if (status === 'pending') return <RefreshCw className={cn("h-4 w-4 text-muted-foreground", isVerifyingShipday && "animate-spin")} aria-label="Checking Shipday" />;
    if (status === 'stale') {
      return orderId && jobType ? (
        <button
          onClick={(e) => handleReplaceShipdayJob(e, orderId, jobType)}
          className="inline-flex h-6 w-6 items-center justify-center transition-transform hover:scale-110"
          title="This job is at the wrong address — click to rebuild it at the ferry hand-off point"
        >
          <AlertCircle className="h-4 w-4 text-status-waiting" />
        </button>
      ) : (
        <AlertCircle className="h-4 w-4 text-status-waiting" />
      );
    }
    if (status === 'missing' || status === 'none' || status === 'other_day') {
      return orderId && jobType ? (
        <button
          onClick={(e) => handleAddToShipday(e, orderId, jobType)}
          className="inline-flex h-6 w-6 items-center justify-center transition-transform hover:scale-110"
          title="Click to add to Shipday"
        >
          <XCircle className="h-4 w-4 text-status-failed" aria-label={status === 'missing' ? 'Missing from Shipday' : 'Not synced to Shipday'} />
        </button>
      ) : (
        <XCircle className="h-4 w-4 text-status-failed" aria-label={status === 'missing' ? 'Missing from Shipday' : 'Not synced to Shipday'} />
      );
    }
    return <RefreshCw className="h-4 w-4 text-muted-foreground" aria-label="Checking Shipday" />;
  };

  // Calculate Shipday counts for route jobs
  const shipdayOnCount = routeStops.length - routeJobsMissingShipday.length;
  const shipdayOffCount = routeJobsMissingShipday.length;

  return (
    <TooltipProvider>
      <div className="space-y-6">
      <AlertDialog open={!!pendingShipdayPush} onOpenChange={(o) => { if (!o) setPendingShipdayPush(null); }}>
        <AlertDialogContent className="z-[200]">
          <AlertDialogHeader>
            <AlertDialogTitle>Send {pendingShipdayPush?.count} route stops to Shipday?</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingShipdayPush?.moves
                ? `${pendingShipdayPush.moves} of these are on Shipday for a different day. Their old Shipday job will be removed and re-added for ${pendingShipdayPush.dayLabel}. The rest are added one by one.`
                : 'Each stop not already on Shipday for this day will be added one by one.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => { const p = pendingShipdayPush; setPendingShipdayPush(null); void p?.run(); }}>Add all</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <GuaranteedDatePanel
        orders={orderList}
        selectedKeys={new Set(selectedJobs.map(j => `${j.orderId}-${j.type}`))}
        onToggleJob={toggleGuaranteedJob}
      />
      <Card>
        <CardHeader>
          <CardTitle className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <span className="flex items-center gap-2">
              <Route className="h-5 w-5" />
              Route Builder
            </span>
            <div className="flex gap-2 flex-wrap">
              {(() => {
                const { total, collections, deliveries } = countJobsForOrders(orders);
                return (
                  <>
                    <Badge variant="outline">{collections} collections</Badge>
                    <Badge variant="outline">{deliveries} deliveries</Badge>
                    <Badge variant="secondary">{total} total jobs</Badge>
                    {selectedJobs.length > 0 && (
                      <>
                        <Badge className="bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-300">
                          <CheckCircle className="h-3 w-3 mr-1" />
                          {shipdayOnCount} on Shipday
                        </Badge>
                        <Badge className="bg-red-100 text-red-700 dark:bg-red-900 dark:text-red-300">
                          <XCircle className="h-3 w-3 mr-1" />
                          {shipdayOffCount} not on Shipday
                        </Badge>
                      </>
                    )}
                    {onReVerifyShipday && (
                      <Button variant="ghost" size="sm" onClick={onReVerifyShipday} disabled={isVerifyingShipday} className="h-6 px-2">
                        <RefreshCw className={`h-3 w-3 ${isVerifyingShipday ? 'animate-spin' : ''}`} />
                      </Button>
                    )}
                  </>
                );
              })()}
            </div>
          </CardTitle>
          <Button
            variant="default"
            onClick={handleAddAllMissingToShipday}
            disabled={isLoadingShipday || isVerifyingShipday || missingVisibleShipdayJobs.length === 0}
            className="mt-3 flex w-full items-center gap-2 sm:w-auto"
          >
            {isLoadingShipday ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            Add all missing ({missingVisibleShipdayJobs.length})
          </Button>
        </CardHeader>
        <CardContent>
          <div className="flex gap-4 mb-4">
            <Button
              onClick={() => calculateTimeslots()}
              disabled={selectedJobs.length === 0}
              className="flex items-center gap-2"
            >
              <Clock className="h-4 w-4" />
              Get Timeslots ({selectedJobs.length} jobs)
            </Button>
          </div>
          {/* Filter Section */}
          <div className="flex flex-wrap items-center gap-4 mb-4 p-3 bg-muted/50 rounded-lg border">
            <div className="flex items-center gap-2">
              <Filter className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm font-medium">Filters:</span>
            </div>
            
            {/* Date Filter */}
            <div className="flex items-center gap-2">
              <Label className="text-sm">Available on:</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    className={cn(
                      "w-40 justify-start text-left font-normal",
                      !filterDate && "text-muted-foreground"
                    )}
                  >
                    <Calendar className="mr-2 h-4 w-4" />
                    {filterDate ? format(filterDate, "dd MMM yyyy") : "Any date"}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <CalendarComponent
                    mode="single"
                    selected={filterDate}
                    onSelect={handleFilterDateChange}
                    initialFocus
                    className={cn("p-3 pointer-events-auto")}
                  />
                </PopoverContent>
              </Popover>
              {filterDate && (
                <Button 
                  variant="ghost" 
                  size="sm" 
                  onClick={() => handleFilterDateChange(undefined)}
                  className="h-8 w-8 p-0"
                >
                  <X className="h-4 w-4" />
                </Button>
              )}
            </div>
            
            {/* Collected Only Toggle */}
            <div className="flex items-center gap-2">
              <Switch 
                id="collected-filter"
                checked={showCollectedOnly} 
                onCheckedChange={handleShowCollectedOnlyChange}
              />
              <Label htmlFor="collected-filter" className="text-sm cursor-pointer">
                Collected (ready to deliver)
              </Label>
            </div>

            {/* Collection Today Toggle */}
            <div className="flex items-center gap-2">
              <Switch
                id="collection-today-filter"
                checked={showCollectionToday}
                onCheckedChange={handleShowCollectionTodayChange}
              />
              <Label htmlFor="collection-today-filter" className="text-sm cursor-pointer">
                Collecting before delivery date
              </Label>
            </div>

            {/* Expired Availability Dates Toggle */}
            <div className="flex items-center gap-2">
              <Switch
                id="expired-dates-filter"
                checked={showExpiredDatesOnly}
                onCheckedChange={handleShowExpiredDatesOnlyChange}
              />
              <Label htmlFor="expired-dates-filter" className="text-sm cursor-pointer">
                Expired availability dates
              </Label>
            </div>

            {/* Inspected Only Toggle */}
            <div className="flex items-center gap-2">
              <Switch
                id="inspected-filter"
                checked={showInspectedOnly}
                onCheckedChange={handleShowInspectedOnlyChange}
              />
              <Label htmlFor="inspected-filter" className="text-sm cursor-pointer">
                Inspected only
              </Label>
            </div>
            

            
            
            {/* Load filtered jobs into Shipday */}
            <Button
              variant="outline"
              onClick={handleLoadFilteredIntoShipday}
              disabled={isLoadingShipday || availableJobs.length === 0}
              className="flex items-center gap-2"
            >
              {isLoadingShipday ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              Load filtered into Shipday
            </Button>

            {/* CSV Upload Button */}
            <CSVUploadButton 
              onFileSelect={handleCsvFileSelect}
              isLoading={isProcessingCsv}
              disabled={isProcessingCsv}
            />
            
            {/* Multi-CSV Comparison Button */}
            <MultiCSVUploadButton
              onFilesSelect={handleMultiCsvUpload}
              isLoading={isAnalyzingRoutes}
              disabled={isAnalyzingRoutes}
            />
            
            {/* Load Saved Route Button */}
            <Button
              variant="outline"
              onClick={() => setShowLoadRouteDialog(true)}
              className="flex items-center gap-2"
            >
              <FolderOpen className="h-4 w-4" />
              Load Route
            </Button>

            {/* Push current route to the Live Map for the selected date */}
            <Button
              variant="outline"
              onClick={sendRouteToLiveMap}
              disabled={selectedJobs.length === 0}
              className="flex items-center gap-2"
            >
              <MapPin className="h-4 w-4" />
              Send to Live Map
            </Button>

            {/* Ready business jobs that sit close to this route */}
            <Button
              variant="outline"
              onClick={() => setShowBusinessOnRoute(true)}
              disabled={selectedJobs.length === 0}
              className="flex items-center gap-2"
            >
              <Briefcase className="h-4 w-4" />
              Business jobs on route
            </Button>

            
            {/* Results Count */}
            <div className="ml-auto">
              <Badge variant={hasActiveFilters ? "secondary" : "outline"}>
                {availableJobs.length} of {totalUnfilteredJobs} jobs
              </Badge>
            </div>
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
            {availableJobs.map((job, index) => {
              const isSelected = selectedJobs.some(j => j.orderId === job.orderId && j.type === job.type);
              const selectedOrder = selectedJobs.find(j => j.orderId === job.orderId && j.type === job.type)?.order;
              const hasCoordinates = job.lat && job.lon;
              const shipdayStatus = getShipdayStatus(job.order, job.type);
              
              return (
                <Card 
                  key={`${job.orderId}-${job.type}`}
                  className={`transition-all hover:shadow-md ${
                    isSelected ? 'ring-2 ring-primary bg-primary/5' : ''
                  } ${!hasCoordinates ? 'border-orange-500 bg-orange-50' : 'cursor-pointer hover:bg-accent/50'}`}
                  onClick={hasCoordinates ? () => toggleJobSelection(job) : undefined}
                >
                  <CardContent className="p-4">
                    <div className="flex justify-between items-start gap-2 flex-wrap mb-2">
                      <div className="flex items-center flex-wrap gap-2 min-w-0">

                        <Badge variant={job.type === 'pickup' ? 'default' : 'secondary'}>
                          {job.type === 'pickup' ? 'Collection' : 'Delivery'}
                        </Badge>
                        {/* Collection Status Badge - only for delivery jobs */}
                        {job.type === 'delivery' && (
                          job.order.order_collected ? (
                            <Badge className="text-xs bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-300">
                              Collected
                            </Badge>
                          ) : (
                            <Badge className="text-xs bg-status-waiting/10 text-status-waiting dark:bg-status-waiting/20 dark:text-status-waiting">
                              Awaiting Collection
                            </Badge>
                          )
                        )}
                        {/* Inspection Status Badge */}
                        {job.order.needs_inspection && (() => {
                          const inspectionState = inspectionRoutingState(job.order.inspection_status);
                          const isInspectionComplete = inspectionState === 'done';
                          return (
                            <Badge className={`text-xs flex items-center gap-1 ${
                              isInspectionComplete 
                                ? 'bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-300'
                                : 'bg-status-waiting/10 text-status-waiting dark:bg-status-waiting/20 dark:text-status-waiting'
                            }`}>
                              <Wrench className="h-3 w-3" />
                              {INSPECTION_ROUTING_LABELS[inspectionState]}
                            </Badge>
                          );
                        })()}
                        {/* Shipday Status */}
                        {isFerryLeg(job.order, job.type) && (
                          <Badge className="text-xs bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300">
                            Ferry hand-off
                          </Badge>
                        )}
                        <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center" title={shipdayStatus === 'verified' ? 'On Shipday' : shipdayStatus === 'pending' ? 'Checking Shipday' : shipdayStatus === 'stale' ? 'Wrong address on Shipday - click to rebuild' : shipdayStatus === 'missing' ? 'Missing from Shipday - click to add' : 'Not synced - click to add'}>
                          {renderShipdayIcon(shipdayStatus, job.orderId, job.type)}
                        </span>
                      </div>
                      {isSelected && (
                        <Badge variant="outline" className="bg-primary text-primary-foreground">
                          #{selectedOrder}
                        </Badge>
                      )}
                    </div>
                    
                    <div className="space-y-2">
                      {/* Tracking Number */}
                      <p className="font-medium text-sm flex flex-wrap items-center gap-1 min-w-0">
                        <Package className="h-3 w-3 text-muted-foreground shrink-0" />
                        <span className="break-all min-w-0">#{job.order.tracking_number}</span>
                        {(() => {
                          const days = differenceInCalendarDays(new Date(), new Date(job.order.created_at));
                          const label = days <= 0 ? 'Just added' : days === 1 ? '1 day waiting' : `${days} days waiting`;
                          const tone = days >= 7
                            ? 'bg-red-100 text-red-700 dark:bg-red-900 dark:text-red-300'
                            : days >= 3
                            ? 'bg-status-waiting/10 text-status-waiting dark:bg-status-waiting/20 dark:text-status-waiting'
                            : 'bg-muted text-muted-foreground';
                          return (
                            <Badge className={`text-xs ml-auto shrink-0 flex items-center gap-1 ${tone}`}>
                              <Clock className="h-3 w-3" />
                              {label}
                            </Badge>
                          );
                        })()}
                      </p>
                      <p className="text-sm break-words min-w-0">{job.contactName}</p>
                      <div className="flex items-start gap-1 min-w-0">
                        <MapPin className="h-3 w-3 mt-0.5 flex-shrink-0 text-muted-foreground" />
                        <p className="text-xs text-muted-foreground break-words min-w-0">{job.address}</p>
                      </div>

                      <IomBadges order={job.order} className="text-xs" />
                      {(() => {
                        const foamBadge = getFoamBadge(job.order, job.type);
                        if (!foamBadge) return null;
                        const r = job.order.receiver;
                        return (
                          <div className="space-y-1">
                            <Badge className={`text-xs ${foamBadge.color}`}>{foamBadge.text}</Badge>
                            {r?.address && (
                              <p className="text-[10px] text-muted-foreground break-words min-w-0">

                                Final destination: {r.name} — {[r.address.street, r.address.city, r.address.zipCode].filter(Boolean).join(', ')}
                              </p>
                            )}
                          </div>
                        );
                      })()}
                      <p className="text-xs text-muted-foreground">
                        {job.order.bike_brand} {job.order.bike_model}
                      </p>
                      {!hasCoordinates && (
                        <div className="space-y-2">
                          <Badge variant="outline" className="text-orange-600 border-orange-500">
                            Missing coordinates
                          </Badge>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={(e) => {
                              e.stopPropagation();
                              openCoordinateDialog(job.orderId, job.type, job.contactName, job.address);
                            }}
                            className="w-full flex items-center gap-1 text-orange-600 hover:text-orange-700"
                          >
                            <Edit3 className="h-3 w-3" />
                            Update Coordinates
                          </Button>
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          <div className="flex gap-4">
            <Button
              onClick={() => calculateTimeslots()}
              disabled={selectedJobs.length === 0}
              className="flex items-center gap-2"
            >
              <Clock className="h-4 w-4" />
              Get Timeslots ({selectedJobs.length} jobs)
            </Button>
          </div>
        </CardContent>
      </Card>

      {isMobile === undefined ? null : isMobile ? (
        <Drawer open={showTimeslotDialog} onOpenChange={setShowTimeslotDialog}>
          <DrawerContent className="max-h-[90vh] overflow-hidden">
            <DrawerHeader className="text-left pb-2">
              <DrawerTitle className="text-base">Route Timeslots</DrawerTitle>
            </DrawerHeader>
            
            <div className="overflow-y-auto overflow-x-hidden px-4 pb-4">
              <div className="space-y-3">
                {/* Controls */}
                <div className="space-y-3 p-2 bg-muted/50 rounded-lg">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium">Start Time:</label>
                    <Input
                      type="time"
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                      className="w-full h-9 text-sm"
                    />
                  </div>
                  
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium">Date:</label>
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button
                          variant="outline"
                          className={cn(
                            "w-full justify-start text-left font-normal h-9 text-sm",
                            !selectedDate && "text-muted-foreground"
                          )}
                        >
                          <Calendar className="mr-2 h-4 w-4 flex-shrink-0" />
                          <span className="truncate">{selectedDate ? format(selectedDate, "PPP") : "Pick a date"}</span>
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0" align="start">
                        <CalendarComponent
                          mode="single"
                          selected={selectedDate}
                          onSelect={(date) => date && setSelectedDate(date)}
                          initialFocus
                          className={cn("p-3 pointer-events-auto")}
                        />
                      </PopoverContent>
                    </Popover>
                  </div>
                  
                  <div className="flex gap-2">
                    <Button onClick={refreshAndCalculateTimeslots} size="sm" className="flex-1 h-8 text-xs">
                      Recalculate
                    </Button>
                    <Button
                      onClick={handleReoptimise}
                      size="sm"
                      variant="outline"
                      disabled={isReoptimising || selectedJobs.filter(j => j.type !== 'break').length < 3}
                      className="flex-1 h-8 text-xs"
                    >
                      {isReoptimising ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <Zap className="h-3 w-3 mr-1" />}
                      {isReoptimising ? 'Optimising...' : 'Re-optimise'}
                    </Button>
                    <Button
                      onClick={handleFlipRoute}
                      size="sm"
                      variant="outline"
                      disabled={selectedJobs.length < 2}
                      className="flex-1 h-8 text-xs"
                    >
                      <ArrowUpDown className="h-3 w-3 mr-1" />
                      Flip Route
                    </Button>
                    <Button
                      onClick={() => setBulkMessageOpen(true)}
                      size="sm"
                      variant="outline"
                      disabled={selectedJobs.filter(j => j.type !== 'break').length === 0}
                      className="flex-1 h-8 text-xs"
                    >
                      <MessageSquare className="h-3 w-3 mr-1" />
                      Bulk Message
                    </Button>
                  </div>
                  <Button
                    onClick={handleAddRouteJobsToShipday}
                    size="sm"
                    variant="outline"
                    disabled={isLoadingShipday || routeStops.length === 0}
                    className="w-full h-8 text-xs"
                  >
                    {isLoadingShipday ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <Plus className="h-3 w-3 mr-1" />}
                    Add all to Shipday ({routeJobsMissingShipday.length})
                  </Button>
                  {renderCleanBar(true)}
                  {isCalculating && (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>{calcProgress.total > 0 ? `Working out drive times… ${calcProgress.done} of ${calcProgress.total}` : 'Updating times…'}</span>
                    {calcProgress.total > 0 && (
                      <div className="h-1.5 w-32 rounded-full bg-muted overflow-hidden">
                        <div className="h-full bg-primary transition-all" style={{ width: `${Math.round((calcProgress.done / calcProgress.total) * 100)}%` }} />
                      </div>
                    )}
                  </div>
                )}
                </div>

                <TimeslotRouteMap
                  mobile
                  stops={timeslotMapStops}
                  orders={orderList}
                  routeDate={selectedDate}
                  onAddCandidate={toggleGuaranteedJob}
                />

                {/* Route */}
                <div className="space-y-2">
                  {capacityWarning}
                  <div className="flex items-center gap-2 p-2 bg-muted rounded-lg">
                    <MapPin className="h-3 w-3 flex-shrink-0" />
                    <span className="text-xs font-medium truncate flex-1">Start: Lawden Rd, B10 0AD</span>
                    <Badge variant="outline" className="text-xs px-1.5 py-0">{startTime}</Badge>
                    <Badge variant="outline" className="bg-green-100 text-green-800 text-xs px-1.5 py-0 whitespace-nowrap">
                      🚲 {formatSpaces(startingBikes)}/{formatSpaces(vanCapacity)}
                    </Badge>
                  </div>

                  {selectedJobs.map((job, index) => (
                    <JobItem 
                      key={`${job.orderId}-${job.type}-${job.order}`}
                      job={job}
                      index={index}
                      onReorder={reorderJobs}
                      onMove={moveStop}
                      onMoveTo={moveStopToPosition}
                      onUpdateTime={updateStopTime}
                      isFirstStop={index === 0}
                      isLastStop={index === selectedJobs.length - 1}
                      isRetiming={isRetiming}
                      onAddBreak={addBreak}
                      onRemove={removeJob}
                      onSendGroupedTimeslotsWhatsApp={sendGroupedTimeslotsWhatsApp}

                      onUpdateCoordinates={updateCoordinates}
                      onToggleAddress={toggleStopAddress}
                      isSendingTimeslots={isSendingTimeslots}
                      allJobs={selectedJobs}
                      bikeCount={calculateBikeCountAtJob(index)}
                      startingBikes={startingBikes}
                      spaceMap={spaceMap}
                      vanCapacity={vanCapacity}
                      selectedDate={selectedDate}
                      adminComments={Object.values(adminComments).flat()}
                      openingHoursMap={profileOpeningHours}
                    />
                  ))}

                  <div className="flex items-center gap-2 p-2 bg-muted rounded-lg">
                    <MapPin className="h-3 w-3 flex-shrink-0" />
                    <span className="text-xs font-medium truncate flex-1">End: Lawden Rd, B10 0AD</span>
                    {routeStats && (
                      <Badge variant="outline" className="text-xs px-1.5 py-0 whitespace-nowrap">
                        ETA {routeStats.endTime}
                      </Badge>
                    )}
                    <Badge variant="outline" className="bg-green-100 text-green-800 text-xs px-1.5 py-0 whitespace-nowrap">
                      🚲 {calculateFinalBikeCount()}
                    </Badge>
                  </div>

                  {routeStats && (
                    <div className="p-2 border rounded-lg bg-muted/40">
                      <p className="text-xs font-semibold mb-1">Route Summary</p>
                      <div className="grid grid-cols-2 gap-1 text-xs">
                        <div><span className="text-muted-foreground">Stops:</span> <span className="font-medium">{selectedJobs.filter(j => j.type !== 'break').length}</span></div>
                        <div><span className="text-muted-foreground">Orders:</span> <span className="font-medium">{new Set(selectedJobs.filter(j => j.type !== 'break').map((j: any) => j.orderId)).size}</span></div>
                        <div><span className="text-muted-foreground">Distance:</span> <span className="font-medium">{routeStats.distanceMiles.toFixed(1)} mi</span></div>
                        <div><span className="text-muted-foreground">Length:</span> <span className="font-medium">{Math.floor(routeStats.durationMinutes / 60)}h {routeStats.durationMinutes % 60}m</span></div>
                      </div>
                    </div>
                  )}

                  {isAdmin && profitability && (
                    <div className="p-2 border rounded-lg bg-muted/40">
                      <div className="flex items-center justify-between mb-1">
                        <p className="text-xs font-semibold">Route Profitability</p>
                        <Badge variant="outline" className="text-[10px] px-1 py-0">Admin</Badge>
                      </div>
                      <div className="grid grid-cols-2 gap-1 text-xs">
                        <div><span className="text-muted-foreground">Revenue:</span> <span className="font-medium">{formatGBP(profitability.revenue)}</span></div>
                        <div><span className="text-muted-foreground">Mileage:</span> <span className="font-medium">{formatGBP(profitability.mileageCost)}</span></div>
                        <div><span className="text-muted-foreground">Driver pay:</span> <span className="font-medium">{formatGBP(profitability.driverPay)}</span></div>
                        <div><span className="text-muted-foreground">Total cost:</span> <span className="font-medium">{formatGBP(profitability.totalCost)}</span></div>
                        <div className="col-span-2 pt-1 border-t mt-1">
                          <span className="text-muted-foreground">Profit:</span>{' '}
                          <span className={cn("font-semibold", profitability.profit >= 0 ? "text-green-600" : "text-red-600")}>
                            {formatGBP(profitability.profit)}
                          </span>
                          {profitability.revenue > 0 && (
                            <span className="text-muted-foreground ml-1">
                              ({((profitability.profit / profitability.revenue) * 100).toFixed(0)}%)
                            </span>
                          )}
                        </div>
                        <div><span className="text-muted-foreground">£/stop:</span> <span className="font-medium">{formatGBP(profitability.stopCount ? profitability.revenue / profitability.stopCount : 0)}</span></div>
                        <div><span className="text-muted-foreground">Profit/stop:</span> <span className="font-medium">{formatGBP(profitability.stopCount ? profitability.profit / profitability.stopCount : 0)}</span></div>
                      </div>
                    </div>
                  )}

                  
                  
                  <div className="flex gap-2 mb-2">
                    <Button
                      onClick={() => setShowSaveRouteDialog(true)}
                      variant="outline"
                      size="sm"
                      className="flex-1 flex items-center justify-center gap-1 h-9 text-sm"
                      disabled={selectedJobs.length === 0}
                    >
                      <Save className="h-3 w-3" />
                      Save
                    </Button>
                  </div>
                  
                  <Button
                    onClick={requestSendAllTimeslots}
                    disabled={isSendingTimeslots || selectedJobs.filter(job => job.type !== 'break' && job.estimatedTime && job.lat && job.lon).length === 0}
                    variant="outline"
                    size="sm"
                    className="w-full flex items-center justify-center gap-1 h-9 text-sm"
                  >
                    <MessageSquare className="h-3 w-3" />
                    {isSendingTimeslots ? 'Sending...' : 'Send All Timeslots'}
                  </Button>

                </div>
              </div>
            </div>
          </DrawerContent>
        </Drawer>
      ) : (
        <Dialog open={showTimeslotDialog} onOpenChange={setShowTimeslotDialog}>
          <DialogContent className="w-[95vw] sm:max-w-7xl max-h-[92vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Route Timeslots</DialogTitle>
            </DialogHeader>
            
            <div className="space-y-4">
              <div className="flex items-center gap-4 flex-wrap">
                <div className="flex items-center gap-2">
                  <label className="text-sm font-medium">Start Time:</label>
                  <Input
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-32"
                  />
                </div>
                
                <div className="flex items-center gap-2">
                  <label className="text-sm font-medium">Date:</label>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        variant="outline"
                        className={cn(
                          "w-48 justify-start text-left font-normal",
                          !selectedDate && "text-muted-foreground"
                        )}
                      >
                        <Calendar className="mr-2 h-4 w-4" />
                        {selectedDate ? format(selectedDate, "PPP") : <span>Pick a date</span>}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <CalendarComponent
                        mode="single"
                        selected={selectedDate}
                        onSelect={(date) => date && setSelectedDate(date)}
                        initialFocus
                        className={cn("p-3 pointer-events-auto")}
                      />
                    </PopoverContent>
                  </Popover>
                </div>
                
                <div className="flex gap-2">
                  <Button onClick={refreshAndCalculateTimeslots} size="sm">
                    Recalculate
                  </Button>
                  <Button
                    onClick={handleReoptimise}
                    size="sm"
                    variant="outline"
                    disabled={isReoptimising || selectedJobs.filter(j => j.type !== 'break').length < 3}
                  >
                    {isReoptimising ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Zap className="h-4 w-4 mr-2" />}
                    {isReoptimising ? 'Optimising...' : 'Re-optimise'}
                  </Button>
                  <Button
                    onClick={handleFlipRoute}
                    size="sm"
                    variant="outline"
                    disabled={selectedJobs.length < 2}
                  >
                    <ArrowUpDown className="h-4 w-4 mr-2" />
                    Flip Route
                  </Button>
                  <Button
                    onClick={() => setBulkMessageOpen(true)}
                    size="sm"
                    variant="outline"
                    disabled={selectedJobs.filter(j => j.type !== 'break').length === 0}
                  >
                    <MessageSquare className="h-4 w-4 mr-2" />
                    Bulk Message
                  </Button>
                  <Button
                    onClick={handleAddRouteJobsToShipday}
                    size="sm"
                    variant="outline"
                    disabled={isLoadingShipday || routeStops.length === 0}
                  >
                    {isLoadingShipday ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Plus className="h-4 w-4 mr-2" />}
                    Add all to Shipday ({routeJobsMissingShipday.length})
                  </Button>
                </div>
                {renderCleanBar(false)}
                {isCalculating && (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>{calcProgress.total > 0 ? `Working out drive times… ${calcProgress.done} of ${calcProgress.total}` : 'Updating times…'}</span>
                    {calcProgress.total > 0 && (
                      <div className="h-1.5 w-32 rounded-full bg-muted overflow-hidden">
                        <div className="h-full bg-primary transition-all" style={{ width: `${Math.round((calcProgress.done / calcProgress.total) * 100)}%` }} />
                      </div>
                    )}
                  </div>
                )}
              </div>

              <TimeslotRouteMap
                stops={timeslotMapStops}
                orders={orderList}
                routeDate={selectedDate}
                onAddCandidate={toggleGuaranteedJob}
              />

              <div className="space-y-3">
                {capacityWarning}
                <div className="flex items-center gap-2 p-3 bg-muted rounded-lg">
                  <MapPin className="h-4 w-4" />
                  <span className="text-sm font-medium">Start: Lawden Road, Birmingham, B10 0AD</span>
                  <Badge variant="outline">{startTime}</Badge>
                  <Badge variant="outline" className="bg-green-100 text-green-800">
                    🚲 {formatSpaces(startingBikes)}/{formatSpaces(vanCapacity)} spaces
                  </Badge>
                </div>

                <div className="grid gap-3">
                {selectedJobs.map((job, index) => (
                  <JobItem 
                    key={`${job.orderId}-${job.type}-${job.order}`}
                    job={job}
                    index={index}
                    onReorder={reorderJobs}
                    onMove={moveStop}
                    onMoveTo={moveStopToPosition}
                    onUpdateTime={updateStopTime}
                    isFirstStop={index === 0}
                    isLastStop={index === selectedJobs.length - 1}
                    isRetiming={isRetiming}
                    onAddBreak={addBreak}
                    onRemove={removeJob}
                    onSendGroupedTimeslotsWhatsApp={sendGroupedTimeslotsWhatsApp}

                    onUpdateCoordinates={updateCoordinates}
                    onToggleAddress={toggleStopAddress}

                    isSendingTimeslots={isSendingTimeslots}
                    allJobs={selectedJobs}
                    bikeCount={calculateBikeCountAtJob(index)}
                    startingBikes={startingBikes}
                    spaceMap={spaceMap}
                    vanCapacity={vanCapacity}
                    selectedDate={selectedDate}
                    adminComments={Object.values(adminComments).flat()}
                    openingHoursMap={profileOpeningHours}
                  />
                ))}
                </div>

                <div className="flex items-center gap-2 p-3 bg-muted rounded-lg">
                  <MapPin className="h-4 w-4" />
                  <span className="text-sm font-medium flex-1">End: Lawden Road, Birmingham, B10 0AD</span>
                  {routeStats && (
                    <Badge variant="outline">ETA {routeStats.endTime}</Badge>
                  )}
                  <Badge variant="outline" className="bg-green-100 text-green-800">
                    🚲 {calculateFinalBikeCount()} bikes
                  </Badge>
                </div>

                {routeStats && (
                  <div className="p-3 border rounded-lg bg-muted/40">
                    <p className="text-sm font-semibold mb-2">Route Summary</p>
                    <div className="grid grid-cols-4 gap-3 text-sm">
                      <div><p className="text-muted-foreground text-xs">Stops</p><p className="font-medium">{selectedJobs.filter(j => j.type !== 'break').length}</p></div>
                      <div><p className="text-muted-foreground text-xs">Orders</p><p className="font-medium">{new Set(selectedJobs.filter(j => j.type !== 'break').map((j: any) => j.orderId)).size}</p></div>
                      <div><p className="text-muted-foreground text-xs">Total Distance</p><p className="font-medium">{routeStats.distanceMiles.toFixed(1)} mi</p></div>
                      <div><p className="text-muted-foreground text-xs">Route Length</p><p className="font-medium">{Math.floor(routeStats.durationMinutes / 60)}h {routeStats.durationMinutes % 60}m</p></div>
                    </div>
                  </div>
                )}

                {isAdmin && profitability && (
                  <div className="p-3 border rounded-lg bg-muted/40">
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-sm font-semibold">Route Profitability</p>
                      <Badge variant="outline" className="text-xs">Admin</Badge>
                    </div>
                    <div className="grid grid-cols-4 gap-3 text-sm">
                      <div><p className="text-muted-foreground text-xs">Revenue</p><p className="font-medium">{formatGBP(profitability.revenue)}</p></div>
                      <div><p className="text-muted-foreground text-xs">Mileage Cost</p><p className="font-medium">{formatGBP(profitability.mileageCost)}</p></div>
                      <div><p className="text-muted-foreground text-xs">Driver Pay</p><p className="font-medium">{formatGBP(profitability.driverPay)}</p></div>
                      <div><p className="text-muted-foreground text-xs">Total Cost</p><p className="font-medium">{formatGBP(profitability.totalCost)}</p></div>
                      <div>
                        <p className="text-muted-foreground text-xs">Profit</p>
                        <p className={cn("font-semibold", profitability.profit >= 0 ? "text-green-600" : "text-red-600")}>
                          {formatGBP(profitability.profit)}
                        </p>
                      </div>
                      <div>
                        <p className="text-muted-foreground text-xs">Margin</p>
                        <p className="font-medium">
                          {profitability.revenue > 0 ? `${((profitability.profit / profitability.revenue) * 100).toFixed(1)}%` : '—'}
                        </p>
                      </div>
                      <div>
                        <p className="text-muted-foreground text-xs">Revenue / Stop</p>
                        <p className="font-medium">{formatGBP(profitability.stopCount ? profitability.revenue / profitability.stopCount : 0)}</p>
                      </div>
                      <div>
                        <p className="text-muted-foreground text-xs">Profit / Stop</p>
                        <p className="font-medium">{formatGBP(profitability.stopCount ? profitability.profit / profitability.stopCount : 0)}</p>
                      </div>
                      <div>
                        <p className="text-muted-foreground text-xs">Cost / Stop</p>
                        <p className="font-medium">{formatGBP(profitability.stopCount ? profitability.totalCost / profitability.stopCount : 0)}</p>
                      </div>
                      <div>
                        <p className="text-muted-foreground text-xs">Profit / Order</p>
                        <p className="font-medium">{formatGBP(profitability.orderCount ? profitability.profit / profitability.orderCount : 0)}</p>
                      </div>
                    </div>
                  </div>
                )}
                
                <div className="flex gap-2 mt-4">
                  <Button
                    onClick={() => setShowSaveRouteDialog(true)}
                    variant="outline"
                    size="sm"
                    className="flex items-center gap-1"
                    disabled={selectedJobs.length === 0}
                  >
                    <Save className="h-3 w-3" />
                    Save Route
                  </Button>
                  <Button
                    onClick={requestSendAllTimeslots}
                    disabled={isSendingTimeslots || selectedJobs.filter(job => job.type !== 'break' && job.estimatedTime && job.lat && job.lon).length === 0}
                    variant="outline"
                    size="sm"
                    className="flex items-center gap-1"
                  >
                    <MessageSquare className="h-3 w-3" />
                    {isSendingTimeslots ? 'Sending...' : 'Send All Timeslots'}
                  </Button>

                </div>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* Coordinate Update Dialog */}
      <Dialog open={showCoordinateDialog} onOpenChange={setShowCoordinateDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Update Coordinates</DialogTitle>
          </DialogHeader>
          {coordinateJobToUpdate && (
            <div className="space-y-4">
              <div className="space-y-2">
                <p className="text-sm font-medium">{coordinateJobToUpdate.contactName}</p>
                <p className="text-xs text-muted-foreground">{coordinateJobToUpdate.address}</p>
                <Badge variant={coordinateJobToUpdate.type === 'pickup' ? 'default' : 'secondary'}>
                  {coordinateJobToUpdate.type === 'pickup' ? 'Collection' : 'Delivery'}
                </Badge>
              </div>
              
              <div className="space-y-3">
                <div>
                  <label className="text-sm font-medium">Latitude</label>
                  <Input
                    type="number"
                    step="any"
                    placeholder="e.g., 53.123456"
                    value={coordinateInputs.lat}
                    onChange={(e) => setCoordinateInputs(prev => ({ ...prev, lat: e.target.value }))}
                    className="mt-1"
                  />
                  <p className="text-xs text-muted-foreground mt-1">Range: -90 to 90</p>
                </div>
                
                <div>
                  <label className="text-sm font-medium">Longitude</label>
                  <Input
                    type="number"
                    step="any"
                    placeholder="e.g., -2.123456"
                    value={coordinateInputs.lon}
                    onChange={(e) => setCoordinateInputs(prev => ({ ...prev, lon: e.target.value }))}
                    className="mt-1"
                  />
                  <p className="text-xs text-muted-foreground mt-1">Range: -180 to 180</p>
                </div>
              </div>
              
              <div className="flex gap-2 pt-4">
                <Button 
                  variant="outline" 
                  onClick={() => setShowCoordinateDialog(false)}
                  className="flex-1"
                >
                  Cancel
                </Button>
                <Button 
                  onClick={handleCoordinateUpdate}
                  disabled={!coordinateInputs.lat || !coordinateInputs.lon}
                  className="flex-1"
                >
                  Update
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <CSVMatchReviewDialog

        open={showCsvReviewDialog}
        onOpenChange={setShowCsvReviewDialog}
        matchResults={csvMatchResults}
        onConfirm={handleCsvConfirm}
        onCancel={handleCsvCancel}
      />

      <RouteComparisonDialog
        open={showRouteComparisonDialog}
        onOpenChange={setShowRouteComparisonDialog}
        routeAnalyses={routeAnalyses}
        filterDate={filterDate}
        onLoadRoute={handleLoadViableRoute}
      />

      <SaveRouteDialog
        open={showSaveRouteDialog}
        onOpenChange={(open) => {
          setShowSaveRouteDialog(open);
          if (!open) setSaveBeforeSend(false);
        }}
        jobs={selectedJobs}
        jobData={buildSavedJobData}
        startTime={startTime}
        startingBikes={startingBikes}
        existingRouteId={currentRouteId}
        existingRouteName={currentRouteName}
        beforeSend={saveBeforeSend}
        routeDateLabel={format(selectedDate, 'EEE d MMM')}
        routeDate={format(selectedDate, 'yyyy-MM-dd')}
        onSaved={async (routeId, routeName) => {
          setCurrentRouteId(routeId);
          setCurrentRouteName(routeName);
          if (saveBeforeSend) {
            const onMap = await registerRouteForDate(routeId);
            toast.success(onMap
              ? `Route "${routeName}" saved and added to the Live Map for ${format(selectedDate, 'd MMM')} — sending timeslots...`
              : `Route "${routeName}" saved — sending timeslots...`);
            // Send after the popup closes; progress shows on the Send button
            setTimeout(() => { void sendAllTimeslotsWhatsApp(); }, 0);
          } else {
            toast.success(`Route "${routeName}" saved (ID: ${routeId.substring(0, 8)}...)`);
          }
        }}
      />

      {showBusinessOnRoute && (
        <BusinessJobsOnRouteDialog
          open={showBusinessOnRoute}
          onOpenChange={setShowBusinessOnRoute}
          orders={orderList}
          routeStops={selectedJobs
            .filter(j => j.type !== 'break' && typeof j.lat === 'number' && typeof j.lon === 'number')
            .map(j => ({ lat: j.lat as number, lon: j.lon as number }))}
          routeJobKeys={new Set(selectedJobs.map(j => `${j.orderId}-${j.type}`))}
          onAdd={(jobs) => applyJobCommand({ id: Date.now(), action: 'add', jobs })}
        />
      )}
      <LoadRouteDialog
        open={showLoadRouteDialog}
        onOpenChange={setShowLoadRouteDialog}
        orders={orderList}
        onLoadRoute={handleLoadSavedRoute}
      />

      <SplitRouteDialog
        open={splitOpen}
        onOpenChange={setSplitOpen}
        stops={selectedJobs.filter((j) => j.type !== 'break') as any}
        shiftStart={startTime || '09:00'}
        onLoad={(jobs) => { setSelectedJobs(jobs as any); calculateTimeslots(jobs as any); }}
        onSave={saveSplitRoute}
        onOpenInTabs={openSplitRoutesInTabs}
      />
      <BulkRouteMessageDialog
        open={bulkMessageOpen}
        onOpenChange={setBulkMessageOpen}
        jobs={selectedJobs
          .filter(j => j.type !== 'break')
          .map(j => {
            const order = orderList.find(o => o.id === j.orderId);
            return {
              orderId: j.orderId,
              type: (j.type === 'pickup' ? 'collection' : 'delivery') as 'collection' | 'delivery',
              contactName: j.contactName,
              phoneNumber: j.phoneNumber,
              address: j.address,
              order,
            };
          })}
      />
    </div>
    </TooltipProvider>
  );
};

export default RouteBuilder;