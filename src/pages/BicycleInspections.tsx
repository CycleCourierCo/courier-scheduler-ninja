import React, { useState, useMemo, useEffect } from "react";
import { isInspectionOrderCollected, getInspectionCollectedAt } from "@/lib/inspectionCollection";
import { getPublicAppUrl } from "@/lib/publicAppUrl";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router-dom";

import { toast } from "sonner";
import { notify } from "@/lib/notify";
import { formatDistanceToNowStrict } from "date-fns";
import { Wrench, CheckCircle, XCircle, AlertTriangle, Loader2, RotateCcw, X, MapPin, FileText, ExternalLink, Clock, ArrowUpDown, PoundSterling, PackageCheck, Send, Search, MessageCircle, Pencil, Trash2, Plus, Save, Truck, Copy } from "lucide-react";
import { getDriverAssignment } from "@/utils/driverAssignmentUtils";
import { getCollectionPhotos } from "@/utils/collectionPhotos";
import { ChangeStorageLocationDialog } from "@/components/loading/ChangeStorageLocationDialog";
import InspectionComments from "@/components/inspections/InspectionComments";
import StageHistory from "@/components/inspections/StageHistory";
import IssuePhotos from "@/components/inspections/IssuePhotos";
import MessageCustomerDialog, { UNREAD_WORKSHOP_REPLIES_KEY, type MessageRecipientOption } from "@/components/inspections/MessageCustomerDialog";
import { canSendWorkshopMessage } from "@/lib/workshopMessage";
import { actionStamp, bikeWorkshopTime, formatWorkshopDateTime, repairWorkshopTime } from "@/lib/workshopDates";
import NewWorkshopInspectionDialog from "@/components/inspections/NewWorkshopInspectionDialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";

import StatusBadge from "@/components/StatusBadge";
import { supabase } from "@/integrations/supabase/client";
import Layout from "@/components/Layout";
import DashboardHeader from "@/components/DashboardHeader";

import { useTasks } from "@/hooks/useTasks";

import { useAuth } from "@/contexts/AuthContext";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  getPendingInspections,
  getMyInspections,
  markAsInspected,
  addInspectionIssue,
  submitCustomerResponse,
  resolveIssue,
  resetToPending,
  acceptIssue,
  declineIssue,
  rejectRepairsAndReturnToSeller,
  markIssueRepaired,
  moveToRepaired,
  checkAllApprovedRepaired,
  setIssuePrice,
  releaseInspectionToCustomer,
  markPartsArrived,
  unmarkPartsArrived,
  markPartsOrdered,
  unmarkPartsOrdered,
  setIssuePartsInStock,
  updateInspectionIssue,
  deleteInspectionIssue,
  setIssueStatusAsAdmin,
  addIssueToExistingInspection,
  adminSetInspectionStatus,
  updateInspectionBikeType,
  updateInspectionFrameSize,
  saveInspectionIdentity,
  reviewInspectionIdentity,

  setInspectionCleaningTask,
  markInvoiceNotNeeded,
  clearInvoiceSkip,
  offerDeclinedRepairsToReceiver,
  markIssueReceiverApproved,
  undoIssueReceiverApproval,
  reinstateDeclinedIssue,
  createReceiverInspectionInvoice,
  regenerateInspectionReport,
  sendInspectionApprovalEmail,


} from "@/services/inspectionService";
import { InspectionIssue, InspectionStatus } from "@/types/inspection";
import { hasRole, getRoles } from "@/lib/roles";
import { StockPartPicker } from "@/components/parts/StockPartPicker";
import { SupplierPartSearch, IssueSupplierNote, type SupplierChoice } from "@/components/parts/SupplierPartSearch";
import { setIssueSupplierPart } from "@/services/supplierPriceService";
import { supplierPricePatch } from "@/lib/supplierPricing";
import { stockPartPrice, type PartItem } from "@/lib/partsInventory";
import { toPublicFileUrl } from "@/lib/publicFileUrl";
import { RepairPicker, type RepairPickerSelection } from "@/components/inspections/RepairPicker";
import { BikeCategoryPicker } from "@/components/inspections/BikeCategoryPicker";
import WorkshopScheduleTab from "@/components/inspections/WorkshopScheduleTab";
import { sendOrderToInspectaBike } from "@/services/inspectabikeService";
import BillingCustomerDialog, { type QuickBooksCustomerOption, type BillingParties } from "@/components/inspections/BillingCustomerDialog";
import InspectionFilters, {
  EMPTY_INSPECTION_FILTERS,
  type InspectionFilterState,
} from "@/components/inspections/InspectionFilters";
import InspectionWorkspace, { type InspectionSort } from "@/components/inspections/InspectionWorkspace";
import { filtersFromParams, filtersToParams, isQuickView, matchesQuickView, type QuickView } from "@/lib/inspectionStages";
import { uuid } from "@/lib/uuid";
import { useWorkshopSettings } from "@/lib/labourPricing";
import { customerApproval, canUndoCustomerApproval } from "@/lib/repairApproval";
import { bikeRepairTime, standardJobs, repairMinutes, stageRepairTimeBreakdown, formatRepairMinutes } from "@/lib/repairTime";
import { getWorkshopOverdue, DEFAULT_OVERDUE_LIMITS, STAGE_LABELS, type OverdueLimits } from "@/utils/workshopOverdue";

// (workshop settings/labour pricing consumed inside RepairPicker)


interface IssueEntry {
  description: string;
  estimatedCost: string;
  partsCost: string;
  labourCost: string;
  partName: string;
  partSpec: string;
  partNumber: string;
  partsInStock: boolean;
  repairId: string | null;
  inventoryItemId?: string | null;
  inventoryQty?: number;
  /** Supplier part (not stocked): undefined = untouched on this form, null = cleared. */
  supplierPart?: SupplierChoice | null;
}

interface ChecklistIssue extends IssueEntry {}

/** Fields a stock part fills in on an issue form: name, part number, parts price and "in stock". */
const stockPartPatch = (item: PartItem | null, qty: number) => item
  ? { supplierPart: null, inventoryItemId: item.id, inventoryQty: qty, partName: item.name, partNumber: item.part_number ?? "", partsInStock: true,
      ...(item.sell_price != null ? { partsCost: String(stockPartPrice(item, qty)) } : {}) }
  : { inventoryItemId: null, inventoryQty: 1 };

/** Fields a supplier part (not stocked) fills in: name, code and the halfway customer price. It replaces any stock part. */
const supplierPartPatch = (c: SupplierChoice | null) => c
  ? { supplierPart: c, inventoryItemId: null, inventoryQty: 1, partName: c.name.slice(0, 200), partNumber: c.code, partsInStock: false,
      ...supplierPricePatch(c) }
  : { supplierPart: null };

/** Record the supplier part against a saved issue. The issue is already saved, so a failure here only warns. */
const linkSupplierPart = async (issueId: string | undefined, choice: SupplierChoice | null | undefined, isNew = false) => {
  if (!issueId || choice === undefined || (isNew && !choice)) return;
  try { await setIssueSupplierPart(issueId, choice?.priceId ?? null, choice?.qty ?? 1); }
  catch (e) { toast.warning(`Issue saved, but the supplier part wasn't recorded: ${(e as Error).message}`); }
};

// PDI-style inspection sheet — grouped sections, each item rated pass/advisory/fail
type ItemResult = 'pass' | 'advisory' | 'fail';

interface InspectionSection {
  id: string;
  title: string;
  electricOnly?: boolean;
  items: { id: string; label: string }[];
}

const INSPECTION_SECTIONS: InspectionSection[] = [
  {
    id: 'frame',
    title: 'Frame & forks',
    items: [
      { id: 'frame_condition', label: 'Frame condition (cracks, dents, alignment)' },
      { id: 'forks_headset', label: 'Forks & headset (play, movement, seals)' },
      { id: 'paint_damage', label: 'Paint / crash damage' },
    ],
  },
  {
    id: 'wheels',
    title: 'Wheels & tyres',
    items: [
      { id: 'wheel_true', label: 'Wheels true, spokes tensioned' },
      { id: 'hubs_bearings', label: 'Hubs & bearings (play, roughness)' },
      { id: 'tyre_tread', label: 'Tyre tread & sidewalls' },
      { id: 'tyre_pressure', label: 'Tyre pressure set' },
    ],
  },
  {
    id: 'brakes',
    title: 'Brakes',
    items: [
      { id: 'brake_pads', label: 'Pads & rotors (or blocks & rims)' },
      { id: 'brake_lever', label: 'Lever feel & bite point' },
      { id: 'brake_cables', label: 'Cables / hoses condition' },
    ],
  },
  {
    id: 'drivetrain',
    title: 'Drivetrain',
    items: [
      { id: 'chain_wear', label: 'Chain wear' },
      { id: 'cassette_chainrings', label: 'Cassette & chainrings' },
      { id: 'gear_shifting', label: 'Gear shifting & indexing' },
      { id: 'cranks_bb', label: 'Cranks & bottom bracket' },
    ],
  },
  {
    id: 'contact',
    title: 'Contact points',
    items: [
      { id: 'bars_stem', label: 'Bars & stem secure' },
      { id: 'seatpost_saddle', label: 'Seatpost & saddle' },
      { id: 'pedals', label: 'Pedals' },
      { id: 'bolts_torqued', label: 'All bolts torqued' },
    ],
  },
  {
    id: 'extras',
    title: 'Extras & accessories',
    items: [
      { id: 'lights_guards', label: 'Lights, mudguards, rack' },
      { id: 'accessories_present', label: 'Accessories present as listed' },
      { id: 'bell_reflectors', label: 'Bell & reflectors' },
    ],
  },
  {
    id: 'electric',
    title: 'Electric system',
    electricOnly: true,
    items: [
      { id: 'ebike_battery', label: 'Battery condition & holds charge' },
      { id: 'ebike_mount', label: 'Battery mount / latch secure' },
      { id: 'ebike_motor', label: 'Motor & assist levels' },
      { id: 'ebike_display', label: 'Display / no error codes' },
      { id: 'ebike_key', label: 'Key present' },
      { id: 'ebike_charger', label: 'Charger supplied' },
    ],
  },
  {
    id: 'finishing',
    title: 'Finishing',
    items: [
      { id: 'lubed', label: 'Drivetrain lubed' },
      { id: 'cleaned', label: 'Bike cleaned' },
      { id: 'test_ridden', label: 'Test ridden' },
    ],
  },
];

const ELECTRIC_ITEM_IDS = INSPECTION_SECTIONS
  .filter((s) => s.electricOnly)
  .flatMap((s) => s.items.map((i) => i.id));

const isElectricCategory = (category?: string | null) => {
  const v = (category || "").toLowerCase();
  return v.includes("electric") || v.includes("e-bike") || v.includes("ebike");
};

const EMPTY_ISSUE: IssueEntry = {
  description: "", estimatedCost: "", partsCost: "", labourCost: "",
  partName: "", partSpec: "", partNumber: "", partsInStock: false, repairId: null,
};


// Customer-facing reports are only offered for inspections from this date on.
const REPORT_CUTOFF_MS = Date.parse("2026-08-25T00:00:00+01:00");

const BicycleInspections = () => {
  const { user, userProfile } = useAuth();
  const queryClient = useQueryClient();

  const isAdmin = hasRole(userProfile, "admin");
  const isMechanic = hasRole(userProfile, "mechanic");
  const canManageInspections = isAdmin || isMechanic;
  // Per-bike time badges are for admin, customer service and project managers, not plain mechanics or route planners.
  // Photos on an issue: workshop staff and project managers add/remove them.
  const canEditIssuePhotos = canManageInspections || hasRole(userProfile, "project_manager");
  const canSeeBikeTimes = isAdmin || hasRole(userProfile, "cs_agent") || hasRole(userProfile, "project_manager");

  const [issueDialogOpen, setIssueDialogOpen] = useState(false);
  const [skipInvoiceDialog, setSkipInvoiceDialog] = useState<{
    open: boolean;
    inspectionId: string | null;
    reason: string;
  }>({ open: false, inspectionId: null, reason: "" });
  const [billingDialogState, setBillingDialogState] = useState<{
    open: boolean;
    inspectionId: string | null;
    suggestions: QuickBooksCustomerOption[];
    triedEmails: string[];
    parties?: BillingParties;
  }>({ open: false, inspectionId: null, suggestions: [], triedEmails: [], parties: undefined });
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [issueCount, setIssueCount] = useState(1);
  const [issues, setIssues] = useState<IssueEntry[]>([{ ...EMPTY_ISSUE }]);
  // Per-issue price input for the awaiting-pricing stage
  const [priceInputs, setPriceInputs] = useState<Record<string, { parts: string; labour: string }>>({});
  // Edit-mode state for issues during awaiting_pricing
  const [editingIssueId, setEditingIssueId] = useState<string | null>(null);
  // Per-issue admin edit-mode toggle so admins don't see editable controls by default
  const [adminEditingIssueIds, setAdminEditingIssueIds] = useState<Set<string>>(new Set());
  const [editIssueDraft, setEditIssueDraft] = useState<{ description: string; partsCost: string; labourCost: string; partName: string; partSpec: string; partNumber: string; partsInStock: boolean; repairId: string | null; inventoryItemId?: string | null; inventoryQty?: number; supplierPart?: SupplierChoice | null }>({ description: "", partsCost: "", labourCost: "", partName: "", partSpec: "", partNumber: "", partsInStock: false, repairId: null });
  // Add-issue inline form state, keyed by inspection id
  const [addIssueForInspectionId, setAddIssueForInspectionId] = useState<string | null>(null);
  const [newIssueDraft, setNewIssueDraft] = useState<{ description: string; cost: string; partsCost: string; labourCost: string; partName: string; partSpec: string; partNumber: string; partsInStock: boolean; repairId: string | null; payer: "customer" | "receiver"; inventoryItemId?: string | null; inventoryQty?: number; supplierPart?: SupplierChoice | null }>({ description: "", cost: "", partsCost: "", labourCost: "", partName: "", partSpec: "", partNumber: "", partsInStock: false, repairId: null, payer: "customer" });

  const [customerResponses, setCustomerResponses] = useState<Record<string, string>>({});

  // Workshop time limits for the Overdue tab and badges.
  const { data: overdueLimits = DEFAULT_OVERDUE_LIMITS } = useQuery({
    queryKey: ["workshop-overdue-limits"],
    queryFn: async () => {
      const { data } = await supabase.from("workshop_settings")
        .select("overdue_inspection_days, overdue_parts_unordered_days, overdue_parts_ordered_days, overdue_repair_days")
        .limit(1).maybeSingle();
      return { ...DEFAULT_OVERDUE_LIMITS, ...((data as Partial<OverdueLimits>) || {}) } as OverdueLimits;
    },
    staleTime: 10 * 60 * 1000,
  });

  const chaseMutation = useMutation({
    mutationFn: async (orderId: string) => {
      const { data, error } = await supabase.functions.invoke("workshop-overdue", { body: { action: "chase", orderId } });
      if (error) {
        let msg = error.message;
        try { msg = (await (error as any).context?.json())?.error || msg; } catch { /* ignore */ }
        throw new Error(msg);
      }
      if (data?.error) throw new Error(data.error);
      return data as { sentTo: string };
    },
    onSuccess: (d) => toast.success(`Chase sent to ${d.sentTo}`),
    onError: (e: Error) => toast.error(e.message),
  });
  // Storage bay editing + bike photo lightbox (from the inspection card)
  const [storageDialogOrder, setStorageDialogOrder] = useState<any | null>(null);
  const [photoDialog, setPhotoDialog] = useState<{ title: string; urls: string[] } | null>(null);
  // Message the customer about a bike (WhatsApp first, email as the fallback)
  const [messageDialog, setMessageDialog] = useState<{
    inspectionId: string | null; orderId: string | null; bikeLabel: string; recipients: MessageRecipientOption[];
  } | null>(null);
  const canMessageCustomers = canSendWorkshopMessage(getRoles(userProfile));
  // Bikes whose customer has replied on WhatsApp and nobody has opened it yet.
  const { data: unreadReplies } = useQuery({
    queryKey: UNREAD_WORKSHOP_REPLIES_KEY,
    enabled: canMessageCustomers,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("workshop_messages" as any)
        .select("order_id, inspection_id").eq("direction", "in").is("read_at", null).limit(500);
      if (error) throw error;
      const counts = new Map<string, number>();
      for (const r of (data || []) as any[]) {
        const k = r.order_id || r.inspection_id;
        if (k) counts.set(k, (counts.get(k) || 0) + 1);
      }
      return counts;
    },
  });

  const navigate = useNavigate();
  // Search, sort, filters and quick view live in the address bar so a link or a refresh keeps them.
  const [searchParams, setSearchParams] = useSearchParams();
  const patchParam = (key: string, value: string | null) =>
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (value) next.set(key, value); else next.delete(key);
      return next;
    }, { replace: true });
  const searchQuery = searchParams.get("q") || "";
  const setSearchQuery = (value: string) => patchParam("q", value || null);
  const sortParam = searchParams.get("sort");
  const sortBy: InspectionSort = sortParam === "newest_collected" || sortParam === "tracking_asc" ? sortParam : "oldest_collected";
  const setSortBy = (value: InspectionSort) => patchParam("sort", value === "oldest_collected" ? null : value);
  const quickViewParam = searchParams.get("qv");
  const quickView: QuickView | null = isQuickView(quickViewParam) ? quickViewParam : null;
  const filterKey = filtersToParams(new URLSearchParams(), filtersFromParams(searchParams, EMPTY_INSPECTION_FILTERS)).toString();
  const filters = useMemo<InspectionFilterState>(
    () => filtersFromParams(new URLSearchParams(filterKey), EMPTY_INSPECTION_FILTERS),
    [filterKey],
  );
  const setFilters = (next: InspectionFilterState) =>
    setSearchParams((prev) => filtersToParams(prev, next), { replace: true });

  
  // Inspection checklist dialog state
  const [inspectionChecklistOpen, setInspectionChecklistOpen] = useState(false);
  const [selectedOrderForInspection, setSelectedOrderForInspection] = useState<string | null>(null);
  const [inspectionChecklist, setInspectionChecklist] = useState<Record<string, ItemResult>>({});
  const [inspectionComments, setInspectionComments] = useState<Record<string, string>>({});
  const [newWorkshopOpen, setNewWorkshopOpen] = useState(false);
  const [checklistIssues, setChecklistIssues] = useState<Record<string, ChecklistIssue[]>>({});
  const [checklistBikeType, setChecklistBikeType] = useState<string | null>(null);
  const [checklistGeneralNotes, setChecklistGeneralNotes] = useState("");
  // Bike identity verification (brand / model / frame size vs the booking)
  const [identityResult, setIdentityResult] = useState<"match" | "mismatch" | null>(null);
  const [identityBrand, setIdentityBrand] = useState("");
  const [identityModel, setIdentityModel] = useState("");
  const [identityFrameSize, setIdentityFrameSize] = useState("");
  const [identityNotes, setIdentityNotes] = useState("");

  // Workshop settings are consumed inside RepairPicker for live labour pricing.


  // Fetch inspections based on role
  const { data: inspections = [], isLoading } = useQuery({
    queryKey: ["bicycle-inspections", canManageInspections, user?.id],
    queryFn: async () => {
      if (canManageInspections) {
        return getPendingInspections();
      } else if (user?.id) {
        return getMyInspections(user.id);
      }
      return [];
    },
    enabled: !!user,
    staleTime: 60 * 1000,
  });

  const workshopSettings = useWorkshopSettings();
  const repairIds = useMemo(() => Array.from(new Set(inspections.flatMap((bike: any) =>
    (bike.issues ?? []).map((issue: InspectionIssue) => issue.repair_id).filter((id: string | null): id is string => !!id)
  ))).sort(), [inspections]);
  const repairTimes = useQuery({
    queryKey: ["workshop-board-repair-times", repairIds],
    enabled: canManageInspections && !!user,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const minutes = new Map<string, number>();
      for (let offset = 0; offset < repairIds.length; offset += 100) {
        for (let page = 0; ; page += 1000) {
          const { data, error } = await supabase.from("labour_times")
            .select("repair_id, labour_minutes")
            .in("repair_id", repairIds.slice(offset, offset + 100))
            .order("repair_id").range(page, page + 999);
          if (error) throw error;
          for (const row of data ?? []) {
            if (row.repair_id && row.labour_minutes != null) minutes.set(row.repair_id, Number(row.labour_minutes));
          }
          if ((data?.length ?? 0) < 1000) break;
        }
      }
      return minutes;
    },
  });
  const timeReady = repairTimes.isSuccess && workshopSettings.isSuccess;
  const minutesByRepair = repairTimes.data ?? new Map<string, number>();
  const repairHourlyRate = workshopSettings.data?.hourly_rate_gbp ?? 0;
  const timeLabel = (time: { minutes: number; unknown: number }) =>
    time.unknown ? `${formatRepairMinutes(time.minutes)} + ${time.unknown} unestimated` : formatRepairMinutes(time.minutes);
  const renderStageTime = (bikes: any[], compact = false) => {
    if (!canManageInspections) return null;
    const inspectionOnly = bikes.every((bike) => !bike.inspection?.status || bike.inspection.status === "pending");
    const breakdown = timeReady || inspectionOnly ? stageRepairTimeBreakdown(bikes, minutesByRepair, repairHourlyRate) : null;
    const completed = breakdown ? timeLabel(breakdown.completed) : "—";
    const pending = breakdown ? timeLabel(breakdown.pending) : "—";
    return compact ? (
      <span className="flex basis-full min-w-0 flex-wrap gap-x-3 gap-y-1 whitespace-normal break-words text-left text-xs font-normal text-inherit opacity-80 tabular-nums">
        <span>Completed: {completed}</span><span>Pending: {pending}</span>
      </span>
    ) : (
      <div className="flex flex-wrap items-center gap-2 border-b py-3 text-sm">
        <Clock className="h-4 w-4 shrink-0 text-muted-foreground" />
        <span className="font-medium">Completed: {completed}</span>
        <span className="font-medium">Pending: {pending}</span>
        <span className="text-muted-foreground">{bikes.length} bike{bikes.length === 1 ? "" : "s"}</span>
      </div>
    );
  };

  // Admin clears a bike details mismatch flag once reviewed
  const identityReviewMutation = useMutation({
    mutationFn: async (inspectionId: string) => {
      if (!user?.id) throw new Error("User not authenticated");
      return reviewInspectionIdentity(inspectionId, user.id, userProfile?.name || user.email || "Admin");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bicycle-inspections"] });
      toast.success("Mismatch marked as reviewed");
    },
    onError: (error) => {
      toast.error("Failed to mark as reviewed");
      console.error(error);
    },
  });


  // Mark as inspected mutation
  const markInspectedMutation = useMutation({
    mutationFn: async ({ orderId, notes }: { orderId: string; notes?: string }) => {
      if (!user?.id || !userProfile?.name) {
        throw new Error("User not authenticated");
      }
      return markAsInspected(orderId, user.id, userProfile.name || user.email || "Admin", notes);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bicycle-inspections"] });
      toast.success("Bike marked as inspected (no issues)");
    },
    onError: (error) => {
      toast.error("Failed to mark as inspected");
      console.error(error);
    },
  });

  // Add multiple issues mutation
  const addMultipleIssuesMutation = useMutation({
    mutationFn: async ({ orderId, issues, bikeType, pdiNotes }: { orderId: string; issues: IssueEntry[]; bikeType?: string | null; pdiNotes?: string | null }) => {
      if (!user?.id || !userProfile?.name) {
        throw new Error("User not authenticated");
      }

      const results = [];
      for (const issue of issues) {
        if (issue.description.trim()) {
          const parts = issue.partsCost.trim() ? parseFloat(issue.partsCost) : null;
          const labour = issue.labourCost.trim() ? parseFloat(issue.labourCost) : null;
          const fallback = issue.estimatedCost.trim() ? parseFloat(issue.estimatedCost) : null;
          const estimated = parts != null || labour != null
            ? (parts ?? 0) + (labour ?? 0)
            : fallback;
          const result = await addInspectionIssue(
            orderId,
            issue.description,
            estimated,
            user.id,
            userProfile.name || user.email || "Admin",
            {
              part_name: issue.partName?.trim() || null,
              part_spec: issue.partSpec?.trim() || null,
              part_number: issue.partNumber?.trim() || null,
              parts_in_stock: !!issue.partsInStock,
              inventory_item_id: issue.inventoryItemId ?? null,
              inventory_qty: issue.inventoryQty ?? 1,
            },
            {
              bike_type: bikeType ?? null,
              repair_id: issue.repairId,
              parts_cost: parts,
              labour_cost: labour,
              inspection_notes: pdiNotes ?? null,
            }
          );
          await linkSupplierPart((result as any)?.id, issue.supplierPart, true);
          results.push(result);
        }
      }
      return results;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bicycle-inspections"] });
      setIssueDialogOpen(false);
      resetIssueForm();
      toast.success("Issues recorded — awaiting admin pricing");
    },
    onError: (error) => {
      toast.error(/stock/i.test((error as Error)?.message || "") ? (error as Error).message : "Failed to report issues");
      console.error(error);
    },
  });


  // Set price on a single issue (admin pricing stage)
  const setPriceMutation = useMutation({
    mutationFn: async ({ issueId, partsCost, labourCost }: { issueId: string; partsCost: number; labourCost: number }) => {
      if (!user?.id) throw new Error("User not authenticated");
      return setIssuePrice(issueId, partsCost, labourCost, user.id, userProfile?.name || user.email || "Admin");
    },
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: ["bicycle-inspections"] });
      setPriceInputs(prev => {
        const next = { ...prev };
        delete next[vars.issueId];
        return next;
      });
      toast.success("Price saved");
    },
    onError: (error) => {
      toast.error("Failed to save price");
      console.error(error);
    },
  });

  // Update an existing issue (admin/mechanic during pricing)
  const updateIssueMutation = useMutation({
    mutationFn: async ({ issueId, fields, supplierPart }: { issueId: string; fields: Parameters<typeof updateInspectionIssue>[1]; supplierPart?: SupplierChoice | null }) => {
      if (!user?.id) throw new Error("User not authenticated");
      const updated = await updateInspectionIssue(issueId, fields, user.id, userProfile?.name || user.email || "Admin");
      if (updated) await linkSupplierPart(issueId, supplierPart);
      return updated;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bicycle-inspections"] });
      queryClient.invalidateQueries({ queryKey: ["issue-supplier-parts"] });
      setEditingIssueId(null);
      toast.success("Issue updated");
    },
    onError: (error) => {
      toast.error(/stock/i.test((error as Error)?.message || "") ? (error as Error).message : "Failed to update issue");
      console.error(error);
    },
  });

  // Move bikes between storage bays directly from an inspection card
  const updateStorageLocationsMutation = useMutation({
    mutationFn: async ({ orderId, locations }: { orderId: string; locations: { bay: string; position: number }[] }) => {
      const { data: current, error: fetchError } = await supabase
        .from("orders")
        .select("storage_locations")
        .eq("id", orderId)
        .single();
      if (fetchError) throw fetchError;

      const existing = Array.isArray(current?.storage_locations) ? (current!.storage_locations as any[]) : [];
      const updated = locations.map((loc, index) => ({
        ...(existing[index] || { id: uuid(), orderId, allocatedAt: new Date().toISOString(), bikeIndex: index }),
        bay: loc.bay,
        position: loc.position,
      }));

      const { error } = await supabase.from("orders").update({ storage_locations: updated }).eq("id", orderId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bicycle-inspections"] });
      setStorageDialogOrder(null);
      toast.success("Storage location updated");
    },
    onError: (error) => {
      toast.error(/already occupied/i.test((error as any)?.message ?? "") ? (error as any).message : "Failed to update storage location");
      console.error(error);
    },
  });

  // Delete an issue (admin only)

  const deleteIssueMutation = useMutation({
    mutationFn: async (issueId: string) => deleteInspectionIssue(issueId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bicycle-inspections"] });
      toast.success("Issue removed");
    },
    onError: (error) => {
      toast.error("Failed to remove issue");
      console.error(error);
    },
  });

  // Admin override of an individual issue's status
  const overrideIssueStatusMutation = useMutation({
    mutationFn: async ({ issueId, status }: { issueId: string; status: "pending" | "approved" | "declined" }) =>
      setIssueStatusAsAdmin(issueId, status, userProfile?.name || user?.email || "Admin"),
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: ["bicycle-inspections"] });
      toast.success(
        vars.status === "pending" ? "Issue reset to pending" : `Issue marked ${vars.status}`
      );
    },
    onError: (error) => {
      toast.error("Failed to update issue status");
      console.error(error);
    },
  });

  // Take back a customer's approval so the repair waits for a decision again
  const undoCustomerApprovalMutation = useMutation({
    mutationFn: async (issueId: string) =>
      setIssueStatusAsAdmin(issueId, "pending", userProfile?.name || user?.email || "Staff"),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bicycle-inspections"] });
      toast.success("Approval removed — repair is waiting for a decision again");
    },
    onError: (error) => {
      toast.error("Couldn't remove the approval. Try again.");
      console.error(error);
    },
  });

  // Add a new issue to an existing inspection (pricing stage)
  const addIssueAtPricingMutation = useMutation({
    mutationFn: async ({ inspectionId, orderId, draft, postApproval }: { inspectionId: string; orderId: string | null; draft: typeof newIssueDraft; postApproval?: boolean }) => {
      if (!user?.id) throw new Error("User not authenticated");
      const parts = draft.partsCost.trim() ? parseFloat(draft.partsCost) : null;
      const labour = draft.labourCost.trim() ? parseFloat(draft.labourCost) : null;
      const fallback = draft.cost.trim() ? parseFloat(draft.cost) : null;
      const estimated = parts != null || labour != null
        ? (parts ?? 0) + (labour ?? 0)
        : fallback;
      const billsReceiver = !!postApproval && draft.payer === "receiver";
      const issue = await addIssueToExistingInspection(
        inspectionId,
        orderId,
        draft.description.trim(),
        estimated,
        user.id,
        userProfile?.name || user.email || "Admin",
        {
          part_name: draft.partName.trim() || null,
          part_spec: draft.partSpec.trim() || null,
          part_number: draft.partNumber.trim() || null,
          parts_in_stock: !!draft.partsInStock,
          inventory_item_id: draft.inventoryItemId ?? null,
          inventory_qty: draft.inventoryQty ?? 1,
        },
        {
          repair_id: draft.repairId,
          parts_cost: parts,
          labour_cost: labour,
          ...(postApproval ? { status: "approved" as const } : {}),
          billing_party: billsReceiver ? ("receiver" as const) : ("customer" as const),
        }
      );

      await linkSupplierPart(issue?.id, draft.supplierPart, true);
      if (billsReceiver && issue?.id) {
        try {
          const invoice = await createReceiverInspectionInvoice(issue.id);
          return { issue, invoice, invoiceError: null as string | null };
        } catch (invoiceError: any) {
          return { issue, invoice: null, invoiceError: invoiceError?.message || "Invoice could not be created" };
        }
      }
      return { issue, invoice: null, invoiceError: null as string | null };
    },
    onSuccess: (result: any) => {
      queryClient.invalidateQueries({ queryKey: ["bicycle-inspections"] });
      setAddIssueForInspectionId(null);
      setNewIssueDraft({ description: "", cost: "", partsCost: "", labourCost: "", partName: "", partSpec: "", partNumber: "", partsInStock: false, repairId: null, payer: "customer" });
      if (result?.invoice) {
        const already = result.invoice.alreadyExists ? " (already existed)" : "";
        toast.success(`Issue added and receiver invoice #${result.invoice.invoiceNumber} created${already}`, {
          action: result.invoice.invoiceUrl
            ? { label: "Open", onClick: () => window.open(result.invoice.invoiceUrl, "_blank") }
            : undefined,
        });
      } else {
        toast.success("Issue added");
        if (result?.invoiceError) {
          toast.warning(`Invoice not created: ${result.invoiceError}`);
        }
      }
    },
    onError: (error: any) => {
      toast.error(`Failed to add issue${error?.message ? `: ${error.message}` : ""}`);
      console.error(error);
    },
  });


  // Update bike category on an inspection
  const updateBikeTypeMutation = useMutation({
    mutationFn: async ({ inspectionId, bikeType }: { inspectionId: string; bikeType: string }) =>
      updateInspectionBikeType(inspectionId, bikeType),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bicycle-inspections"] });
      toast.success("Bike category updated");
    },
    onError: (error) => {
      toast.error("Failed to update bike category");
      console.error(error);
    },
  });

  const updateFrameSizeMutation = useMutation({
    mutationFn: async ({ inspectionId, frameSize }: { inspectionId: string; frameSize: string }) =>
      updateInspectionFrameSize(inspectionId, frameSize),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bicycle-inspections"] });
      toast.success("Bike size saved");
    },
    onError: (error) => {
      toast.error("Failed to save bike size");
      console.error(error);
    },
  });

  // InspectaBike: push a bike to the external inspection app
  const [sendingInspectaBikeOrderId, setSendingInspectaBikeOrderId] = useState<string | null>(null);
  const sendToInspectaBikeMutation = useMutation({
    mutationFn: async ({ orderId }: { orderId: string }) => {
      setSendingInspectaBikeOrderId(orderId);
      return sendOrderToInspectaBike(orderId);
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ["bicycle-inspections"] });
      toast.success(result?.already_linked ? "Already linked to InspectaBike" : "Sent to InspectaBike");
      if (result?.report_url) window.open(toPublicFileUrl(result.report_url), "_blank", "noopener");
    },
    onError: (error: any) => {
      toast.error(error?.message || "Failed to send to InspectaBike");
      console.error(error);
    },
    onSettled: () => setSendingInspectaBikeOrderId(null),
  });

  // PDI report: regenerate the PDF and open it in a new tab
  const [reportingInspectionId, setReportingInspectionId] = useState<string | null>(null);
  const reportMutation = useMutation({
    mutationFn: async (inspectionId: string) => {
      setReportingInspectionId(inspectionId);
      return regenerateInspectionReport({ inspectionId });
    },
    onSuccess: (url) => {
      queryClient.invalidateQueries({ queryKey: ["bicycle-inspections"] });
      if (url) {
        window.open(toPublicFileUrl(url), "_blank", "noopener");
      } else {
        toast.error("Could not generate the inspection report");
      }
    },
    onError: (error: any) => {
      toast.error(error?.message || "Failed to generate the inspection report");
      console.error(error);
    },
    onSettled: () => setReportingInspectionId(null),
  });

  // Who each inspection's approval request goes to (staff choice per card)
  const [approvalRecipients, setApprovalRecipients] = useState<
    Record<string, "customer" | "sender" | "receiver" | "walkin">
  >({});

  // Send the approval request email to whoever staff chose
  const approvalEmailMutation = useMutation({
    mutationFn: async (args: {
      inspectionId: string;
      recipient?: "customer" | "sender" | "receiver" | "walkin";
    }) => sendInspectionApprovalEmail(args.inspectionId, true, args.recipient),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ["bicycle-inspections"] });
      if (result?.skipped) {
        toast.info("Nothing to approve — email not sent");
      } else {
        toast.success("Approval request sent");
      }
    },
    onError: (error: any) => {
      toast.error(error?.message || "Failed to send the approval email");
      console.error(error);
    },
  });


  // Approval link staff can send manually (public, no login needed).
  // Once the work has been offered to the receiver, the receiver's own repair
  // offer page is the right destination — the account page only shows repairs
  // still awaiting the booking account's answer.
  const buildApprovalLink = (inspectionId: string, order?: any) => {
    const inspection = order?.inspection;
    const issues: any[] = order?.issues || [];
    const orderId = order?.id || inspection?.order_id;
    const offeredToReceiver =
      inspection?.status === "pending_receiver_approval" ||
      issues.some(
        (issue) =>
          issue?.offered_to_receiver_at &&
          !issue?.receiver_approved_at &&
          !issue?.receiver_declined_at
      );
    if (orderId && offeredToReceiver) {
      return `${window.location.origin}/repair-offer/${orderId}`;
    }
    return `${window.location.origin}/inspection-approval/${inspectionId}`;
  };
  const [manualApprovalLink, setManualApprovalLink] = useState<string | null>(null);
  const copyApprovalLink = async (inspectionId: string, order?: any) => {
    const link = buildApprovalLink(inspectionId, order);
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Approval link copied");
    } catch {
      setManualApprovalLink(link);
    }
  };

  // Release inspection to customer (admin gate)
  const releaseMutation = useMutation({
    mutationFn: async (args: {
      inspectionId: string;
      recipient?: "customer" | "sender" | "receiver" | "walkin";
    }) => {
      if (!user?.id) throw new Error("User not authenticated");
      return releaseInspectionToCustomer(
        args.inspectionId,
        user.id,
        userProfile?.name || user.email || "Admin",
        args.recipient
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bicycle-inspections"] });
      toast.success("Inspection released to customer");
    },
    onError: (error: any) => {
      toast.error(error?.message || "Failed to release inspection");
      console.error(error);
    },
  });

  // Toggle parts arrived (mechanic/admin)
  const togglePartsArrivedMutation = useMutation({
    mutationFn: async ({ issueId, arrived }: { issueId: string; arrived: boolean }) => {
      if (!user?.id) throw new Error("User not authenticated");
      if (arrived) {
        return markPartsArrived(issueId, user.id, userProfile?.name || user.email || "Mechanic");
      }
      return unmarkPartsArrived(issueId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bicycle-inspections"] });
    },
    onError: (error) => {
      toast.error("Failed to update parts status");
      console.error(error);
    },
  });

  // Toggle parts ordered (mechanic/admin)
  const togglePartsOrderedMutation = useMutation({
    mutationFn: async ({ issueId, ordered }: { issueId: string; ordered: boolean }) => {
      if (!user?.id) throw new Error("User not authenticated");
      if (ordered) {
        return markPartsOrdered(issueId, user.id, userProfile?.name || user.email || "Mechanic");
      }
      return unmarkPartsOrdered(issueId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bicycle-inspections"] });
    },
    onError: (error) => {
      toast.error("Failed to update parts ordered status");
      console.error(error);
    },
  });

  // "Part already in stock" toggle — lets a bike skip the awaiting-parts stage
  const togglePartsInStockMutation = useMutation({
    mutationFn: async ({ issueId, inStock }: { issueId: string; inStock: boolean }) => {
      if (!user?.id) throw new Error("User not authenticated");
      return setIssuePartsInStock(issueId, inStock, user.id, userProfile?.name || user.email || "Mechanic");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bicycle-inspections"] });
    },
    onError: (error) => {
      toast.error("Failed to update stock status");
      console.error(error);
    },
  });



  // Accept issue mutation
  const acceptIssueMutation = useMutation({
    mutationFn: async (issueId: string) => {
      return acceptIssue(issueId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bicycle-inspections"] });
      toast.success("Issue accepted");
    },
    onError: (error) => {
      toast.error("Failed to accept issue");
      console.error(error);
    },
  });

  // Decline issue mutation
  const declineIssueMutation = useMutation({
    mutationFn: async ({ issueId, reason }: { issueId: string; reason?: string }) => {
      return declineIssue(issueId, reason);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bicycle-inspections"] });
      setCustomerResponses({});
      toast.success("Issue declined");
    },
    onError: (error) => {
      toast.error("Failed to decline issue");
      console.error(error);
    },
  });

  // Decline every repair and send the bike back to the seller
  const returnToSellerMutation = useMutation({
    mutationFn: async (orderId: string) => {
      const result = await rejectRepairsAndReturnToSeller(orderId);
      if (!result.success) throw new Error(result.error || "Return failed");
      return result;
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ["bicycle-inspections"] });
      queryClient.invalidateQueries({ queryKey: ["orders"] });
      if (result.shipdayCleared === false) {
        toast.warning(
          "Return created, but the courier job couldn't be removed automatically — our team will sort it."
        );
      }
      toast.success(
        result.returnTrackingNumber
          ? `Return job #${result.returnTrackingNumber} created`
          : "Return created",
        result.returnOrderId
          ? {
              action: {
                label: "View return",
                onClick: () => navigate(`/orders/${result.returnOrderId}`),
              },
            }
          : undefined
      );
    },
    onError: (error: any) => {
      toast.error(error?.message || "Couldn't set up the return. Please try again.");
    },
  });

  // Submit customer response mutation
  const submitResponseMutation = useMutation({
    mutationFn: async ({ issueId, response }: { issueId: string; response: string }) => {
      return submitCustomerResponse(issueId, response);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bicycle-inspections"] });
      setCustomerResponses({});
      toast.success("Response submitted");
    },
    onError: (error) => {
      toast.error("Failed to submit response");
      console.error(error);
    },
  });

  // Resolve issue mutation
  const resolveIssueMutation = useMutation({
    mutationFn: async (issueId: string) => {
      if (!user?.id || !userProfile?.name) {
        throw new Error("User not authenticated");
      }
      return resolveIssue(issueId, user.id, userProfile.name || user.email || "Admin");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bicycle-inspections"] });
      toast.success("Issue resolved");
    },
    onError: (error) => {
      toast.error("Failed to resolve issue");
      console.error(error);
    },
  });

  // Mark issue as repaired mutation
  const markRepairedMutation = useMutation({
    mutationFn: async (issueId: string) => {
      if (!user?.id || !userProfile?.name) {
        throw new Error("User not authenticated");
      }
      return markIssueRepaired(issueId, user.id, userProfile.name || user.email || "Admin");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bicycle-inspections"] });
      toast.success("Issue marked as repaired");
    },
    onError: (error) => {
      toast.error("Failed to mark as repaired");
      console.error(error);
    },
  });

  // Offer declined repairs to the account that booked it, the sender or the
  // receiver — whoever approves pays for that work directly.
  const [offerRecipients, setOfferRecipients] = useState<
    Record<string, "customer" | "sender" | "receiver">
  >({});
  const offerToReceiverMutation = useMutation({
    mutationFn: async ({
      orderId,
      recipient,
    }: {
      orderId: string;
      recipient: "customer" | "sender" | "receiver";
    }) => offerDeclinedRepairsToReceiver(orderId, recipient),
    onSuccess: (result: any) => {
      queryClient.invalidateQueries({ queryKey: ["bicycle-inspections"] });
      const who =
        result?.recipient === "customer"
          ? "the account that booked it"
          : result?.recipient === "sender"
          ? "the sender"
          : "the receiver";
      if (result?.skipped === "test_account") {
        toast.success("Offer recorded (test account — no message sent)");
      } else {
        toast.success(`Offer sent to ${who} for ${result?.offered ?? 0} repair(s)`);
      }
    },
    onError: (error: any) => {
      toast.error(error?.message || "Failed to send the repair offer");
      console.error(error);
    },
  });

  // Admin/mechanic override: receiver approved this repair (not the customer)
  const receiverApproveMutation = useMutation({
    mutationFn: async (issueId: string) => {
      if (!user?.id) throw new Error("User not authenticated");
      await markIssueReceiverApproved(issueId, user.id, userProfile?.name || user.email || "Admin");
      try {
        const invoice = await createReceiverInspectionInvoice(issueId);
        return { invoice, invoiceError: null };
      } catch (invoiceError: any) {
        return { invoice: null, invoiceError: invoiceError?.message || "Invoice could not be created" };
      }
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ["bicycle-inspections"] });
      if (result?.invoice) {
        const already = result.invoice.alreadyExists ? " (already existed)" : "";
        toast.success(`Repair approved by receiver and invoice #${result.invoice.invoiceNumber} created${already}`, {
          action: result.invoice.invoiceUrl
            ? { label: "Open", onClick: () => window.open(result.invoice.invoiceUrl, "_blank") }
            : undefined,
        });
      } else {
        toast.success("Marked as approved by the receiver");
        if (result?.invoiceError) {
          toast.warning(`Invoice not created: ${result.invoiceError}`);
        }
      }
    },
    onError: (error) => {
      toast.error("Failed to record the receiver's approval");
      console.error(error);
    },
  });

  const undoReceiverApprovalMutation = useMutation({
    mutationFn: async (issueId: string) => undoIssueReceiverApproval(issueId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bicycle-inspections"] });
      toast.success("Receiver approval removed");
    },
    onError: (error) => {
      toast.error("Failed to remove the receiver approval");
      console.error(error);
    },
  });

  // Staff reversal: declined -> approved (customer pays as normal)
  const reinstateIssueMutation = useMutation({
    mutationFn: async (issueId: string) => {
      if (!user?.id) throw new Error("User not authenticated");
      return reinstateDeclinedIssue(issueId, user.id, userProfile?.name || user.email || "Admin");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bicycle-inspections"] });
      toast.success("Issue moved back to approved");
    },
    onError: (error) => {
      toast.error("Failed to move the issue back to approved");
      console.error(error);
    },
  });




  // Cleaning task mutation (frame cleaned / drivetrain degreased)
  const cleaningMutation = useMutation({
    mutationFn: async (args: { inspectionId: string; task: 'frame' | 'drivetrain'; done: boolean }) => {
      if (!user?.id) throw new Error("Not authenticated");
      return setInspectionCleaningTask(
        args.inspectionId,
        args.task,
        args.done,
        user.id,
        userProfile?.name || user.email || "Mechanic"
      );
    },
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: ["bicycle-inspections"] });
      toast.success(vars.done ? "Marked as done" : "Cleared");
    },
    onError: (err) => {
      toast.error("Failed to update cleaning task");
      console.error(err);
    },
  });

  // Complete repairs mutation (move to repaired status)
  const completeRepairsMutation = useMutation({
    mutationFn: async (inspectionId: string) => {
      return moveToRepaired(inspectionId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bicycle-inspections"] });
      toast.success("Repairs completed");
    },
    onError: (error) => {
      toast.error("Failed to complete repairs");
      console.error(error);
    },
  });

  // Reset to pending mutation
  const resetToPendingMutation = useMutation({
    mutationFn: async (inspectionId: string) => {
      return resetToPending(inspectionId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bicycle-inspections"] });
      toast.success("Bike moved back to awaiting inspection");
    },
    onError: (error) => {
      toast.error("Failed to reset inspection status");
      console.error(error);
    },
  });

  // Admin manual status override
  const adminSetStatusMutation = useMutation({
    mutationFn: async ({ inspectionId, status }: { inspectionId: string; status: InspectionStatus }) => {
      return adminSetInspectionStatus(inspectionId, status);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bicycle-inspections"] });
      toast.success("Inspection status updated");
    },
    onError: (error) => {
      toast.error("Failed to update inspection status");
      console.error(error);
    },
  });



  // Create inspection invoice mutation
  const createInvoiceMutation = useMutation({
    mutationFn: async (vars: {
      inspectionId: string;
      quickbooksCustomerId?: string;
      billingEmailOverride?: string;
      billFrom?: "sender" | "receiver" | "account";
      customerDetails?: {
        name?: string;
        email?: string;
        phone?: string;
        company?: string;
        addressLine1?: string;
        addressLine2?: string;
        city?: string;
        postcode?: string;
      };
    }) => {
      const { data, error } = await supabase.functions.invoke('create-inspection-invoice', {
        body: vars,
      });
      if (error) {
        // Non-2xx: read the structured payload so we can react to a failed match.
        let payload: any = null;
        try {
          payload = await (error as any)?.context?.json?.();
        } catch {
          payload = null;
        }
        if (payload?.error === 'customer_not_matched') {
          const err: any = new Error(payload.message || 'Choose the billing customer to continue.');
          err.customerNotMatched = payload;
          throw err;
        }
        throw new Error(payload?.message || payload?.error || error.message || 'Failed to create invoice');
      }
      if (data?.error) throw new Error(data.message || data.error);
      return data;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["bicycle-inspections"] });
      setBillingDialogState({ open: false, inspectionId: null, suggestions: [], triedEmails: [], parties: undefined });
      toast.success(`Invoice ${data.invoiceNumber} created successfully`);
    },
    onError: (error: any, vars) => {
      if (error?.customerNotMatched) {
        setBillingDialogState({
          open: true,
          inspectionId: vars.inspectionId,
          suggestions: error.customerNotMatched.suggestions || [],
          triedEmails: error.customerNotMatched.triedEmails || [],
          parties: error.customerNotMatched.parties || undefined,
        });
        toast.info(error.message);
        return;
      }
      toast.error(error.message || "Failed to create invoice");
      console.error(error);
    },
  });

  // Mark a job as deliberately not invoiced
  const skipInvoiceMutation = useMutation({
    mutationFn: async (vars: { inspectionId: string; reason: string }) =>
      markInvoiceNotNeeded(vars.inspectionId, vars.reason, {
        id: user?.id,
        name: (userProfile as any)?.name || user?.email || null,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bicycle-inspections"] });
      setSkipInvoiceDialog({ open: false, inspectionId: null, reason: "" });
      toast.success("Marked as no invoice needed");
    },
    onError: (error: any) => {
      toast.error(error?.message || "Failed to update invoicing status");
    },
  });

  const clearSkipMutation = useMutation({
    mutationFn: async (inspectionId: string) => clearInvoiceSkip(inspectionId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bicycle-inspections"] });
      toast.success("Job is invoiceable again");
    },
    onError: (error: any) => {
      toast.error(error?.message || "Failed to update invoicing status");
    },
  });




  const handleOpenIssueDialog = (orderId: string) => {
    setSelectedOrderId(orderId);
    setIssueDialogOpen(true);
  };

  // Inspection checklist handlers
  const handleOpenInspectionChecklist = (orderId: string) => {
    setSelectedOrderForInspection(orderId);
    setInspectionChecklist({});
    setInspectionComments({});
    setChecklistIssues({});
    setChecklistGeneralNotes("");
    // Prefill bike category from any existing inspection, else leave blank so
    // the mechanic classifies it before pricing/labour lookup.
    const order = (inspections as any[]).find((o) => o.id === orderId);
    const existing = order?.inspection?.bike_type as string | null | undefined;
    setChecklistBikeType(existing ?? null);
    // Identity check starts unanswered; actual fields prefill from the booking.
    setIdentityResult(null);
    setIdentityBrand(order?.bike_brand || "");
    setIdentityModel(order?.bike_model || "");
    setIdentityFrameSize(order?.inspection?.actual_frame_size || "");
    setIdentityNotes("");
    setInspectionChecklistOpen(true);

  };


  const handleChecklistItemResult = (itemId: string, result: ItemResult) => {
    setInspectionChecklist(prev => ({
      ...prev,
      [itemId]: result,
    }));
  };

  const handleSectionQuickPass = (section: InspectionSection) => {
    setInspectionChecklist(prev => {
      const next = { ...prev };
      section.items.forEach((item) => {
        if (!next[item.id]) next[item.id] = 'pass';
      });
      return next;
    });
  };

  const handleChecklistCommentChange = (itemId: string, comment: string) => {
    setInspectionComments(prev => ({
      ...prev,
      [itemId]: comment
    }));
  };

  const handleAddChecklistIssue = (itemId: string) => {
    setChecklistIssues(prev => ({
      ...prev,
      [itemId]: [...(prev[itemId] || []), { ...EMPTY_ISSUE }]
    }));
  };

  const handleRemoveChecklistIssue = (itemId: string, index: number) => {
    setChecklistIssues(prev => ({
      ...prev,
      [itemId]: (prev[itemId] || []).filter((_, i) => i !== index)
    }));
  };

  const handleUpdateChecklistIssue = (itemId: string, index: number, field: 'description' | 'estimatedCost' | 'partsCost' | 'labourCost' | 'partName' | 'partSpec' | 'partNumber', value: string) => {
    setChecklistIssues(prev => ({
      ...prev,
      [itemId]: (prev[itemId] || []).map((issue, i) =>
        i === index ? { ...issue, [field]: value } : issue
      )
    }));
  };

  const patchChecklistIssue = (itemId: string, index: number, patch: Partial<ChecklistIssue>) => {
    setChecklistIssues(prev => ({
      ...prev,
      [itemId]: (prev[itemId] || []).map((issue, i) =>
        i === index ? { ...issue, ...patch } : issue
      )
    }));
  };


  const isElectricChecklist = isElectricCategory(checklistBikeType);
  const activeSections = useMemo(
    () => INSPECTION_SECTIONS.filter((s) => !s.electricOnly || isElectricChecklist),
    [isElectricChecklist]
  );
  const activeInspectionItems = useMemo(
    () => activeSections.flatMap((s) => s.items),
    [activeSections]
  );

  // Drop any electric-only answers if the category is switched away from electric
  useEffect(() => {
    if (isElectricChecklist) return;
    const strip = <T,>(obj: Record<string, T>) => {
      if (!ELECTRIC_ITEM_IDS.some((id) => id in obj)) return obj;
      const next = { ...obj };
      ELECTRIC_ITEM_IDS.forEach((id) => delete next[id]);
      return next;
    };
    setInspectionChecklist((prev) => strip(prev));
    setInspectionComments((prev) => strip(prev));
    setChecklistIssues((prev) => strip(prev));
  }, [isElectricChecklist]);

  const ratedCount = activeInspectionItems.filter((item) => inspectionChecklist[item.id]).length;
  const allItemsChecked = ratedCount === activeInspectionItems.length;

  const sectionCounts = (section: InspectionSection) => {
    const results = section.items.map((i) => inspectionChecklist[i.id]);
    return {
      pass: results.filter((r) => r === 'pass').length,
      advisory: results.filter((r) => r === 'advisory').length,
      fail: results.filter((r) => r === 'fail').length,
      unrated: results.filter((r) => !r).length,
    };
  };

  // Collect all issues across all checklist items
  const allChecklistIssues: IssueEntry[] = Object.entries(checklistIssues).flatMap(([itemId, issues]) => {
    const itemLabel = activeInspectionItems.find(i => i.id === itemId)?.label || itemId;
    return issues
      .filter(issue => issue.description.trim())
      .map(issue => ({
        ...issue,
        description: `[${itemLabel}] ${issue.description}`,
      }));
  });


  const hasIssues = allChecklistIssues.length > 0;

  // Booked bike details for the order being inspected (used by the identity check)
  const inspectionOrder = (inspections as any[]).find((o) => o.id === selectedOrderForInspection);
  const bookedBrand = (inspectionOrder?.bike_brand || "").trim();
  const bookedModel = (inspectionOrder?.bike_model || "").trim();
  const bookedFrameSize = (inspectionOrder?.inspection?.frame_size || inspectionOrder?.frame_size || "").trim();

  const identityAnswered =
    identityResult === "match"
      ? !!identityFrameSize.trim()
      : identityResult === "mismatch"
        ? (identityBrand.trim() || "") !== bookedBrand ||
          (identityModel.trim() || "") !== bookedModel ||
          (identityFrameSize.trim() || "") !== bookedFrameSize
        : false;

  const buildIdentityLine = () => {
    const booked = `${bookedBrand || "—"} ${bookedModel || "—"} / size ${bookedFrameSize || "—"}`.trim();
    const found = `${(identityBrand.trim() || bookedBrand) || "—"} ${(identityModel.trim() || bookedModel) || "—"} / ${identityFrameSize.trim() || "—"}`.trim();
    const verdict = identityResult === "mismatch" ? "MISMATCH" : "MATCHES BOOKING";
    const note = identityNotes.trim() ? ` · ${identityNotes.trim()}` : "";
    return `IDENTITY (${verdict})  Booked: ${booked} · Found: ${found}${note}`;
  };

  const buildPdiNotes = () => {
    const lines: string[] = [];
    if (identityResult) {
      lines.push(buildIdentityLine(), '');
    }
    activeSections.forEach((section) => {
      lines.push(`— ${section.title} —`);
      section.items.forEach((item) => {
        const result = (inspectionChecklist[item.id] || 'pass').toUpperCase();
        const comment = inspectionComments[item.id]?.trim();
        lines.push(comment ? `${result}  ${item.label}: ${comment}` : `${result}  ${item.label}`);
      });
    });
    const general = checklistGeneralNotes.trim();
    if (general) {
      lines.push('', `Notes: ${general}`);
    }
    return lines.join('\n');
  };

  const handleConfirmInspection = async () => {
    if (!selectedOrderForInspection || !allItemsChecked) return;
    if (!identityAnswered) {
      toast.error(
        identityResult === null
          ? "Confirm whether the bike matches the booking"
          : identityResult === "match"
            ? "Enter the frame size found on the bike"
            : "Change at least one detail so the mismatch is recorded"
      );
      return;
    }

    // Record the identity check first so it's stored even if issue saving fails.
    try {
      await saveInspectionIdentity(
        selectedOrderForInspection,
        {
          matches: identityResult === "match",
          actualBrand: identityBrand.trim() || bookedBrand || null,
          actualModel: identityModel.trim() || bookedModel || null,
          actualFrameSize: identityFrameSize.trim() || null,
          notes: identityNotes.trim() || null,
        },
        checklistBikeType
      );
    } catch (error) {
      console.error(error);
      const reason = (error as any)?.message || (error as any)?.details || "";
      toast.error(
        reason
          ? `Failed to save the bike identity check: ${reason}`
          : "Failed to save the bike identity check"
      );
      return;
    }

    if (hasIssues) {
      if (!checklistBikeType) {
        toast.error("Choose the bike category before reporting issues");
        return;
      }
      const uncoded = allChecklistIssues.filter((i) => !i.repairId).length;
      if (
        uncoded > 0 &&
        !window.confirm(
          `${uncoded} issue${uncoded === 1 ? " has" : "s have"} no repair picked from the catalogue, so no job code or labour price will be saved. Submit anyway?`
        )
      ) {
        return;
      }
      addMultipleIssuesMutation.mutate({
        orderId: selectedOrderForInspection,
        issues: allChecklistIssues,
        bikeType: checklistBikeType,
        pdiNotes: buildPdiNotes(),
      });
      setInspectionChecklistOpen(false);
    } else {
      // No issues - mark as inspected with the full PDI summary
      markInspectedMutation.mutate({
        orderId: selectedOrderForInspection,
        notes: buildPdiNotes(),
      });
      setInspectionChecklistOpen(false);
    }
  };



  const handleIssueCountChange = (count: string) => {
    const newCount = parseInt(count);
    setIssueCount(newCount);

    setIssues(prev => {
      if (newCount > prev.length) {
        return [...prev, ...Array(newCount - prev.length).fill(null).map(() => ({ ...EMPTY_ISSUE }))];
      } else {
        return prev.slice(0, newCount);
      }
    });
  };

  const updateIssue = (index: number, field: keyof IssueEntry, value: string) => {
    setIssues(prev => prev.map((issue, i) =>
      i === index ? { ...issue, [field]: value } : issue
    ));
  };

  const resetIssueForm = () => {
    setIssueCount(1);
    setIssues([{ ...EMPTY_ISSUE }]);
    setSelectedOrderId(null);
  };

  const handleSubmitIssues = () => {
    if (!selectedOrderId) {
      toast.error("No order selected");
      return;
    }
    
    const validIssues = issues.filter(issue => issue.description.trim());
    if (validIssues.length === 0) {
      toast.error("Please provide at least one issue description");
      return;
    }
    
    addMultipleIssuesMutation.mutate({ orderId: selectedOrderId, issues: validIssues });
  };

  const getIssueBadgeVariant = (status: string) => {
    switch (status) {
      case "approved":
        return "success";
      case "declined":
        return "destructive";
      case "resolved":
      case "repaired":
        return "success";
      default:
        return "warning";
    }
  };

  const getInspectionBadge = (status: string | undefined) => {
    switch (status) {
      case "inspected":
        return { variant: "success" as const, label: "No Issues" };
      case "awaiting_pricing":
        return { variant: "warning" as const, label: "Awaiting Pricing" };
      case "issues_found":
        return { variant: "waiting" as const, label: "Issues Found" };
      case "repairs_declined":
        return { variant: "destructive" as const, label: "Repairs Declined" };
      case "pending_receiver_approval":
        return { variant: "warning" as const, label: "Pending Receiver Approval" };
      case "awaiting_parts":
        return { variant: "warning" as const, label: "Awaiting Parts" };
      case "awaiting_repair":
      case "in_repair":
        return { variant: "inspection" as const, label: "Awaiting Repair" };
      case "cleaning":
        return { variant: "inspection" as const, label: "Cleaning" };
      case "repaired":
        return { variant: "done" as const, label: "Repaired" };
      case "ship_as_is":
        return { variant: "inspection" as const, label: "Ship as-is — repairs declined" };
      default:
        return { variant: "inspection" as const, label: "Awaiting Inspection" };
    }
  };

  // Sort inspections (admin/mechanic only - customers always see newest first by default query)
  const sortedInspections = useMemo(() => {
    if (!canManageInspections) return inspections;
    const arr = [...inspections];
    arr.sort((a: any, b: any) => {
      if (sortBy === "tracking_asc") {
        return (a.tracking_number || "").localeCompare(b.tracking_number || "");
      }
      // Use the collection time if known, fallback to created_at
      const aTime = new Date(getInspectionCollectedAt(a) || a.created_at || 0).getTime();
      const bTime = new Date(getInspectionCollectedAt(b) || b.created_at || 0).getTime();
      return sortBy === "oldest_collected" ? aTime - bTime : bTime - aTime;
    });
    return arr;
  }, [inspections, sortBy, canManageInspections]);

  // Reference date used by the date filter: collection date, falling back to created date
  const getRefDate = (o: any) =>
    getInspectionCollectedAt(o) || o.pickup_date || o.created_at || null;
  const getRepairerNames = (o: any): string[] =>
    (o.issues || [])
      .filter((iss: any) => iss.status === "repaired" && iss.resolved_by_name)
      .map((iss: any) => iss.resolved_by_name as string);

  // Billing settlement: invoiced, manually skipped, or nothing to invoice
  // (released inspection with no issues, or all repairs declined).
  const getSettledReason = (
    i: any
  ):
    | "invoiced"
    | "skipped"
    | "no_issues"
    | "declined"
    | "zero_value"
    | "receiver_billed"
    | null => {
    const inspection = i.inspection;
    if (inspection?.invoice_number) return "invoiced";
    if (inspection?.invoice_skipped_at) return "skipped";
    // Only inspection-only jobs where the customer added a service still need invoicing;
    // inspection-and-service jobs were all backfilled as accepted and follow the normal rules.
    if (
      inspection?.inspection_type === 'inspection_only' &&
      inspection?.service_decision === 'accepted'
    ) return null;
    const released =
      inspection?.status === "inspected" ||
      inspection?.status === "repaired" ||
      inspection?.status === "ship_as_is";
    if (!released) return null;
    const issues = i.issues || [];
    if (issues.length === 0) return "no_issues";
    const notDeclined = issues.filter(
      (iss: any) => iss.status !== "declined" && iss.status !== "cancelled"
    );
    if (notDeclined.length === 0) return "declined";
    // Receiver-billed work is invoiced to the receiver, not the booking customer
    const billable = notDeclined.filter((iss: any) => iss.billing_party !== "receiver");
    if (billable.length === 0) return "receiver_billed";
    if (i.repairs_declined_at) return "declined";
    const total = billable.reduce((sum: number, iss: any) => {
      const parts = Number(iss.parts_cost ?? 0) || 0;
      const labour = Number(iss.labour_cost ?? 0) || 0;
      const split = parts + labour;
      const value = split > 0 ? split : Number(iss.estimated_cost ?? 0) || 0;
      return sum + value;
    }, 0);
    if (Math.round(total * 100) === 0) return "zero_value";
    return null;
  };


  const isBillingSettled = (i: any) => getSettledReason(i) !== null;

  const filterOptions = useMemo(() => {
    const uniq = (arr: (string | null | undefined)[]) =>
      Array.from(new Set(arr.filter((v): v is string => !!v && v.trim().length > 0))).sort((a, b) =>
        a.localeCompare(b)
      );
    return {
      customers: uniq(inspections.map((o: any) => o.booking_customer_name)),
      inspectors: uniq(inspections.map((o: any) => o.inspection?.inspected_by_name)),
      repairers: uniq(inspections.flatMap((o: any) => getRepairerNames(o))),
      bikeTypes: uniq(inspections.map((o: any) => o.inspection?.bike_type)),
    };
  }, [inspections]);

  // Apply free-text search plus the filter bar selections
  const filteredInspections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    let fromDate: Date | null = null;
    let toDate: Date | null = null;
    const now = new Date();
    if (filters.datePreset === "7d") {
      fromDate = new Date(now.getTime() - 7 * 86400000);
    } else if (filters.datePreset === "30d") {
      fromDate = new Date(now.getTime() - 30 * 86400000);
    } else if (filters.datePreset === "month") {
      fromDate = new Date(now.getFullYear(), now.getMonth(), 1);
    } else if (filters.datePreset === "custom") {
      if (filters.from) fromDate = new Date(new Date(filters.from).setHours(0, 0, 0, 0));
      if (filters.to) toDate = new Date(new Date(filters.to).setHours(23, 59, 59, 999));
    }

    let bookedFromDate: Date | null = null;
    let bookedToDate: Date | null = null;
    if (filters.bookedPreset === "7d") {
      bookedFromDate = new Date(now.getTime() - 7 * 86400000);
    } else if (filters.bookedPreset === "30d") {
      bookedFromDate = new Date(now.getTime() - 30 * 86400000);
    } else if (filters.bookedPreset === "month") {
      bookedFromDate = new Date(now.getFullYear(), now.getMonth(), 1);
    } else if (filters.bookedPreset === "custom") {
      if (filters.bookedFrom) bookedFromDate = new Date(new Date(filters.bookedFrom).setHours(0, 0, 0, 0));
      if (filters.bookedTo) bookedToDate = new Date(new Date(filters.bookedTo).setHours(23, 59, 59, 999));
    }

    return sortedInspections.filter((o: any) => {
      if (quickView && !matchesQuickView(quickView, o, getInspectionCollectedAt(o), user?.id)) return false;
      if (q) {
        const haystack = [
          o.tracking_number,
          o.customer_order_number,
          o.bike_brand,
          o.bike_model,
          (o.sender as any)?.name,
          (o.receiver as any)?.name,
          o.booking_customer_name,
        ].filter(Boolean).join(" ").toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      if (fromDate || toDate) {
        const ref = getRefDate(o);
        if (!ref) return false;
        const t = new Date(ref).getTime();
        if (fromDate && t < fromDate.getTime()) return false;
        if (toDate && t > toDate.getTime()) return false;
      }

      if (bookedFromDate || bookedToDate) {
        if (!o.created_at) return false;
        const t = new Date(o.created_at).getTime();
        if (bookedFromDate && t < bookedFromDate.getTime()) return false;
        if (bookedToDate && t > bookedToDate.getTime()) return false;
      }


      if (filters.customer !== "all" && o.booking_customer_name !== filters.customer) return false;
      if (filters.inspector !== "all" && o.inspection?.inspected_by_name !== filters.inspector) return false;
      if (filters.repairer !== "all" && !getRepairerNames(o).includes(filters.repairer)) return false;
      if (filters.bikeType !== "all" && o.inspection?.bike_type !== filters.bikeType) return false;

      if (filters.billing !== "all") {
        const invoiced = !!o.inspection?.invoice_number;
        const skipped = !!o.inspection?.invoice_skipped_at;
        if (filters.billing === "invoiced" && !invoiced) return false;
        if (filters.billing === "skipped" && !skipped) return false;
        if (filters.billing === "unsettled" && isBillingSettled(o)) return false;
      }

      return true;
    });
  }, [sortedInspections, searchQuery, filters, quickView, user?.id]);


  // Bucket inspections by status in a single pass — filtering the whole list
  // once per tab on every render made this page hang on large datasets.
  const {
    awaitingInspection,
    collected,
    awaitingPricing,
    withIssues,
    repairsDeclined,
    pendingReceiver,
    awaitingParts,
    awaitingRepair,
    inspectedAndServiced,
    invoicedList,
  } = useMemo(() => {
    const awaitingInspection: any[] = [];
    const collected: any[] = [];
    const awaitingPricing: any[] = [];
    const withIssues: any[] = [];
    const repairsDeclined: any[] = [];
    const pendingReceiver: any[] = [];
    const awaitingParts: any[] = [];
    const awaitingRepair: any[] = [];
    const inspectedAndServiced: any[] = [];
    const invoicedList: any[] = [];

    for (const i of filteredInspections as any[]) {
      const status = i.inspection?.status;
      const settled = isBillingSettled(i);

      if (settled) invoicedList.push(i);

      if (!i.inspection || status === "pending") {
        if (isInspectionOrderCollected(i)) collected.push(i);
        else awaitingInspection.push(i);
        continue;
      }

      switch (status) {
        case "awaiting_pricing":
          awaitingPricing.push(i);
          break;
        case "issues_found":
          withIssues.push(i);
          break;
        case "pending_receiver_approval":
          pendingReceiver.push(i);
          break;
        case "awaiting_parts":
          awaitingParts.push(i);
          break;
        case "awaiting_repair":
        case "in_repair":
        case "cleaning":
          awaitingRepair.push(i);
          break;
        default:
          break;
      }

      // Bikes with declined work still available to offer to the receiver.
      // Includes partial rejections (some work approved, some declined) so they
      // can be offered straight away rather than waiting for repairs to finish.
      // Workshop-only bikes (no transport job) and approvals that already went to
      // the receiver / walk-in customer have nobody else to offer to, so they are
      // never listed here.
      const terminal = status === "inspected" || status === "repaired" || status === "ship_as_is";
      const recipient = i.inspection?.approval_recipient;
      const noOnwardOfferee =
        !i.inspection?.order_id || recipient === "receiver" || recipient === "walkin";
      if (noOnwardOfferee) {
        // skip Repairs Declined entirely
      } else if (status === "repairs_declined") {
        repairsDeclined.push(i);
      } else if (!terminal) {
        const offerable = (i.issues || []).some(
          (issue: any) =>
            issue.status === "declined" &&
            !issue.offered_to_receiver_at &&
            !issue.receiver_declined_at
        );
        if (offerable) repairsDeclined.push(i);
      }

      if (terminal && !settled) inspectedAndServiced.push(i);
    }

    return {
      awaitingInspection,
      collected,
      awaitingPricing,
      withIssues,
      repairsDeclined,
      pendingReceiver,
      awaitingParts,
      awaitingRepair,
      inspectedAndServiced,
      invoicedList,
    };
  }, [filteredInspections]);

  const overdueList = useMemo(() => {
    if (!canManageInspections) return [];
    return (filteredInspections as any[])
      .map((o) => ({ o, od: getWorkshopOverdue(o, overdueLimits) }))
      .filter((x) => x.od?.overdue)
      .sort((a, b) => b.od!.workingDays - a.od!.workingDays)
      .map((x) => x.o);
  }, [filteredInspections, overdueLimits, canManageInspections]);

  const renderInspectionCard = (order: any) => {
    const inspection = order.inspection;
    const orderIssues = order.issues || [];
    const pendingIssues = orderIssues.filter((issue: InspectionIssue) => issue.status === "pending");
    const approvedIssues = orderIssues.filter((issue: InspectionIssue) => issue.status === "approved" || issue.status === "repaired");
    const isOwner = order.user_id === user?.id;
    // Customers can open the report once the inspection has been released to
    // them, and only for inspections from the 25 Aug 2026 cutoff onwards.
    const customerReportUrl = (() => {
      if (!inspection?.report_url || !inspection?.released_to_customer_at) return null;
      const created = inspection.created_at ? Date.parse(inspection.created_at) : 0;
      if (!(created >= REPORT_CUTOFF_MS)) return null;
      return toPublicFileUrl(inspection.report_url);
    })();
    const badgeConfig = getInspectionBadge(inspection?.status);
    const allApprovedRepaired = checkAllApprovedRepaired(orderIssues);
    const hasInvoice = !!inspection?.invoice_number;
    const invoiceSkipped = !!inspection?.invoice_skipped_at;
    // Receiver-billed repairs are invoiced to the receiver, so exclude them
    // from the booking customer's inspection invoice totals.
    const customerApprovedIssues = approvedIssues.filter(
      (i: any) => i.billing_party !== "receiver"
    );
    const receiverBilledTotal = approvedIssues
      .filter((i: any) => i.billing_party === "receiver")
      .reduce((sum: number, i: InspectionIssue) => sum + (Number(i.estimated_cost) || 0), 0);
    const totalForInvoice = customerApprovedIssues.reduce((sum: number, i: InspectionIssue) => sum + (Number(i.estimated_cost) || 0), 0);
    const canCreateInvoice = isAdmin && (inspection?.status === "repaired" || inspection?.status === "ship_as_is" || inspection?.status === "inspected") && customerApprovedIssues.length > 0 && !hasInvoice && !invoiceSkipped && totalForInvoice > 0;
    const isAwaitingPricing = inspection?.status === "awaiting_pricing";
    const isAwaitingParts = inspection?.status === "awaiting_parts";
    const isAwaitingRepair = inspection?.status === "awaiting_repair" || inspection?.status === "in_repair" || inspection?.status === "cleaning";
    // Post-approval stages: extra work found after the customer approved repairs.
    const isPostApproval = ["awaiting_parts", "awaiting_repair", "in_repair", "cleaning", "repaired", "ship_as_is"].includes(
      inspection?.status ?? ""
    );

    const allPriced = orderIssues.length > 0 && orderIssues.every((i: InspectionIssue) => i.estimated_cost != null);
    const approvedCount = approvedIssues.length;
    const declinedCount = orderIssues.filter((i: InspectionIssue) => i.status === "declined").length;
    const totalRepairCost = customerApprovedIssues.reduce((sum: number, i: InspectionIssue) => sum + (Number(i.estimated_cost) || 0), 0);
    // Quoted totals cover every issue on the inspection, approved or not, so
    // staff can see the value of the work before any decision is made.
    const totalPartsCost = orderIssues.reduce(
      (sum: number, i: any) => sum + (Number(i.parts_cost) || 0),
      0
    );
    const totalLabourCost = orderIssues.reduce(
      (sum: number, i: any) => sum + (Number(i.labour_cost) || 0),
      0
    );
    // Older issues may carry a single price with no parts/labour split.
    const totalQuotedCost = orderIssues.reduce((sum: number, i: any) => {
      const parts = Number(i.parts_cost) || 0;
      const labour = Number(i.labour_cost) || 0;
      const split = parts + labour;
      return sum + (split > 0 ? split : Number(i.estimated_cost) || 0);
    }, 0);
    // Declined repairs that can still be offered to the receiver (they pay directly)
    const offerableIssues = orderIssues.filter(
      (i: any) => i.status === "declined" && !i.receiver_declined_at
    );
    const offerableTotal = offerableIssues.reduce(
      (sum: number, i: InspectionIssue) => sum + (Number(i.estimated_cost) || 0),
      0
    );
    const receiverApprovedCount = orderIssues.filter(
      (i: any) => i.billing_party === "receiver"
    ).length;
    const customerApprovedCount = orderIssues.filter((i: any) => customerApproval(i)).length;
    const lastOfferedAt = orderIssues.reduce(
      (latest: string | null, i: any) =>
        i.offered_to_receiver_at && (!latest || i.offered_to_receiver_at > latest)
          ? i.offered_to_receiver_at
          : latest,
      null as string | null
    );
    const partsArrivedCount = approvedIssues.filter((i: InspectionIssue) => (i.parts_arrived && i.parts_ordered) || i.status === 'repaired' || i.status === 'resolved').length;


    const bikePhotos = getCollectionPhotos(order.tracking_events, order.shipday_pickup_id);
    const bikeLabel = `${order.bike_brand || ""} ${order.bike_model || ""}`.trim() || "Bike";
    const storageLocations: any[] = Array.isArray(order.storage_locations) ? order.storage_locations : [];
    // Workshop-only inspections have no transport job behind them.
    const isWorkshopOnly = !!order.workshop_only;

    return (
      <Card key={order.id} className="mb-4 overflow-hidden border-l-4 border-l-status-inspection">
        <CardHeader className="pb-3 p-4 sm:p-6">
          <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex min-w-0 flex-1 gap-3">
              {bikePhotos.length > 0 && (
                <button
                  type="button"
                  onClick={() => setPhotoDialog({ title: bikeLabel, urls: bikePhotos })}
                  className="h-16 w-16 shrink-0 overflow-hidden rounded-md border bg-muted transition-opacity hover:opacity-80"
                  aria-label={`View collection photos for ${bikeLabel}`}
                >
                  <img
                    src={bikePhotos[0]}
                    alt={`${bikeLabel} at collection`}
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                </button>
              )}
              <div className="min-w-0 flex-1">
              <CardTitle className="flex min-w-0 flex-wrap items-start gap-2 text-base sm:text-lg break-words">
                <Wrench className="h-5 w-5 shrink-0" />
                <span className="min-w-0 break-words">{order.bike_brand} {order.bike_model}</span>
                {order.bike_quantity > 1 && (
                  <Badge variant="secondary" className="shrink-0">x{order.bike_quantity}</Badge>
                )}
                {isWorkshopOnly && (
                  <Badge variant="secondary" className="shrink-0">Workshop only</Badge>
                )}
                {inspection && (
                  <Badge variant="inspection" className="shrink-0">
                    {inspection.inspection_type === 'inspection_only' ? 'Inspection only' : 'Inspection and service'}
                  </Badge>
                )}
              </CardTitle>
              <CardDescription className="break-words">
                {isWorkshopOnly ? (
                  <>
                    {inspection?.reference ? `Ref ${inspection.reference} • ` : ""}
                    {inspection?.customer_name || inspection?.customer_email || "Walk-in customer"}
                  </>
                ) : (
                  <>
                    #{order.tracking_number} • {(order.sender as any)?.name} → {(order.receiver as any)?.name}
                  </>
                )}
              </CardDescription>
              {(order as any).booking_customer_name && (
                <div className="mt-1 flex min-w-0 flex-wrap items-center gap-1.5">
                  <span className="text-xs text-muted-foreground break-words">
                    Account: <span className="font-medium">{(order as any).booking_customer_name}</span>
                  </span>
                  {!isWorkshopOnly && (order as any).shopify_order_id && (
                    <Badge variant="done">
                      Shopify
                    </Badge>
                  )}
                  {!isWorkshopOnly && !(order as any).shopify_order_id && (order as any).created_via_api && (
                    <Badge variant="secondary">API</Badge>
                  )}
                </div>
              )}
              <div className="mt-2 flex min-w-0 flex-wrap items-center gap-2">
                {!isWorkshopOnly && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="flex items-center gap-1"
                    onClick={() => navigate(canManageInspections ? `/orders/${order.id}` : `/customer-orders/${order.id}`)}
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    View order
                  </Button>
                )}
                {canMessageCustomers && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="flex items-center gap-1"
                    onClick={() => {
                      const contact = (kind: "sender" | "receiver"): MessageRecipientOption[] => {
                        const c = (order as any)[kind];
                        return c?.name || c?.phone || c?.email
                          ? [{ kind, name: c.name || "", phone: c.phone || null, email: c.email || null, detailsKnown: true }]
                          : [];
                      };
                      const recipients: MessageRecipientOption[] = isWorkshopOnly
                        ? [{ kind: "walkin", name: inspection?.customer_name || "", phone: inspection?.customer_phone || null, email: inspection?.customer_email || null, detailsKnown: true }]
                        : [
                            ...contact("receiver"),
                            ...contact("sender"),
                            ...((order as any).booking_customer_name
                              ? [{ kind: "customer" as const, name: (order as any).booking_customer_name, detailsKnown: false }]
                              : []),
                          ];
                      setMessageDialog({
                        inspectionId: inspection?.id ?? null,
                        orderId: isWorkshopOnly ? null : order.id,
                        bikeLabel: isWorkshopOnly
                          ? `${order.bike_brand || ""} ${order.bike_model || ""}`.trim() || inspection?.reference || "Workshop bike"
                          : `${`${order.bike_brand || ""} ${order.bike_model || ""}`.trim() || "Bike"} · #${order.tracking_number}`,
                        recipients,
                      });
                    }}
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    Message customer
                    {(() => {
                      const n = unreadReplies?.get(isWorkshopOnly ? inspection?.id : order.id) || 0;
                      return n > 0 ? <Badge className="ml-1 px-1.5 py-0">{n === 1 ? "New reply" : `${n} new replies`}</Badge> : null;
                    })()}
                  </Button>
                )}
                {!canManageInspections && isOwner && customerReportUrl && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="flex items-center gap-1"
                    onClick={() => window.open(customerReportUrl, "_blank", "noopener")}
                  >
                    <FileText className="h-3.5 w-3.5" />
                    View inspection report (PDF)
                  </Button>
                )}
              </div>




              {!isWorkshopOnly && order.customer_order_number && (
                <p className="text-xs text-muted-foreground mt-1 break-words">
                  Order #: <span className="font-medium">{order.customer_order_number}</span>
                </p>
              )}
              {isWorkshopOnly && (inspection?.customer_email || inspection?.customer_phone) && (
                <p className="text-xs text-muted-foreground mt-1 break-words">
                  {[inspection?.customer_email, inspection?.customer_phone].filter(Boolean).join(" • ")}
                </p>
              )}
              {/* Order status and storage location badges */}
              <div className="flex min-w-0 flex-wrap gap-2 mt-2">
                {!isWorkshopOnly && <StatusBadge status={order.status} />}
                {inspection?.identity_matches === false && !inspection?.identity_reviewed_at && (
                  <Badge
                    variant="destructive"
                    className="flex items-center gap-1"
                    title={`Booked: ${order.bike_brand || "—"} ${order.bike_model || "—"} · Found: ${inspection?.actual_bike_brand || "—"} ${inspection?.actual_bike_model || "—"}${inspection?.actual_frame_size ? ` / ${inspection.actual_frame_size}` : ""}${inspection?.identity_notes ? ` · ${inspection.identity_notes}` : ""}`}
                  >
                    <AlertTriangle className="h-3 w-3" />
                    Details mismatch
                    {isAdmin && (
                      <button
                        type="button"
                        className="ml-1 underline"
                        onClick={() => identityReviewMutation.mutate(inspection.id)}
                        disabled={identityReviewMutation.isPending}
                      >
                        Reviewed
                      </button>
                    )}
                  </Badge>
                )}

                {storageLocations.length > 0 && (
                  <>
                    {storageLocations.map((location: any, idx: number) => (
                      <Badge
                        key={idx}
                        variant="outline"
                        onClick={canManageInspections ? () => setStorageDialogOrder(order) : undefined}
                        className={`flex items-center gap-1 ${canManageInspections ? "cursor-pointer hover:bg-accent" : ""}`}
                        title={canManageInspections ? "Change storage location" : undefined}
                      >
                        <MapPin className="h-3 w-3" />
                        {location.bay}{location.position}
                        {canManageInspections && <Pencil className="h-3 w-3 opacity-60" />}
                      </Badge>
                    ))}
                  </>
                )}

                {(() => {
                  const hasAllocation = Array.isArray(order.storage_locations)
                    ? order.storage_locations.length > 0
                    : !!order.storage_locations;
                  if (hasAllocation || !isInspectionOrderCollected(order) || order.order_delivered === true) return null;
                  const driver = getDriverAssignment(
                    {
                      trackingEvents: order.tracking_events,
                      shipdayPickupId: order.shipday_pickup_id,
                      shipdayDeliveryId: order.shipday_delivery_id,
                    } as any,
                    'pickup'
                  );
                  if (!driver) return null;
                  return (
                    <Badge variant="outline" className="flex items-center gap-1">
                      <Truck className="h-3 w-3" />
                      In {driver}'s van
                    </Badge>
                  );
                })()}
                {canManageInspections && (() => {
                  const inWorkshop = bikeWorkshopTime(order, getInspectionCollectedAt(order));
                  if (inWorkshop) {
                    return (
                      <Badge variant="outline" className="flex max-w-full items-center gap-1 whitespace-normal" title={`Since ${formatWorkshopDateTime(inWorkshop.since)}`}>
                        <Clock className="h-3 w-3 shrink-0" />
                        {inWorkshop.label}
                      </Badge>
                    );
                  }
                  if (isWorkshopOnly || getInspectionCollectedAt(order)) return null;
                  return (
                    <Badge variant="outline" className="flex max-w-full items-center gap-1 whitespace-normal">
                      <Clock className="h-3 w-3 shrink-0" />
                      {`Awaiting collection · created ${formatDistanceToNowStrict(new Date(order.created_at))} ago`}
                    </Badge>
                  );
                })()}
                {canManageInspections && inspection?.id && (
                  <div className="flex min-w-0 w-full flex-col gap-1 sm:w-auto sm:flex-row sm:items-center">
                    <Badge variant={inspection.bike_type ? "secondary" : "outline"} className="flex min-w-0 max-w-full items-center gap-1 self-start">
                      <Wrench className="h-3 w-3 shrink-0" />
                      <span className="min-w-0 truncate">{inspection.bike_type || "No bike category"}</span>
                    </Badge>
                    <div className="w-full min-w-0 sm:w-[180px]">
                      <BikeCategoryPicker
                        value={inspection.bike_type ?? null}
                        onChange={(v) => updateBikeTypeMutation.mutate({ inspectionId: inspection.id, bikeType: v })}
                        placeholder={inspection.bike_type ? "Change…" : "Set category…"}
                        buttonClassName="h-6 text-[11px]"
                      />
                    </div>
                    <Input
                      key={`${inspection.id}-${inspection.actual_frame_size ?? ""}`}
                      defaultValue={inspection.actual_frame_size ?? ""}
                      placeholder={order.frame_size ? `Size (booked ${order.frame_size})` : "Bike size…"}
                      aria-label="Bike size"
                      maxLength={30}
                      className="h-6 w-full text-[11px] sm:w-[140px]"
                      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
                      onBlur={(e) => {
                        const v = e.target.value.trim();
                        if (v === (inspection.actual_frame_size ?? "")) return;
                        updateFrameSizeMutation.mutate({ inspectionId: inspection.id, frameSize: v });
                      }}
                    />
                    {inspection.customer_size_response ? (
                      <Badge
                        variant={inspection.customer_size_response === "matches" ? "secondary" : "destructive"}
                        className="max-w-full self-start"
                        title={inspection.customer_size_note || undefined}
                      >
                        <span className="min-w-0 truncate">
                          {inspection.customer_size_response === "matches"
                            ? "Customer confirmed size"
                            : `Customer says size is wrong${inspection.customer_size_note ? `: ${inspection.customer_size_note}` : ""}`}
                        </span>
                      </Badge>
                    ) : !inspection.frame_size && inspection.actual_frame_size && inspection.released_to_customer_at ? (
                      <Badge variant="outline" className="self-start">Size awaiting customer check</Badge>
                    ) : null}
                  </div>
                )}
                {canManageInspections && (
                  (inspection as any)?.external_inspection_id ? (
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <Badge variant="secondary" className="flex items-center gap-1">
                        <Wrench className="h-3 w-3" />
                        InspectaBike linked
                      </Badge>
                      {(inspection as any)?.external_report_url && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-6 text-[11px]"
                          onClick={() => window.open(toPublicFileUrl((inspection as any).external_report_url), "_blank", "noopener")}
                        >
                          <ExternalLink className="mr-1 h-3 w-3" /> View report
                        </Button>
                      )}
                    </div>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-6 text-[11px]"
                      disabled={sendToInspectaBikeMutation.isPending && sendingInspectaBikeOrderId === order.id}
                      onClick={() => sendToInspectaBikeMutation.mutate({ orderId: order.id })}
                    >
                      {sendToInspectaBikeMutation.isPending && sendingInspectaBikeOrderId === order.id ? (
                        <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                      ) : (
                        <Send className="mr-1 h-3 w-3" />
                      )}
                      Send to InspectaBike
                    </Button>
                  )
                )}
              </div>


              </div>
            </div>

            <div className="flex w-full min-w-0 flex-col items-start gap-2 sm:w-auto sm:items-end">
              <Badge variant={badgeConfig.variant} className="max-w-full whitespace-normal text-left sm:whitespace-nowrap sm:text-center">
                {badgeConfig.label}
              </Badge>
              {canManageInspections && (
                <StageHistory
                  entries={(inspection as any)?.inspection_stage_history}
                  labelFor={(status) => getInspectionBadge(status).label}
                />
              )}
              {canSeeBikeTimes && (
                <div className="flex max-w-full flex-wrap gap-1 sm:justify-end">
                  {standardJobs(inspection?.status).map((job) => (
                    <Badge key={job.name} variant="outline" className="whitespace-normal font-normal">
                      {job.done && <CheckCircle className="mr-1 h-3 w-3 shrink-0" />}
                      {`${job.name}: ${formatRepairMinutes(job.minutes)}`}
                    </Badge>
                  ))}
                </div>
              )}
              {canSeeBikeTimes && (
                <Badge variant="outline" className="max-w-full whitespace-normal">
                  <Clock className="mr-1 h-3 w-3 shrink-0" />
                  {`Total time: ${timeReady || !inspection?.status || inspection.status === "pending" ? timeLabel(bikeRepairTime(orderIssues, inspection?.status, minutesByRepair, repairHourlyRate)) : "—"}`}
                </Badge>
              )}
              {canManageInspections && (() => {
                const od = getWorkshopOverdue(order, overdueLimits);
                if (!od?.overdue) return null;
                return (
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="destructive" title={STAGE_LABELS[od.stage]}>
                      Overdue · {od.workingDays} working day{od.workingDays === 1 ? "" : "s"}
                    </Badge>
                    {!order.workshop_only && (
                      <Button size="sm" variant="outline" className="h-7" disabled={chaseMutation.isPending}
                        onClick={() => chaseMutation.mutate(order.id)}>
                        Chase mechanic
                      </Button>
                    )}
                  </div>
                );
              })()}
              {isAdmin && inspection?.id && (
                <Select
                  value={inspection.status}
                  onValueChange={(value) => {
                    if (value === inspection.status) return;
                    notify.confirm({
                      title: `Change inspection status to "${value}"?`,
                      description: "Manual override — will not send emails or update related flags.",
                      confirmLabel: "Change status",
                      onConfirm: () => adminSetStatusMutation.mutate({ inspectionId: inspection.id, status: value as InspectionStatus }),
                    });
                  }}
                >
                  <SelectTrigger className="h-8 w-full min-w-0 text-xs sm:w-[180px]">
                    <SelectValue placeholder="Change status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pending">Pending</SelectItem>
                    <SelectItem value="awaiting_pricing">Awaiting Pricing</SelectItem>
                    <SelectItem value="issues_found">Issues Found</SelectItem>
                    <SelectItem value="repairs_declined">Repairs Declined</SelectItem>
                    <SelectItem value="pending_receiver_approval">Pending Receiver Approval</SelectItem>
                    <SelectItem value="awaiting_parts">Awaiting Parts</SelectItem>
                    <SelectItem value="awaiting_repair">Awaiting Repair</SelectItem>
                    <SelectItem value="cleaning">Cleaning</SelectItem>
                    <SelectItem value="inspected">Inspected</SelectItem>
                    <SelectItem value="repaired">Repaired</SelectItem>
                    <SelectItem value="ship_as_is">Ship As-Is</SelectItem>
                  </SelectContent>
                </Select>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Cleaning tasks (shown pre-repaired-final for every bike) */}
          {inspection && inspection.service_decision === 'accepted' && inspection.status !== "repaired" && inspection.status !== "ship_as_is" && inspection.status !== "inspected" && (
            <div className="rounded-md border p-3 bg-muted/30 space-y-2">
              <p className="text-sm font-medium">Cleaning</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {([
                  { key: 'frame' as const, label: 'Clean frame', at: inspection.frame_cleaned_at, by: inspection.frame_cleaned_by_name },
                  { key: 'drivetrain' as const, label: 'Degrease drivetrain', at: inspection.drivetrain_degreased_at, by: inspection.drivetrain_degreased_by_name },
                ]).map((t) => {
                  const done = !!t.at;
                  const canToggle = isAdmin || isMechanic;
                  return (
                    <div key={t.key} className="flex items-center justify-between gap-2 rounded border bg-background p-2">
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{t.label}</p>
                        {done && (
                          <p className="text-[11px] text-muted-foreground truncate">
                            ✓ {t.by || 'Done'} · {new Date(t.at!).toLocaleString()}
                          </p>
                        )}
                      </div>
                      {canToggle ? (
                        <Button
                          size="sm"
                          variant={done ? "outline" : "default"}
                          onClick={() => cleaningMutation.mutate({ inspectionId: inspection.id, task: t.key, done: !done })}
                          disabled={cleaningMutation.isPending}
                          className="shrink-0"
                        >
                          {done ? 'Undo' : 'Mark done'}
                        </Button>
                      ) : (
                        <Badge variant={done ? "secondary" : "outline"} className="shrink-0">
                          {done ? 'Done' : 'Pending'}
                        </Badge>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}


          {/* Issues Section */}
          {orderIssues.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="done">
                Approved: {approvedCount}
              </Badge>
              <Badge variant="destructive">
                Declined: {declinedCount}
              </Badge>
              {customerApprovedCount > 0 && (
                <Badge variant="inspection">
                  Customer approved: {customerApprovedCount}
                </Badge>
              )}
              {receiverApprovedCount > 0 && (
                <Badge variant="inspection">
                  Receiver approved: {receiverApprovedCount}
                </Badge>
              )}
              <Badge variant="outline">
                Total parts: £{totalPartsCost.toFixed(2)}
              </Badge>
              <Badge variant="outline">
                Total labour: £{totalLabourCost.toFixed(2)}
              </Badge>
              <Badge variant="outline" className="font-semibold">
                Total repairs: £{totalQuotedCost.toFixed(2)}
              </Badge>
              {isAdmin && (
                <Badge variant="outline">
                  Approved: £{totalRepairCost.toFixed(2)}
                </Badge>
              )}
            </div>
          )}

          {/* Offer declined repairs to the account, sender or receiver */}
          {canManageInspections && offerableIssues.length > 0 && (
            <div className="min-w-0 rounded-md border border-l-4 border-l-status-inspection bg-card p-3">
              <p className="text-sm font-medium break-words">
                The customer has approved {approvedCount} repair(s) but has not approved{" "}
                {offerableIssues.length} — worth £{offerableTotal.toFixed(2)}.
              </p>
              <p className="text-xs text-muted-foreground mt-1 break-words">
                Offer this work to someone else — anything they approve is billed to them.
                {lastOfferedAt && ` Last offered ${new Date(lastOfferedAt).toLocaleString()}.`}
              </p>
              <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
                <Select
                  value={offerRecipients[order.id] || "receiver"}
                  onValueChange={(v) =>
                    setOfferRecipients((prev) => ({
                      ...prev,
                      [order.id]: v as "customer" | "sender" | "receiver",
                    }))
                  }
                >
                  <SelectTrigger className="h-9 w-full sm:w-[240px]">
                    <SelectValue placeholder="Who should we ask?" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem
                      value="customer"
                      disabled={!(order as any).booking_customer_email}
                    >
                      Ask the account that booked it
                    </SelectItem>
                    <SelectItem value="sender" disabled={!(order.sender as any)?.email}>
                      Ask the sender
                    </SelectItem>
                    <SelectItem value="receiver" disabled={!(order.receiver as any)?.email}>
                      Ask the buyer (receiver)
                    </SelectItem>
                  </SelectContent>
                </Select>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    offerToReceiverMutation.mutate({
                      orderId: order.id,
                      recipient: offerRecipients[order.id] || "receiver",
                    })
                  }
                  disabled={offerToReceiverMutation.isPending}
                >
                  {offerToReceiverMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-1" />
                  ) : (
                    <Send className="h-4 w-4 mr-1" />
                  )}
                  {lastOfferedAt ? "Re-send this offer" : "Send this offer"}
                </Button>
                {lastOfferedAt && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={async () => {
                      const link = `${getPublicAppUrl()}/repair-offer/${order.id}`;
                      try {
                        await navigator.clipboard.writeText(link);
                        toast.success("Buyer link copied");
                      } catch {
                        setManualApprovalLink(link);
                      }
                    }}
                  >
                    <Copy className="h-4 w-4 mr-1" />
                    Copy buyer link
                  </Button>
                )}
              </div>
              {lastOfferedAt && (
                <p className="mt-2 text-xs text-muted-foreground break-all">
                  Buyer link: {`${getPublicAppUrl()}/repair-offer/${order.id}`}
                </p>
              )}
            </div>
          )}

          {/* Issues Section */}
          {orderIssues.length > 0 && (
            <div className="space-y-3">
              {orderIssues.map((issue: InspectionIssue) => (
                <div
                  key={issue.id}
                  className={`min-w-0 overflow-hidden rounded-md border-l-4 bg-muted/50 p-3 ${
                    issue.status === "resolved" || issue.status === "approved" || issue.status === "repaired"
                      ? "border-status-done"
                      : issue.status === "declined"
                      ? "border-destructive"
                      : "border-status-waiting"
                  }`}
                >
                  <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-sm flex min-w-0 items-start gap-1 break-words">
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                        {issue.issue_description}
                      </p>
                      {issue.estimated_cost != null && (
                        <p className="text-sm text-muted-foreground mt-1 break-words">
                          {isAwaitingPricing ? "Quoted price:" : "Estimated Cost:"} <span className="font-medium">£{Number(issue.estimated_cost).toFixed(2)}</span>
                          {(issue.parts_cost != null || issue.labour_cost != null) && (
                            <span className="text-xs sm:ml-1">
                              (Parts £{Number(issue.parts_cost || 0).toFixed(2)} + Labour £{Number(issue.labour_cost || 0).toFixed(2)})
                            </span>
                          )}
                        </p>
                      )}
                      {canManageInspections && (
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                          <Clock className="h-3 w-3 shrink-0" />
                          <span>{!timeReady ? "Time: —" : (() => {
                            const minutes = repairMinutes(issue, minutesByRepair, repairHourlyRate);
                            return minutes == null ? "Time not estimated" : `Repair time: ${formatRepairMinutes(minutes)}`;
                          })()}</span>
                          {repairWorkshopTime(issue) && <span>· {repairWorkshopTime(issue)}</span>}
                        </div>
                      )}
                      {canManageInspections && (issue as any).repair_id && (
                        <p className="text-[10px] text-muted-foreground mt-0.5">
                          From catalogue · {(issue as any).repair_id}
                        </p>
                      )}
                      {canManageInspections && (issue as any).external_fault_id && (
                        <p className="text-[10px] text-muted-foreground mt-0.5">
                          Synced from InspectaBike
                        </p>
                      )}


                      {/* Part info — mechanic/admin only */}
                      {canManageInspections && (issue.part_name || issue.part_spec || issue.part_number) && (
                        <div className="mt-1 text-xs text-muted-foreground space-y-0.5">
                          {issue.part_name && <p>Part: <span className="font-medium text-foreground">{issue.part_name}</span></p>}
                          {(issue as any).inventory_item_id && <p>{(issue as any).inventory_state === 'consumed' ? 'Taken from stock' : (issue as any).inventory_state === 'reserved' ? 'From stock — held for this bike' : 'From stock — not held'}</p>}
                          <IssueSupplierNote issueId={issue.id} issueIds={orderIssues.map((i: InspectionIssue) => i.id)} />
                          {issue.part_spec && <p>Spec: <span className="font-medium text-foreground">{issue.part_spec}</span></p>}
                          {issue.part_number && <p>Part #: <span className="font-medium text-foreground">{issue.part_number}</span></p>}
                        </div>
                      )}
                      <p className="text-xs text-muted-foreground mt-1">
                        Reported by {issue.requested_by_name}
                      </p>
                      <IssuePhotos
                        issueId={issue.id}
                        inspectionId={inspection?.id}
                        issueLabel={issue.issue_description || "Issue"}
                        photos={(issue as any).inspection_issue_photos}
                        canEdit={canEditIssuePhotos}
                        uploadedByName={userProfile?.name || user?.email || null}
                        onChanged={() => queryClient.invalidateQueries({ queryKey: ["bicycle-inspections"] })}
                      />
                    </div>
                    <Badge variant={getIssueBadgeVariant(issue.status)} className="self-start shrink-0">
                      {issue.status}
                    </Badge>
                  </div>

                  {/* Admin default: read-only with edit toggle */}
                  {isAdmin && !adminEditingIssueIds.has(issue.id) && (
                    <div className="mt-3">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setAdminEditingIssueIds(prev => new Set(prev).add(issue.id))}
                      >
                        <Pencil className="h-4 w-4 mr-1" /> Edit
                      </Button>
                    </div>
                  )}

                  {/* Admin edit mode: status override */}
                  {isAdmin && adminEditingIssueIds.has(issue.id) && (issue.status === "pending" || issue.status === "approved" || issue.status === "declined") && (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <span className="text-xs text-muted-foreground">Admin override:</span>
                      {(["approved", "declined", "pending"] as const).map((target) => (
                        <Button
                          key={target}
                          size="sm"
                          variant={issue.status === target ? "default" : "outline"}
                          disabled={issue.status === target || overrideIssueStatusMutation.isPending}
                          onClick={() => overrideIssueStatusMutation.mutate({ issueId: issue.id, status: target })}
                        >
                          {target === "approved" && <CheckCircle className="h-4 w-4 mr-1" />}
                          {target === "declined" && <XCircle className="h-4 w-4 mr-1" />}
                          {target === "pending" && <RotateCcw className="h-4 w-4 mr-1" />}
                          {target === "approved" ? "Approve" : target === "declined" ? "Decline" : "Reset to pending"}
                        </Button>
                      ))}
                    </div>
                  )}

                  {/* Edit/delete — admins only when in admin edit mode, mechanics during pricing */}
                  {((isAdmin && adminEditingIssueIds.has(issue.id)) || (!isAdmin && canManageInspections && isAwaitingPricing)) && editingIssueId !== issue.id && (
                    <div className="mt-3 space-y-2">
                      {(() => {
                        const current = priceInputs[issue.id] ?? {
                          parts: issue.parts_cost != null ? String(issue.parts_cost) : "",
                          labour: issue.labour_cost != null ? String(issue.labour_cost) : "",
                        };
                        const partsNum = parseFloat(current.parts);
                        const labourNum = parseFloat(current.labour);
                        const total = (isFinite(partsNum) ? partsNum : 0) + (isFinite(labourNum) ? labourNum : 0);
                        return (
                          <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end">
                            <div className="min-w-0 flex-1 sm:min-w-[100px]">
                              <Label className="text-xs">Parts (£)</Label>
                              <Input
                                type="number"
                                step="0.01"
                                placeholder="0.00"
                                value={current.parts}
                                onChange={(e) => setPriceInputs(prev => ({ ...prev, [issue.id]: { ...current, parts: e.target.value } }))}
                                className="text-sm"
                              />
                            </div>
                            <div className="min-w-0 flex-1 sm:min-w-[100px]">
                              <Label className="text-xs">Labour (£)</Label>
                              <Input
                                type="number"
                                step="0.01"
                                placeholder="0.00"
                                value={current.labour}
                                onChange={(e) => setPriceInputs(prev => ({ ...prev, [issue.id]: { ...current, labour: e.target.value } }))}
                                className="text-sm"
                              />
                            </div>
                            <div className="text-xs text-muted-foreground sm:pb-2">
                              Total: <span className="font-medium text-foreground">£{total.toFixed(2)}</span>
                            </div>
                            <Button
                              size="sm"
                              onClick={() => {
                                const parts = current.parts.trim() === "" ? 0 : parseFloat(current.parts);
                                const labour = current.labour.trim() === "" ? 0 : parseFloat(current.labour);
                                if (!isFinite(parts) || parts < 0 || !isFinite(labour) || labour < 0) {
                                  toast.error("Enter valid parts and labour prices");
                                  return;
                                }
                                setPriceMutation.mutate({ issueId: issue.id, partsCost: parts, labourCost: labour });
                              }}
                              disabled={setPriceMutation.isPending}
                            >
                              <PoundSterling className="h-4 w-4 mr-1" /> Save
                            </Button>
                          </div>
                        );
                      })()}
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setEditingIssueId(issue.id);
                            setEditIssueDraft({
                              description: issue.issue_description || "",
                              partsCost: issue.parts_cost != null ? String(issue.parts_cost) : "",
                              labourCost: issue.labour_cost != null ? String(issue.labour_cost) : "",
                              partName: issue.part_name || "",
                              partSpec: issue.part_spec || "",
                              partNumber: issue.part_number || "",
                              partsInStock: !!(issue as any).parts_in_stock,
                              repairId: (issue as any).repair_id ?? null,
                              inventoryItemId: (issue as any).inventory_item_id ?? null,
                              inventoryQty: Number((issue as any).inventory_qty) || 1,
                            });
                          }}
                        >
                          <Pencil className="h-4 w-4 mr-1" /> Edit
                        </Button>
                        {isAdmin && (
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button size="sm" variant="outline" className="text-destructive hover:text-destructive">
                                <Trash2 className="h-4 w-4 mr-1" /> Remove
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>Remove this issue?</AlertDialogTitle>
                                <AlertDialogDescription>
                                  This permanently deletes the issue from the inspection. This cannot be undone.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Cancel</AlertDialogCancel>
                                <AlertDialogAction
                                  onClick={() => deleteIssueMutation.mutate(issue.id)}
                                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                                >
                                  Remove
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        )}
                        {isAdmin && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setAdminEditingIssueIds(prev => {
                                const next = new Set(prev);
                                next.delete(issue.id);
                                return next;
                              });
                              setPriceInputs(prev => {
                                const next = { ...prev };
                                delete next[issue.id];
                                return next;
                              });
                            }}
                          >
                            Cancel
                          </Button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Edit form — mechanics during pricing, admins at any stage */}
                  {(isAdmin || (canManageInspections && isAwaitingPricing)) && editingIssueId === issue.id && (
                    <div className="mt-3 space-y-2 p-3 rounded-md border bg-background min-w-0 overflow-hidden">
                      <div>
                        <Label className="text-xs">Repair (from catalogue)</Label>
                        <RepairPicker
                          bikeType={inspection?.bike_type ?? null}
                          value={editIssueDraft.repairId}
                          onSelect={(sel) => {
                            setEditIssueDraft(prev => ({
                              ...prev,
                              repairId: sel.repair_id,
                              labourCost: sel.labour_price_gbp.toFixed(2),
                              description: prev.description.trim() ? prev.description : sel.repair_name,
                            }));
                          }}
                        />
                      </div>
                      <div>
                        <Label className="text-xs">Description</Label>
                        <Textarea
                          value={editIssueDraft.description}
                          onChange={(e) => setEditIssueDraft(prev => ({ ...prev, description: e.target.value }))}
                          className="text-sm"
                          rows={2}
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 min-w-0">
                        <div className="min-w-0">
                          <Label className="text-xs">Parts (£)</Label>
                          <Input
                            type="number"
                            step="0.01"
                            placeholder="0.00"
                            value={editIssueDraft.partsCost}
                            onChange={(e) => setEditIssueDraft(prev => ({ ...prev, partsCost: e.target.value }))}
                            className="text-sm"
                          />
                        </div>
                        <div className="min-w-0">
                          <Label className="text-xs">Labour (£)</Label>
                          <Input
                            type="number"
                            step="0.01"
                            placeholder="0.00"
                            value={editIssueDraft.labourCost}
                            onChange={(e) => setEditIssueDraft(prev => ({ ...prev, labourCost: e.target.value }))}
                            className="text-sm"
                          />
                        </div>
                      </div>
                      {(issue as any).inventory_state !== 'consumed' && (
                        <StockPartPicker idPrefix={`edit-${issue.id}`} itemId={editIssueDraft.inventoryItemId ?? null} qty={editIssueDraft.inventoryQty ?? 1}
                          heldByThis={(issue as any).inventory_state === 'reserved' ? { itemId: (issue as any).inventory_item_id, qty: Number((issue as any).inventory_qty) || 0 } : undefined}
                          onChange={(item, qty) => setEditIssueDraft(prev => ({ ...prev, ...stockPartPatch(item, qty) }))} />
                      )}
                      {(issue as any).inventory_state !== 'consumed' && (
                        <SupplierPartSearch idPrefix={`edit-${issue.id}`} issueId={issue.id} value={editIssueDraft.supplierPart}
                          onChange={(c) => setEditIssueDraft(prev => ({ ...prev, ...supplierPartPatch(c) }))} />
                      )}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 min-w-0">
                        <div className="min-w-0">
                          <Label className="text-xs">Part name</Label>
                          <Input value={editIssueDraft.partName} onChange={(e) => setEditIssueDraft(prev => ({ ...prev, partName: e.target.value }))} className="text-sm" />
                        </div>
                        <div className="min-w-0">
                          <Label className="text-xs">Spec</Label>
                          <Input value={editIssueDraft.partSpec} onChange={(e) => setEditIssueDraft(prev => ({ ...prev, partSpec: e.target.value }))} className="text-sm" />
                        </div>
                        <div className="min-w-0">
                          <Label className="text-xs">Part #</Label>
                          <Input value={editIssueDraft.partNumber} onChange={(e) => setEditIssueDraft(prev => ({ ...prev, partNumber: e.target.value }))} className="text-sm" />
                        </div>
                       </div>
                       <div className="flex items-center gap-2">
                         <Checkbox
                           id={`edit-in-stock-${issue.id}`}
                           checked={editIssueDraft.partsInStock}
                           onCheckedChange={(checked) => setEditIssueDraft(prev => ({ ...prev, partsInStock: !!checked }))}
                         />
                         <Label htmlFor={`edit-in-stock-${issue.id}`} className="text-xs cursor-pointer">
                           Part already in stock (no ordering needed)
                         </Label>
                       </div>
                      <div className="flex flex-col gap-2 pt-1 sm:flex-row">
                        <Button
                          size="sm"
                          onClick={() => {
                            if (!editIssueDraft.description.trim()) {
                              toast.error("Description is required");
                              return;
                            }
                            const partsStr = editIssueDraft.partsCost.trim();
                            const labourStr = editIssueDraft.labourCost.trim();
                            const partsVal = partsStr === "" ? null : parseFloat(partsStr);
                            const labourVal = labourStr === "" ? null : parseFloat(labourStr);
                            if (partsVal != null && (!isFinite(partsVal) || partsVal < 0)) {
                              toast.error("Enter a valid parts cost");
                              return;
                            }
                            if (labourVal != null && (!isFinite(labourVal) || labourVal < 0)) {
                              toast.error("Enter a valid labour cost");
                              return;
                            }
                            updateIssueMutation.mutate({
                              issueId: issue.id,
                              fields: {
                                issue_description: editIssueDraft.description.trim(),
                                parts_cost: partsVal,
                                labour_cost: labourVal,
                                part_name: editIssueDraft.partName.trim() || null,
                                part_spec: editIssueDraft.partSpec.trim() || null,
                                 part_number: editIssueDraft.partNumber.trim() || null,
                                 parts_in_stock: editIssueDraft.partsInStock,
                                 repair_id: editIssueDraft.repairId,
                                 inventory_item_id: editIssueDraft.inventoryItemId ?? null,
                                 inventory_qty: editIssueDraft.inventoryItemId ? (editIssueDraft.inventoryQty ?? 1) : null,
                              },
                              supplierPart: editIssueDraft.supplierPart,

                            });
                          }}
                          disabled={updateIssueMutation.isPending}
                        >
                          <Save className="h-4 w-4 mr-1" /> Save changes
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setEditingIssueId(null)}>
                          Cancel
                        </Button>
                      </div>
                    </div>
                  )}


                  {/* Parts ordered + arrived toggles (awaiting_parts stage, approved issues) */}
                  {(isAdmin || isMechanic) && isAwaitingParts && (issue.status === "approved") && (
                     <div className="mt-3 flex min-w-0 flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                       <div className="flex min-w-0 items-center gap-2">
                         <Checkbox
                           id={`in-stock-${issue.id}`}
                           checked={!!(issue as any).parts_in_stock}
                           onCheckedChange={(checked) =>
                             togglePartsInStockMutation.mutate({ issueId: issue.id, inStock: !!checked })
                           }
                         />
                         <Label htmlFor={`in-stock-${issue.id}`} className="text-sm cursor-pointer flex min-w-0 flex-wrap items-center gap-1">
                           <PackageCheck className="h-4 w-4 shrink-0" />
                           In stock
                           {(issue as any).parts_in_stock && ((issue as any).parts_in_stock_by_name || (issue as any).parts_in_stock_at) && (
                             <span className="text-xs text-muted-foreground ml-2">
                               {actionStamp((issue as any).parts_in_stock_by_name, (issue as any).parts_in_stock_at)}
                             </span>
                           )}
                         </Label>
                       </div>
                       <div className="flex min-w-0 items-center gap-2">
                        <Checkbox
                          id={`ordered-${issue.id}`}
                          checked={!!issue.parts_ordered}
                          onCheckedChange={(checked) =>
                            togglePartsOrderedMutation.mutate({ issueId: issue.id, ordered: !!checked })
                          }
                        />
                        <Label htmlFor={`ordered-${issue.id}`} className="text-sm cursor-pointer flex min-w-0 flex-wrap items-center gap-1">
                          <PackageCheck className="h-4 w-4 shrink-0" />
                          Parts ordered
                          {issue.parts_ordered && (issue.parts_ordered_by_name || issue.parts_ordered_at) && (
                            <span className="text-xs text-muted-foreground ml-2">
                              {actionStamp(issue.parts_ordered_by_name, issue.parts_ordered_at)}
                            </span>
                          )}
                        </Label>
                      </div>
                      <div className="flex min-w-0 items-center gap-2">
                        <Checkbox
                          id={`parts-${issue.id}`}
                          checked={!!issue.parts_arrived}
                          disabled={!issue.parts_ordered}
                          onCheckedChange={(checked) =>
                            togglePartsArrivedMutation.mutate({ issueId: issue.id, arrived: !!checked })
                          }
                        />
                        <Label
                          htmlFor={`parts-${issue.id}`}
                          className={`text-sm flex min-w-0 flex-wrap items-center gap-1 ${issue.parts_ordered ? "cursor-pointer" : "cursor-not-allowed opacity-60"}`}
                        >
                          <PackageCheck className="h-4 w-4 shrink-0" />
                          Parts arrived
                          {issue.parts_arrived && (issue.parts_arrived_by_name || issue.parts_arrived_at) && (
                            <span className="text-xs text-muted-foreground ml-2">
                              {actionStamp(issue.parts_arrived_by_name, issue.parts_arrived_at)}
                            </span>
                          )}
                        </Label>
                      </div>
                    </div>
                  )}

                  {/* Parts dates stay visible after the bike leaves Awaiting Parts */}
                  {(isAdmin || isMechanic) && !(isAwaitingParts && issue.status === "approved") && (() => {
                    const stamps = [
                      (issue as any).parts_in_stock && (issue as any).parts_in_stock_at ? `In stock ${actionStamp((issue as any).parts_in_stock_by_name, (issue as any).parts_in_stock_at)}` : null,
                      issue.parts_ordered && issue.parts_ordered_at ? `Parts ordered ${actionStamp(issue.parts_ordered_by_name, issue.parts_ordered_at)}` : null,
                      issue.parts_arrived && issue.parts_arrived_at ? `Parts arrived ${actionStamp(issue.parts_arrived_by_name, issue.parts_arrived_at)}` : null,
                    ].filter(Boolean) as string[];
                    if (stamps.length === 0) return null;
                    return (
                      <div className="mt-2 flex min-w-0 flex-col gap-1 text-xs text-muted-foreground sm:flex-row sm:flex-wrap sm:gap-x-4">
                        {stamps.map((stamp) => (
                          <span key={stamp} className="flex min-w-0 items-center gap-1 break-words">
                            <PackageCheck className="h-3 w-3 shrink-0" />
                            {stamp}
                          </span>
                        ))}
                      </div>
                    );
                  })()}

                  {/* Customer Response Display */}
                  {issue.customer_response && (
                    <div className="mt-3 p-2 bg-background rounded border">
                      <p className="text-xs text-muted-foreground mb-1">Customer Response:</p>
                      <p className="text-sm">{issue.customer_response}</p>
                    </div>
                  )}

                  {/* Accept/Decline Buttons (for customers) */}
                  {!isAdmin && isOwner && issue.status === "pending" && (
                    <div className="mt-3 space-y-2">
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <Button
                          size="sm"
                          variant="outline"
                          className="border-green-500 text-green-600 hover:bg-green-50 dark:hover:bg-green-950"
                          onClick={() => acceptIssueMutation.mutate(issue.id)}
                          disabled={acceptIssueMutation.isPending}
                        >
                          {acceptIssueMutation.isPending ? (
                            <Loader2 className="h-4 w-4 animate-spin mr-1" />
                          ) : (
                            <CheckCircle className="h-4 w-4 mr-1" />
                          )}
                          Accept
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => declineIssueMutation.mutate({ 
                            issueId: issue.id, 
                            reason: customerResponses[issue.id] || undefined 
                          })}
                          disabled={declineIssueMutation.isPending}
                        >
                          {declineIssueMutation.isPending ? (
                            <Loader2 className="h-4 w-4 animate-spin mr-1" />
                          ) : (
                            <X className="h-4 w-4 mr-1" />
                          )}
                          Decline
                        </Button>
                      </div>
                      <Input
                        placeholder="Optional: Add notes..."
                        value={customerResponses[issue.id] || ""}
                        onChange={(e) =>
                          setCustomerResponses((prev) => ({
                            ...prev,
                            [issue.id]: e.target.value,
                          }))
                        }
                        className="text-sm"
                      />
                    </div>
                  )}

                  {/* Mark as Repaired Button — awaiting_repair, OR awaiting_parts once this issue's parts have arrived */}
                  {(isAdmin || isMechanic) && issue.status === "approved" && (
                    isAwaitingRepair ||
                    (isAwaitingParts && issue.parts_ordered && issue.parts_arrived)
                  ) && (
                    <div className="mt-3">
                      <Button
                        size="sm"
                        variant="outline"
                        className="border-green-500 text-green-600 hover:bg-green-50 dark:hover:bg-green-950"
                        onClick={() => markRepairedMutation.mutate(issue.id)}
                        disabled={markRepairedMutation.isPending}
                      >
                        {markRepairedMutation.isPending ? (
                          <Loader2 className="h-4 w-4 animate-spin mr-1" />
                        ) : (
                          <Wrench className="h-4 w-4 mr-1" />
                        )}
                        Mark as Repaired
                      </Button>
                    </div>
                  )}

                  {/* Resolve Button (admin/mechanic, for issues_found status) */}
                  {(isAdmin || isMechanic) && inspection?.status === "issues_found" && (issue.status === "approved" || issue.status === "declined") && (
                    <div className="mt-3">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => resolveIssueMutation.mutate(issue.id)}
                        disabled={resolveIssueMutation.isPending}
                      >
                        {resolveIssueMutation.isPending ? (
                          <Loader2 className="h-4 w-4 animate-spin mr-1" />
                        ) : (
                          <CheckCircle className="h-4 w-4 mr-1" />
                        )}
                        Mark Resolved
                      </Button>
                    </div>
                  )}

                  {/* Approved by the account that booked */}
                  {(() => {
                    const approval = customerApproval(issue as any);
                    if (!approval) return null;
                    return (
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <Badge variant="inspection" className="max-w-full whitespace-normal">
                          Approved by customer{approval.by === "staff" ? " (recorded by staff)" : ""}
                          {approval.at && (
                            <span className="ml-1 font-normal">
                              {new Date(approval.at).toLocaleString("en-GB", { timeZone: "Europe/London" })}
                            </span>
                          )}
                        </Badge>
                        {canUndoCustomerApproval(issue as any, getRoles(userProfile)) && (
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={`Undo approval for ${issue.issue_description || "this repair"}`}
                            onClick={() => undoCustomerApprovalMutation.mutate(issue.id)}
                            disabled={undoCustomerApprovalMutation.isPending}
                          >
                            {undoCustomerApprovalMutation.isPending && undoCustomerApprovalMutation.variables === issue.id ? (
                              <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                            ) : (
                              <RotateCcw className="h-4 w-4 mr-1" />
                            )}
                            Undo approval
                          </Button>
                        )}
                      </div>
                    );
                  })()}

                  {/* Receiver-funded repairs */}
                  {(issue as any).billing_party === "receiver" && (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                       <Badge className="bg-sky-100 text-sky-800 dark:bg-sky-900 dark:text-sky-200">
                        Approved by receiver
                        {(issue as any).receiver_approved_source === "staff" ? " (recorded by staff)" : ""}
                        {(issue as any).receiver_approved_at && (
                          <span className="ml-1 font-normal">
                            {new Date((issue as any).receiver_approved_at).toLocaleString()}
                          </span>
                        )}
                      </Badge>
                      {(issue as any).invoice_number && (issue as any).invoice_url && (
                        <Badge
                          className="cursor-pointer bg-green-100 text-green-800 hover:bg-green-200 dark:bg-green-900 dark:text-green-200"
                          onClick={() => window.open((issue as any).invoice_url, "_blank")}
                        >
                          Invoice #{(issue as any).invoice_number}
                        </Badge>
                      )}
                      {(issue as any).invoice_public_url && (
                        <Badge
                          variant="outline"
                          className="cursor-pointer"
                          onClick={() => window.open((issue as any).invoice_public_url, "_blank")}
                        >
                          Customer link
                        </Badge>
                      )}
                      {canManageInspections && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => undoReceiverApprovalMutation.mutate(issue.id)}
                          disabled={undoReceiverApprovalMutation.isPending}
                        >
                          <RotateCcw className="h-4 w-4 mr-1" />
                          Undo
                        </Button>
                      )}
                    </div>
                  )}

                  {/* Admin/mechanic: record that the receiver (not the customer) approved this repair */}
                  {canManageInspections && issue.status === "declined" && (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        className="border-sky-500 text-sky-700 hover:bg-sky-50 dark:text-sky-300 dark:hover:bg-sky-950"
                        onClick={() => receiverApproveMutation.mutate(issue.id)}
                        disabled={receiverApproveMutation.isPending}
                      >
                        {receiverApproveMutation.isPending ? (
                          <Loader2 className="h-4 w-4 animate-spin mr-1" />
                        ) : (
                          <CheckCircle className="h-4 w-4 mr-1" />
                        )}
                        Receiver approved — do this repair
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="border-green-500 text-green-700 hover:bg-green-50 dark:text-green-300 dark:hover:bg-green-950"
                        onClick={() => reinstateIssueMutation.mutate(issue.id)}
                        disabled={reinstateIssueMutation.isPending}
                      >
                        {reinstateIssueMutation.isPending ? (
                          <Loader2 className="h-4 w-4 animate-spin mr-1" />
                        ) : (
                          <RotateCcw className="h-4 w-4 mr-1" />
                        )}
                        Customer approved — undo decline

                      </Button>
                      {(issue as any).receiver_declined_at && (
                        <span className="text-xs text-muted-foreground">
                          Receiver declined {new Date((issue as any).receiver_declined_at).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Add-issue inline form (awaiting_pricing, or extra work after approval) */}
          {canManageInspections && (isAwaitingPricing || isPostApproval) && inspection && (
            <div className="pt-1">
              {addIssueForInspectionId === inspection.id ? (
                <div className="space-y-2 p-3 rounded-md border bg-background min-w-0 overflow-hidden">
                  {isPostApproval && (
                    <div>
                      <Label className="text-xs">Who pays?</Label>
                      <Select
                        value={newIssueDraft.payer}
                        onValueChange={(v) => setNewIssueDraft(prev => ({ ...prev, payer: v as "customer" | "receiver" }))}
                      >
                        <SelectTrigger className="text-sm">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="customer">Booking customer (account)</SelectItem>
                          {isAdmin && <SelectItem value="receiver">Receiver (invoice now)</SelectItem>}
                        </SelectContent>
                      </Select>
                      <p className="text-[11px] text-muted-foreground mt-1">
                        Added as approved work at the current stage. Receiver-billed repairs are invoiced immediately.
                      </p>
                    </div>
                  )}

                  <div>
                    <Label className="text-xs">Repair (from catalogue)</Label>
                    <RepairPicker
                      bikeType={inspection?.bike_type ?? null}
                      value={newIssueDraft.repairId}
                      onSelect={(sel) => {
                        setNewIssueDraft(prev => ({
                          ...prev,
                          repairId: sel.repair_id,
                          labourCost: sel.labour_price_gbp.toFixed(2),
                          description: prev.description.trim() ? prev.description : sel.repair_name,
                        }));
                      }}
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Description</Label>
                    <Textarea
                      value={newIssueDraft.description}
                      onChange={(e) => setNewIssueDraft(prev => ({ ...prev, description: e.target.value }))}
                      className="text-sm"
                      rows={2}
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 min-w-0">
                    <div className="min-w-0">
                      <Label className="text-xs">Parts (£)</Label>
                      <Input
                        type="number"
                        step="0.01"
                        placeholder="0.00"
                        value={newIssueDraft.partsCost}
                        onChange={(e) => setNewIssueDraft(prev => ({ ...prev, partsCost: e.target.value }))}
                        className="text-sm"
                      />
                    </div>
                    <div className="min-w-0">
                      <Label className="text-xs">Labour (£)</Label>
                      <Input
                        type="number"
                        step="0.01"
                        placeholder="0.00"
                        value={newIssueDraft.labourCost}
                        onChange={(e) => setNewIssueDraft(prev => ({ ...prev, labourCost: e.target.value }))}
                        className="text-sm"
                      />
                    </div>
                  </div>

                  <StockPartPicker idPrefix="new-issue" itemId={newIssueDraft.inventoryItemId ?? null} qty={newIssueDraft.inventoryQty ?? 1}
                    onChange={(item, qty) => setNewIssueDraft(prev => ({ ...prev, ...stockPartPatch(item, qty) }))} />
                  <SupplierPartSearch idPrefix="new-issue" value={newIssueDraft.supplierPart}
                    onChange={(c) => setNewIssueDraft(prev => ({ ...prev, ...supplierPartPatch(c) }))} />
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 min-w-0">
                    <div className="min-w-0">
                      <Label className="text-xs">Part name</Label>
                      <Input value={newIssueDraft.partName} onChange={(e) => setNewIssueDraft(prev => ({ ...prev, partName: e.target.value }))} className="text-sm" />
                    </div>
                    <div className="min-w-0">
                      <Label className="text-xs">Spec</Label>
                      <Input value={newIssueDraft.partSpec} onChange={(e) => setNewIssueDraft(prev => ({ ...prev, partSpec: e.target.value }))} className="text-sm" />
                    </div>
                    <div className="min-w-0">
                      <Label className="text-xs">Part #</Label>
                      <Input value={newIssueDraft.partNumber} onChange={(e) => setNewIssueDraft(prev => ({ ...prev, partNumber: e.target.value }))} className="text-sm" />
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id={`new-issue-in-stock-${inspection.id}`}
                      checked={newIssueDraft.partsInStock}
                      onCheckedChange={(checked) => setNewIssueDraft(prev => ({ ...prev, partsInStock: !!checked }))}
                    />
                    <Label htmlFor={`new-issue-in-stock-${inspection.id}`} className="text-xs cursor-pointer">
                      Part already in stock (no ordering needed)
                    </Label>
                  </div>
                  <div className="flex flex-col gap-2 pt-1 sm:flex-row">
                    <Button
                      size="sm"
                      onClick={() => {
                        if (!newIssueDraft.description.trim()) {
                          toast.error("Description is required");
                          return;
                        }
                        const costStr = newIssueDraft.cost.trim();
                        if (costStr !== "" && (!isFinite(parseFloat(costStr)) || parseFloat(costStr) < 0)) {
                          toast.error("Enter a valid cost");
                          return;
                        }
                        if (isPostApproval && !newIssueDraft.partsCost.trim() && !newIssueDraft.labourCost.trim() && costStr === "") {
                          toast.error("Enter a parts and/or labour price — there's no pricing round after approval");
                          return;
                        }
                        addIssueAtPricingMutation.mutate({ inspectionId: inspection.id, orderId: order.workshop_only ? null : order.id, draft: newIssueDraft, postApproval: isPostApproval });

                      }}
                      disabled={addIssueAtPricingMutation.isPending}
                    >
                      <Plus className="h-4 w-4 mr-1" /> Add issue
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => { setAddIssueForInspectionId(null); setNewIssueDraft({ description: "", cost: "", partsCost: "", labourCost: "", partName: "", partSpec: "", partNumber: "", partsInStock: false, repairId: null, payer: "customer" }); }}>
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setAddIssueForInspectionId(inspection.id)}
                >
                  <Plus className="h-4 w-4 mr-1" /> Add issue
                </Button>
              )}
            </div>
          )}



          {/* Release to Customer Button (admin only, awaiting_pricing once all priced) */}
          {isAdmin && isAwaitingPricing && allPriced && (
            <div className="pt-2">
              {isWorkshopOnly ? (
                <Button
                  onClick={() =>
                    releaseMutation.mutate({ inspectionId: inspection.id, recipient: "walkin" })
                  }
                  disabled={releaseMutation.isPending}
                >
                  {releaseMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-1" />
                  ) : (
                    <Send className="h-4 w-4 mr-1" />
                  )}
                  Release to Customer
                </Button>
              ) : (
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button disabled={releaseMutation.isPending}>
                      {releaseMutation.isPending ? (
                        <Loader2 className="h-4 w-4 animate-spin mr-1" />
                      ) : (
                        <Send className="h-4 w-4 mr-1" />
                      )}
                      Release to Customer
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Who should approve these repairs?</AlertDialogTitle>
                      <AlertDialogDescription>
                        {(order as any).shopify_order_id
                          ? "This came from Shopify, so the buyer usually approves and pays."
                          : "The approval request email goes to whoever you pick here."}
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <div className="space-y-2">
                      <AlertDialogAction
                        className="h-auto w-full flex-col items-start gap-0.5 py-2 text-left"
                        onClick={() =>
                          releaseMutation.mutate({
                            inspectionId: inspection.id,
                            recipient: "customer",
                          })
                        }
                      >
                        <span>Ask the account that booked it</span>
                        <span className="text-xs font-normal opacity-80">
                          Goes to the booking account's email
                        </span>
                      </AlertDialogAction>
                      <AlertDialogAction
                        className="h-auto w-full flex-col items-start gap-0.5 py-2 text-left"
                        disabled={!(order.sender as any)?.email}
                        onClick={() =>
                          releaseMutation.mutate({
                            inspectionId: inspection.id,
                            recipient: "sender",
                          })
                        }
                      >
                        <span>Ask the sender</span>
                        <span className="text-xs font-normal opacity-80">
                          {(order.sender as any)?.email || "No email on file"}
                        </span>
                      </AlertDialogAction>
                      <AlertDialogAction
                        className="h-auto w-full flex-col items-start gap-0.5 py-2 text-left"
                        disabled={!(order.receiver as any)?.email}
                        onClick={() =>
                          releaseMutation.mutate({
                            inspectionId: inspection.id,
                            recipient: "receiver",
                          })
                        }
                      >
                        <span>Ask the buyer (receiver)</span>
                        <span className="text-xs font-normal opacity-80">
                          {(order.receiver as any)?.email || "No email on file"}
                        </span>
                      </AlertDialogAction>
                    </div>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              )}
            </div>
          )}

          {/* PDI report: download / re-send the approval request (staff only) */}
          {canManageInspections && inspection?.id && inspection.status !== "pending" && (
            <div className="flex flex-wrap items-center gap-2 pt-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => reportMutation.mutate(inspection.id)}
                disabled={reportMutation.isPending && reportingInspectionId === inspection.id}
              >
                {reportMutation.isPending && reportingInspectionId === inspection.id ? (
                  <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                ) : (
                  <FileText className="mr-1 h-4 w-4" />
                )}
                Download report
              </Button>
              {isAdmin && inspection.status === "issues_found" && (
                <>
                  {!isWorkshopOnly && (
                    <Select
                      value={
                        approvalRecipients[inspection.id] ||
                        (inspection as any).approval_recipient ||
                        "customer"
                      }
                      onValueChange={(v) =>
                        setApprovalRecipients((prev) => ({
                          ...prev,
                          [inspection.id]: v as "customer" | "sender" | "receiver" | "walkin",
                        }))
                      }
                    >
                      <SelectTrigger className="h-9 w-[230px]">
                        <SelectValue placeholder="Who approves?" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="customer">Ask the account that booked it</SelectItem>
                        <SelectItem value="sender" disabled={!(order.sender as any)?.email}>
                          Ask the sender
                        </SelectItem>
                        <SelectItem value="receiver" disabled={!(order.receiver as any)?.email}>
                          Ask the buyer (receiver)
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      approvalEmailMutation.mutate({
                        inspectionId: inspection.id,
                        recipient: isWorkshopOnly
                          ? "walkin"
                          : approvalRecipients[inspection.id] ||
                            ((inspection as any).approval_recipient as any) ||
                            "customer",
                      })
                    }
                    disabled={approvalEmailMutation.isPending}
                  >
                    {approvalEmailMutation.isPending ? (
                      <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="mr-1 h-4 w-4" />
                    )}
                    Send approval request
                  </Button>
                 </>
               )}
               {inspection.status !== "awaiting_pricing" && (
                 <Button
                   size="sm"
                   variant="outline"
                   onClick={() => copyApprovalLink(inspection.id, order)}
                 >
                   <Copy className="mr-1 h-4 w-4" />
                   Copy approval link
                 </Button>
               )}
               {(inspection as any).approval_email_sent_at && (
                <span className="text-xs text-muted-foreground">
                  Approval request sent{" "}
                  {new Date((inspection as any).approval_email_sent_at).toLocaleDateString("en-GB")}
                  {(inspection as any).approval_recipient === "receiver"
                    ? " to the buyer"
                    : (inspection as any).approval_recipient === "sender"
                      ? " to the sender"
                      : (inspection as any).approval_recipient === "walkin"
                        ? " to the customer"
                        : " to the account that booked it"}
                </span>
              )}
            </div>
          )}



          {/* Account holder: turn down everything and send the bike back to the seller */}
          {isOwner &&
            pendingIssues.length > 0 &&
            order.status !== "cancelled" &&
            !order.returned_to_seller_at && (
              <div className="pt-2">
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button
                      size="sm"
                      variant="destructive"
                      className="w-full sm:w-auto"
                      disabled={returnToSellerMutation.isPending}
                    >
                      {returnToSellerMutation.isPending ? (
                        <Loader2 className="h-4 w-4 animate-spin mr-1" />
                      ) : (
                        <RotateCcw className="h-4 w-4 mr-1" />
                      )}
                      Decline all repairs and return to seller
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Send this bike back to the seller?</AlertDialogTitle>
                      <AlertDialogDescription asChild>
                        <div className="space-y-2 text-left">
                          <p>If you go ahead, we will:</p>
                          <ul className="list-disc pl-5 space-y-1">
                            <li>turn down every recommended repair</li>
                            <li>cancel this delivery</li>
                            <li>create a new job taking the bike back to the seller</li>
                            <li>keep the bike where it is in our warehouse until then</li>
                          </ul>
                          <p>This can't be undone from here.</p>
                        </div>
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Keep this delivery</AlertDialogCancel>
                      <AlertDialogAction
                        onClick={() => returnToSellerMutation.mutate(order.id)}
                      >
                        Return to seller
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            )}

          {/* Complete Repairs Button (admin/mechanic for awaiting_repair when all approved are repaired) */}
          {(isAdmin || isMechanic) && isAwaitingRepair && allApprovedRepaired && (
            <div className="pt-2">
              <Button
                onClick={() => completeRepairsMutation.mutate(inspection.id)}
                disabled={completeRepairsMutation.isPending}
              >
                {completeRepairsMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-1" />
                ) : (
                  <CheckCircle className="h-4 w-4 mr-1" />
                )}
                Complete Repairs
              </Button>
            </div>
          )}

          {/* Admin Actions for awaiting inspection */}
          {canManageInspections && (!inspection || inspection.status === "pending") && (
            <div className="flex flex-col gap-2 pt-2 sm:flex-row">
              <Button
                size="sm"
                onClick={() => handleOpenInspectionChecklist(order.id)}
              >
                <Wrench className="h-4 w-4 mr-1" />
                Start Inspection
              </Button>
            </div>
          )}

          {/* Inspection Info */}
          {inspection?.inspected_at && (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-muted-foreground break-words">
                Inspected by {inspection.inspected_by_name} on{" "}
                {new Date(inspection.inspected_at).toLocaleDateString()}
              </p>
              {(isAdmin || isMechanic) && inspection?.status === "inspected" && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => resetToPendingMutation.mutate(inspection.id)}
                  disabled={resetToPendingMutation.isPending}
                >
                  {resetToPendingMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-1" />
                  ) : (
                    <RotateCcw className="h-4 w-4 mr-1" />
                  )}
                  Reset to Awaiting
                </Button>
              )}
            </div>
          )}

          {/* Invoice Section */}
          {hasInvoice && (
              <div className="flex min-w-0 flex-wrap items-center gap-2 pt-2">
                <Badge variant="outline" className="flex min-w-0 max-w-full items-center gap-1">
                  <FileText className="h-3 w-3 shrink-0" />
                Invoice: {inspection.invoice_number}
              </Badge>
              {inspection.invoice_url && (
                <a
                  href={inspection.invoice_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-primary hover:underline flex items-center gap-1 shrink-0"
                >
                  <ExternalLink className="h-3 w-3" />
                  View
                </a>
              )}
              {(inspection as any).invoice_public_url && (
                <a
                  href={(inspection as any).invoice_public_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-primary hover:underline flex items-center gap-1 shrink-0"
                >
                  <ExternalLink className="h-3 w-3" />
                  Customer link
                </a>
              )}
            </div>

          )}

          {canCreateInvoice && (
            <div className="flex flex-wrap gap-2 pt-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  createInvoiceMutation.mutate({
                    inspectionId: inspection.id,
                    // Walk-in bikes are billed to the customer captured on the inspection.
                    ...(isWorkshopOnly
                      ? {
                          customerDetails: {
                            name: inspection?.customer_name || undefined,
                            email: inspection?.customer_email || undefined,
                            phone: inspection?.customer_phone || undefined,
                            company: inspection?.customer_company || undefined,
                            addressLine1: (inspection?.customer_address as any)?.line1 || undefined,
                            addressLine2: (inspection?.customer_address as any)?.line2 || undefined,
                            city: (inspection?.customer_address as any)?.city || undefined,
                            postcode: (inspection?.customer_address as any)?.postcode || undefined,
                          },
                        }
                      : {}),
                  })
                }
                disabled={createInvoiceMutation.isPending}
              >
                {createInvoiceMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-1" />
                ) : (
                  <FileText className="h-4 w-4 mr-1" />
                )}
                Create Invoice
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  setSkipInvoiceDialog({ open: true, inspectionId: inspection.id, reason: "" })
                }
              >
                <X className="h-4 w-4 mr-1" />
                No invoice needed
              </Button>
            </div>
          )}

          {(() => {
            const reason = getSettledReason(order);
            if (
              reason !== "no_issues" &&
              reason !== "declined" &&
              reason !== "zero_value" &&
              reason !== "receiver_billed"
            )
              return null;
            return (
              <div className="flex min-w-0 flex-wrap items-center gap-2 pt-2">
                <Badge variant="secondary" className="flex min-w-0 max-w-full items-center gap-1">
                  <X className="h-3 w-3 shrink-0" />
                  {reason === "no_issues"
                    ? "No issues"
                    : reason === "declined"
                      ? "Repairs declined"
                      : reason === "receiver_billed"
                        ? "Receiver pays"
                        : "£0 — nothing to bill"}
                </Badge>

                <span className="min-w-0 text-xs text-muted-foreground break-words">
                  {reason === "receiver_billed"
                    ? `Nothing to invoice the customer${receiverBilledTotal > 0 ? ` — £${receiverBilledTotal.toFixed(2)} billed to receiver` : ""}`
                    : "Nothing to invoice"}
                </span>
              </div>
            );
          })()}


          {invoiceSkipped && (
            <div className="flex min-w-0 flex-wrap items-center gap-2 pt-2">
              <Badge variant="secondary" className="flex min-w-0 max-w-full items-center gap-1">
                <X className="h-3 w-3 shrink-0" />
                Not invoiced
              </Badge>
              <span className="min-w-0 text-xs text-muted-foreground break-words">
                {inspection.invoice_skip_reason || "No reason given"}
                {inspection.invoice_skipped_by_name
                  ? ` — ${inspection.invoice_skipped_by_name}`
                  : ""}
              </span>
              {isAdmin && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => clearSkipMutation.mutate(inspection.id)}
                  disabled={clearSkipMutation.isPending}
                >
                  <RotateCcw className="h-4 w-4 mr-1" />
                  Make invoiceable again
                </Button>
              )}
            </div>
          )}

          {order?.id && !isWorkshopOnly && (
            <InspectionComments
              inspectionId={inspection?.id ?? null}
              orderId={order.id}
              className="mt-4"
            />
          )}

        </CardContent>

      </Card>
    );
  };

  return (
    <Layout>
      <div className="container py-4 sm:py-6 overflow-x-hidden">
        <DashboardHeader>
          <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight flex items-center gap-2">
                <Wrench className="h-7 w-7 sm:h-8 sm:w-8 shrink-0" />
                {isAdmin ? "Bicycle Inspections" : "My Inspections"}
              </h1>
              <p className="text-muted-foreground">
                {isAdmin
                  ? "Manage bike inspections and report issues"
                  : "View inspection status for your bikes"}
              </p>
            </div>
          </div>
        </DashboardHeader>

        {canManageInspections && user?.id && (
          <NewWorkshopInspectionDialog
            open={newWorkshopOpen}
            onOpenChange={setNewWorkshopOpen}
            createdById={user.id}
            createdByName={userProfile?.name || user.email || "Staff"}
            onCreated={() => queryClient.invalidateQueries({ queryKey: ["bicycle-inspections"] })}
          />
        )}

        {canManageInspections ? (
          <InspectionWorkspace
            buckets={{
              awaiting: awaitingInspection,
              collected,
              pricing: awaitingPricing,
              issues: withIssues,
              "pending-receiver": pendingReceiver,
              "awaiting-parts": awaitingParts,
              "awaiting-repair": awaitingRepair,
              "inspected-serviced": inspectedAndServiced,
              "repairs-declined": repairsDeclined,
              invoiced: invoicedList,
            }}
            overdue={overdueList}
            loading={isLoading}
            userId={user?.id}
            isAdmin={isAdmin}
            search={searchQuery}
            onSearch={setSearchQuery}
            sort={sortBy}
            onSort={setSortBy}
            filters={filters}
            onFilters={setFilters}
            filterOptions={filterOptions}
            quickView={quickView}
            onQuickView={(v) => patchParam("qv", v)}
            bikeTime={(bike) => {
              const stage = bike.inspection?.status;
              if (!canSeeBikeTimes || !(timeReady || !stage || stage === "pending")) return null;
              return timeLabel(bikeRepairTime(bike.issues || [], stage, minutesByRepair, repairHourlyRate));
            }}
            pendingTime={(bikes) => {
              const inspectionOnly = bikes.every((bike) => !bike.inspection?.status || bike.inspection.status === "pending");
              if (!(timeReady || inspectionOnly)) return null;
              const pending = stageRepairTimeBreakdown(bikes, minutesByRepair, repairHourlyRate).pending;
              return { label: timeLabel(pending), minutes: pending.minutes };
            }}
            collectedAt={(bike) => getInspectionCollectedAt(bike)}
            overdueDays={(bike) => {
              const od = getWorkshopOverdue(bike, overdueLimits);
              return od?.overdue ? od.workingDays : 0;
            }}
            unread={(bike) => unreadReplies?.get(bike.workshop_only ? bike.inspection?.id : bike.id) || 0}
            renderBike={renderInspectionCard}
            onStart={(bike) => handleOpenInspectionChecklist(bike.id)}
            onNew={() => setNewWorkshopOpen(true)}
            schedule={<WorkshopScheduleTab canManage={isAdmin} />}
            notice={(repairTimes.isError || workshopSettings.isError) ? (
              <div role="alert" className="flex flex-wrap items-center gap-2 py-2 text-sm">
                Repair times didn’t load.
                <Button variant="outline" size="sm" onClick={() => { void repairTimes.refetch(); void workshopSettings.refetch(); }}>Retry</Button>
              </div>
            ) : undefined}
          />
        ) : isLoading ? (
          <div className="flex items-center justify-center h-64">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          </div>
        ) : inspections.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center justify-center py-12">
              <Wrench className="h-12 w-12 text-muted-foreground mb-4" />
              <p className="text-lg font-medium text-muted-foreground">
                No bikes requiring inspection
              </p>
            </CardContent>
          </Card>
        ) : (
          <Tabs defaultValue="awaiting" className="space-y-4 min-w-0">
            <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
              <div className="relative w-full min-w-0 sm:flex-1 sm:max-w-md">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search by tracking #, order #, bike or name..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9"
                />
              </div>
              {canManageInspections && (
                <div className="flex min-w-0 w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
                  <ArrowUpDown className="h-4 w-4 text-muted-foreground" />
                  <Label htmlFor="sort-inspections" className="text-sm text-muted-foreground">
                    Sort by:
                  </Label>
                  <Select value={sortBy} onValueChange={(v) => setSortBy(v as typeof sortBy)}>
                    <SelectTrigger id="sort-inspections" className="w-full min-w-0 sm:w-[220px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="oldest_collected">Oldest collected first</SelectItem>
                      <SelectItem value="newest_collected">Newest collected first</SelectItem>
                      <SelectItem value="tracking_asc">Tracking # A→Z</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
            {canManageInspections && (
              <InspectionFilters
                filters={filters}
                onChange={setFilters}
                options={filterOptions}
                showBilling={isAdmin}
              />
            )}
            {canManageInspections && (repairTimes.isError || workshopSettings.isError) && (
              <div role="alert" className="flex flex-wrap items-center gap-2 py-2 text-sm">
                Repair times didn’t load.
                <Button variant="outline" size="sm" onClick={() => { void repairTimes.refetch(); void workshopSettings.refetch(); }}>Retry</Button>
              </div>
            )}
            <div className="w-full">
            <TabsList className="grid h-auto w-full min-w-0 grid-cols-1 items-stretch gap-1 p-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" aria-label="Inspection stages">
              {canManageInspections && (
                <TabsTrigger value="overdue" className="flex min-h-12 w-full min-w-0 flex-wrap content-start items-center justify-start gap-x-2 gap-y-1 whitespace-normal px-3 py-3 text-left sm:min-h-20 data-[state=inactive]:hover:bg-muted">
                  Overdue
                  {overdueList.length > 0 && <Badge variant="destructive" className="ml-1">{overdueList.length}</Badge>}
                  {renderStageTime(overdueList, true)}
                </TabsTrigger>
              )}
              <TabsTrigger value="awaiting" className="flex min-h-12 w-full min-w-0 flex-wrap content-start items-center justify-start gap-x-2 gap-y-1 whitespace-normal px-3 py-3 text-left sm:min-h-20 data-[state=inactive]:hover:bg-muted">
                Awaiting
                {awaitingInspection.length > 0 && (
                  <Badge variant="secondary" className="ml-1">
                    {awaitingInspection.length}
                  </Badge>
                )}
                {renderStageTime(awaitingInspection, true)}
                </TabsTrigger>
              <TabsTrigger value="collected" className="flex min-h-12 w-full min-w-0 flex-wrap content-start items-center justify-start gap-x-2 gap-y-1 whitespace-normal px-3 py-3 text-left sm:min-h-20 data-[state=inactive]:hover:bg-muted">
                Collected
                {collected.length > 0 && (
                  <Badge variant="secondary" className="ml-1">
                    {collected.length}
                  </Badge>
                )}
                {renderStageTime(collected, true)}
                </TabsTrigger>
              {canManageInspections && (
                <TabsTrigger value="pricing" className="flex min-h-12 w-full min-w-0 flex-wrap content-start items-center justify-start gap-x-2 gap-y-1 whitespace-normal px-3 py-3 text-left sm:min-h-20 data-[state=inactive]:hover:bg-muted">
                  Pricing
                  {awaitingPricing.length > 0 && (
                    <Badge variant="warning" className="ml-1">{awaitingPricing.length}</Badge>
                  )}
                  {renderStageTime(awaitingPricing, true)}
                </TabsTrigger>
              )}
              <TabsTrigger value="issues" className="flex min-h-12 w-full min-w-0 flex-wrap content-start items-center justify-start gap-x-2 gap-y-1 whitespace-normal px-3 py-3 text-left sm:min-h-20 data-[state=inactive]:hover:bg-muted">
                Issues
                {withIssues.length > 0 && (
                  <Badge variant="destructive" className="ml-1">
                    {withIssues.length}
                  </Badge>
                )}
                {renderStageTime(withIssues, true)}
                </TabsTrigger>
              {canManageInspections && (
                <TabsTrigger value="repairs-declined" className="flex min-h-12 w-full min-w-0 flex-wrap content-start items-center justify-start gap-x-2 gap-y-1 whitespace-normal px-3 py-3 text-left sm:min-h-20 data-[state=inactive]:hover:bg-muted">
                  Repairs Declined
                  {repairsDeclined.length > 0 && (
                    <Badge variant="destructive" className="ml-1">{repairsDeclined.length}</Badge>
                  )}
                  {renderStageTime(repairsDeclined, true)}
                </TabsTrigger>
              )}
              {canManageInspections && (
                <TabsTrigger value="pending-receiver" className="flex min-h-12 w-full min-w-0 flex-wrap content-start items-center justify-start gap-x-2 gap-y-1 whitespace-normal px-3 py-3 text-left sm:min-h-20 data-[state=inactive]:hover:bg-muted">
                  Pending Receiver
                  {pendingReceiver.length > 0 && (
                    <Badge variant="warning" className="ml-1">{pendingReceiver.length}</Badge>
                  )}
                  {renderStageTime(pendingReceiver, true)}
                </TabsTrigger>
              )}
              <TabsTrigger value="awaiting-parts" className="flex min-h-12 w-full min-w-0 flex-wrap content-start items-center justify-start gap-x-2 gap-y-1 whitespace-normal px-3 py-3 text-left sm:min-h-20 data-[state=inactive]:hover:bg-muted">
                Awaiting Parts
                {awaitingParts.length > 0 && (
                  <Badge variant="warning" className="ml-1">{awaitingParts.length}</Badge>
                )}
                {renderStageTime(awaitingParts, true)}
                </TabsTrigger>
              <TabsTrigger value="awaiting-repair" className="flex min-h-12 w-full min-w-0 flex-wrap content-start items-center justify-start gap-x-2 gap-y-1 whitespace-normal px-3 py-3 text-left sm:min-h-20 data-[state=inactive]:hover:bg-muted">
                Awaiting Repair
                {awaitingRepair.length > 0 && (
                  <Badge variant="warning" className="ml-1">{awaitingRepair.length}</Badge>
                )}
                {renderStageTime(awaitingRepair, true)}
                </TabsTrigger>
              <TabsTrigger value="inspected-serviced" className="flex min-h-12 w-full min-w-0 flex-wrap content-start items-center justify-start gap-x-2 gap-y-1 whitespace-normal px-3 py-3 text-left sm:min-h-20 data-[state=inactive]:hover:bg-muted">
                Inspected &amp; Serviced
                {inspectedAndServiced.length > 0 && (
                  <Badge variant="success" className="ml-1">
                    {inspectedAndServiced.length}
                  </Badge>
                )}
                {renderStageTime(inspectedAndServiced, true)}
                </TabsTrigger>
              {canManageInspections && (
                <TabsTrigger value="invoiced" className="flex min-h-12 w-full min-w-0 flex-wrap content-start items-center justify-start gap-x-2 gap-y-1 whitespace-normal px-3 py-3 text-left sm:min-h-20 data-[state=inactive]:hover:bg-muted">
                  Invoiced
                  {invoicedList.length > 0 && (
                    <Badge variant="secondary" className="ml-1">{invoicedList.length}</Badge>
                  )}
                  {renderStageTime(invoicedList, true)}
                </TabsTrigger>
              )}
              <TabsTrigger value="schedule" className="flex min-h-12 w-full min-w-0 flex-wrap content-start items-center justify-start gap-x-2 gap-y-1 whitespace-normal px-3 py-3 text-left sm:min-h-20 data-[state=inactive]:hover:bg-muted">
                Schedule

              </TabsTrigger>
            </TabsList>
            </div>

            <TabsContent value="awaiting" className="space-y-4">
              {renderStageTime(awaitingInspection)}
              {awaitingInspection.length === 0 ? (
                <p className="text-muted-foreground text-center py-8">
                  No bikes awaiting inspection
                </p>
              ) : (
                awaitingInspection.map(renderInspectionCard)
              )}
            </TabsContent>

            <TabsContent value="collected" className="space-y-4">
              {renderStageTime(collected)}
              {collected.length === 0 ? (
                <p className="text-muted-foreground text-center py-8">
                  No collected bikes awaiting inspection
                </p>
              ) : (
                collected.map(renderInspectionCard)
              )}
            </TabsContent>

            <TabsContent value="issues" className="space-y-4">
              {renderStageTime(withIssues)}
              {withIssues.length === 0 ? (
                <p className="text-muted-foreground text-center py-8">
                  No bikes with issues awaiting customer response
                </p>
              ) : (
                withIssues.map(renderInspectionCard)
              )}
            </TabsContent>

            {canManageInspections && (
              <TabsContent value="repairs-declined" className="space-y-4">
              {renderStageTime(repairsDeclined)}
                {repairsDeclined.length === 0 ? (
                  <p className="text-muted-foreground text-center py-8">
                    No declined repairs waiting to be offered to the receiver
                  </p>
                ) : (
                  repairsDeclined.map(renderInspectionCard)
                )}
              </TabsContent>
            )}

            {canManageInspections && (
              <TabsContent value="pending-receiver" className="space-y-4">
              {renderStageTime(pendingReceiver)}
                {pendingReceiver.length === 0 ? (
                  <p className="text-muted-foreground text-center py-8">
                    No offers awaiting a receiver decision
                  </p>
                ) : (
                  pendingReceiver.map(renderInspectionCard)
                )}
              </TabsContent>
            )}

            {canManageInspections && (
              <TabsContent value="pricing" className="space-y-4">
              {renderStageTime(awaitingPricing)}
                {awaitingPricing.length === 0 ? (
                  <p className="text-muted-foreground text-center py-8">No bikes awaiting pricing</p>
                ) : (
                  awaitingPricing.map(renderInspectionCard)
                )}
              </TabsContent>
            )}

            <TabsContent value="awaiting-parts" className="space-y-4">
              {renderStageTime(awaitingParts)}
              {awaitingParts.length === 0 ? (
                <p className="text-muted-foreground text-center py-8">No bikes awaiting parts</p>
              ) : (
                awaitingParts.map(renderInspectionCard)
              )}
            </TabsContent>

            <TabsContent value="overdue" className="space-y-4">
              {renderStageTime(overdueList)}
              <p className="text-sm text-muted-foreground">
                Bikes past their workshop time limit (Mon–Fri working days), longest first. Mechanics also get their own list by email at 8am each working day.
              </p>
              {overdueList.length === 0 ? (
                <p className="text-muted-foreground text-center py-8">Nothing overdue in the workshop</p>
              ) : (
                overdueList.map(renderInspectionCard)
              )}
            </TabsContent>

            <TabsContent value="awaiting-repair" className="space-y-4">
              {renderStageTime(awaitingRepair)}
              {awaitingRepair.length === 0 ? (
                <p className="text-muted-foreground text-center py-8">No bikes currently in repair</p>
              ) : (
                awaitingRepair.map(renderInspectionCard)
              )}
            </TabsContent>

            <TabsContent value="inspected-serviced" className="space-y-4">
              {renderStageTime(inspectedAndServiced)}
              {inspectedAndServiced.length === 0 ? (
                <p className="text-muted-foreground text-center py-8">
                  No bikes inspected and serviced yet
                </p>
              ) : (
                inspectedAndServiced.map(renderInspectionCard)
              )}
            </TabsContent>

            {canManageInspections && (
              <TabsContent value="invoiced" className="space-y-4">
              {renderStageTime(invoicedList)}
                {invoicedList.length === 0 ? (
                  <p className="text-muted-foreground text-center py-8">
                    No invoiced jobs yet
                  </p>
                ) : (
                  invoicedList.map(renderInspectionCard)
                )}
              </TabsContent>
            )}

            <TabsContent value="schedule" className="space-y-4">
              <WorkshopScheduleTab canManage={isAdmin} />
            </TabsContent>


          </Tabs>
        )}


        {/* Inspection Checklist Dialog */}
        <Dialog open={inspectionChecklistOpen} onOpenChange={setInspectionChecklistOpen}>
          <DialogContent className="w-[calc(100vw-1rem)] sm:w-full max-w-lg p-4 sm:p-6 max-h-[85vh] overflow-y-auto [&>*]:min-w-0">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Wrench className="h-5 w-5" />
                Bike Inspection
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-4 min-w-0">
              <p className="text-sm text-muted-foreground">
                Complete each inspection item. Report any issues found under each section.
              </p>

              {/* Bike identity — confirm the bike matches what was booked */}
              <div className="p-3 border rounded-lg space-y-3 bg-muted/30 min-w-0">
                <Label className="text-sm font-medium">Bike identity</Label>
                <div className="text-xs text-muted-foreground space-y-0.5">
                  <p className="break-words">
                    Booked: <span className="font-medium text-foreground">{bookedBrand || "—"} {bookedModel || "—"}</span>
                  </p>
                  <p>
                    Booked frame size: <span className="font-medium text-foreground">{bookedFrameSize || "not supplied"}</span>
                  </p>
                </div>
                {!bookedFrameSize && (
                  <div className="space-y-1">
                    <Label className="text-xs">No size was given at booking — enter the size found on the bike</Label>
                    <Input
                      value={identityFrameSize}
                      onChange={(e) => setIdentityFrameSize(e.target.value)}
                      placeholder="e.g. 56cm or M"
                      aria-label="Bike size"
                      className="h-9 text-sm"
                    />
                  </div>
                )}
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    size="sm"
                    variant={identityResult === "match" ? "default" : "outline"}
                    className="text-xs"
                    onClick={() => setIdentityResult("match")}
                  >
                    <CheckCircle className="h-3 w-3 mr-1" />
                    Matches booking
                  </Button>
                  <Button
                    size="sm"
                    variant={identityResult === "mismatch" ? "destructive" : "outline"}
                    className="text-xs"
                    onClick={() => setIdentityResult("mismatch")}
                  >
                    <XCircle className="h-3 w-3 mr-1" />
                    Doesn't match
                  </Button>
                </div>

                {identityResult === "match" && !!bookedFrameSize && (
                  <div className="space-y-1">
                    <Label className="text-xs">Frame size found on the bike</Label>
                    <Input
                      value={identityFrameSize}
                      onChange={(e) => setIdentityFrameSize(e.target.value)}
                      placeholder='e.g. 56cm or M'
                      className="h-9 text-sm"
                    />
                  </div>
                )}

                {identityResult === "mismatch" && (
                  <div className="space-y-2">
                    <div className="space-y-1">
                      <Label className="text-xs">Actual brand</Label>
                      <Input
                        value={identityBrand}
                        onChange={(e) => setIdentityBrand(e.target.value)}
                        className="h-9 text-sm"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Actual model</Label>
                      <Input
                        value={identityModel}
                        onChange={(e) => setIdentityModel(e.target.value)}
                        className="h-9 text-sm"
                      />
                    </div>
                    {!!bookedFrameSize && <div className="space-y-1">
                      <Label className="text-xs">Actual frame size</Label>
                      <Input
                        value={identityFrameSize}
                        onChange={(e) => setIdentityFrameSize(e.target.value)}
                        placeholder="e.g. 56cm or M"
                        className="h-9 text-sm"
                      />
                    </div>}
                    <div className="space-y-1">
                      <Label className="text-xs">Note (optional)</Label>
                      <Textarea
                        value={identityNotes}
                        onChange={(e) => setIdentityNotes(e.target.value)}
                        rows={2}
                        className="text-sm"
                      />
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Recorded for an admin to review — the order details are left unchanged.
                    </p>
                  </div>
                )}
              </div>



              {/* Bike category — required when reporting issues, filters the repair catalogue */}
              <div className="p-3 border rounded-lg space-y-2 bg-muted/30">
                <Label className="text-sm font-medium">Bike category</Label>
                <BikeCategoryPicker
                  value={checklistBikeType}
                  onChange={setChecklistBikeType}
                  placeholder="Choose bike category to unlock repair catalogue…"
                />
                <p className="text-[11px] text-muted-foreground">
                  Required before reporting issues — filters the repair catalogue to matching labour times.
                </p>
              </div>

              <div className="text-xs text-muted-foreground">
                {ratedCount} of {activeInspectionItems.length} items rated
              </div>

              {activeSections.map((section) => {
                const counts = sectionCounts(section);
                return (
                  <div key={section.id} className="border rounded-lg p-2 sm:p-3 space-y-3 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold">{section.title}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {counts.pass} pass · {counts.advisory} advisory · {counts.fail} fail
                          {counts.unrated > 0 ? ` · ${counts.unrated} to rate` : ""}
                        </p>
                      </div>
                      {counts.unrated > 0 && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-xs"
                          onClick={() => handleSectionQuickPass(section)}
                        >
                          <CheckCircle className="h-3 w-3 mr-1" />
                          Pass all
                        </Button>
                      )}
                    </div>

                    {section.items.map((item) => {
                      const itemIssues = checklistIssues[item.id] || [];
                      const result = inspectionChecklist[item.id];
                      return (
                        <div key={item.id} className="space-y-2 rounded-md border border-dashed p-2 min-w-0">
                          <p className="text-sm font-medium leading-tight">{item.label}</p>
                          <div className="flex flex-wrap gap-1.5">
                            {(['pass', 'advisory', 'fail'] as ItemResult[]).map((option) => (
                              <Button
                                key={option}
                                size="sm"
                                variant={
                                  result === option
                                    ? option === 'fail'
                                      ? 'destructive'
                                      : 'default'
                                    : 'outline'
                                }
                                className="h-9 min-w-[80px] flex-1 text-xs capitalize"
                                onClick={() => handleChecklistItemResult(item.id, option)}
                              >
                                {option}
                              </Button>
                            ))}
                          </div>
                    {(result === 'advisory' || result === 'fail') && (
                      <div className="space-y-3 min-w-0">

                        <Input
                          placeholder="Optional: Add notes..."
                          value={inspectionComments[item.id] || ""}
                          onChange={(e) => handleChecklistCommentChange(item.id, e.target.value)}
                          className="text-sm"
                        />
                        
                        {/* Issues for this checklist item */}
                        {itemIssues.map((issue, idx) => (
                          <div key={idx} className="space-y-2 p-2 sm:p-3 bg-muted/50 rounded-md border border-dashed border-destructive/30 min-w-0 overflow-hidden">
                            <div className="flex items-center justify-between">
                              <p className="text-xs font-medium text-destructive flex items-center gap-1">
                                <AlertTriangle className="h-3 w-3" />
                                Issue #{idx + 1}
                              </p>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-6 w-6 p-0"
                                onClick={() => handleRemoveChecklistIssue(item.id, idx)}
                              >
                                <X className="h-3 w-3" />
                              </Button>
                            </div>
                            <RepairPicker
                              bikeType={checklistBikeType}
                              value={issue.repairId}
                              onSelect={(sel) => {
                                patchChecklistIssue(item.id, idx, {
                                  repairId: sel.repair_id,
                                  labourCost: sel.labour_price_gbp.toFixed(2),
                                  description: issue.description.trim() ? issue.description : sel.repair_name,
                                });
                              }}
                            />
                            {issue.repairId && (
                              <p className="text-[10px] text-muted-foreground">
                                From catalogue · labour auto-priced at current workshop rate
                              </p>
                            )}
                            <Textarea
                              placeholder="Describe the issue..."
                              value={issue.description}
                              onChange={(e) => handleUpdateChecklistIssue(item.id, idx, 'description', e.target.value)}
                              className="text-sm min-h-[60px]"
                            />
                            <div className="grid grid-cols-2 gap-2 min-w-0">
                              <div className="min-w-0">
                                <Label className="text-[10px] uppercase tracking-wide text-muted-foreground">Parts (£)</Label>
                                <Input
                                  type="number"
                                  step="0.01"
                                  placeholder="0.00"
                                  value={issue.partsCost}
                                  onChange={(e) => handleUpdateChecklistIssue(item.id, idx, 'partsCost', e.target.value)}
                                  className="text-sm w-full"
                                />
                              </div>
                              <div className="min-w-0">
                                <Label className="text-[10px] uppercase tracking-wide text-muted-foreground">Labour (£)</Label>
                                <Input
                                  type="number"
                                  step="0.01"
                                  placeholder="0.00"
                                  value={issue.labourCost}
                                  onChange={(e) => handleUpdateChecklistIssue(item.id, idx, 'labourCost', e.target.value)}
                                  className="text-sm w-full"
                                />
                              </div>
                            </div>

                            {canManageInspections && (
                              <div className="space-y-2 pt-1 border-t border-dashed border-muted-foreground/20">
                                <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                                  Part details (mechanic/admin only)
                                </p>
                                <StockPartPicker idPrefix={`chk-${item.id}-${idx}`} itemId={issue.inventoryItemId ?? null} qty={issue.inventoryQty ?? 1}
                                  onChange={(part, qty) => patchChecklistIssue(item.id, idx, stockPartPatch(part, qty))} />
                                <SupplierPartSearch idPrefix={`chk-${item.id}-${idx}`} value={issue.supplierPart}
                                  onChange={(c) => patchChecklistIssue(item.id, idx, supplierPartPatch(c))} />
                                <Input
                                  placeholder="Part name"
                                  value={issue.partName}
                                  onChange={(e) => handleUpdateChecklistIssue(item.id, idx, 'partName', e.target.value)}
                                  className="text-sm"
                                />
                                <Input
                                  placeholder="Spec"
                                  value={issue.partSpec}
                                  onChange={(e) => handleUpdateChecklistIssue(item.id, idx, 'partSpec', e.target.value)}
                                  className="text-sm"
                                />
                                <Input
                                  placeholder="Part number"
                                  value={issue.partNumber}
                                  onChange={(e) => handleUpdateChecklistIssue(item.id, idx, 'partNumber', e.target.value)}
                                  className="text-sm"
                                />
                                 <div className="flex items-center gap-2">
                                   <Checkbox
                                     id={`checklist-in-stock-${item.id}-${idx}`}
                                     checked={issue.partsInStock}
                                     onCheckedChange={(checked) => patchChecklistIssue(item.id, idx, { partsInStock: !!checked })}
                                   />
                                   <Label htmlFor={`checklist-in-stock-${item.id}-${idx}`} className="text-xs cursor-pointer">
                                     Part already in stock (no ordering needed)
                                   </Label>
                                 </div>
                               </div>
                            )}
                          </div>
                        ))}
                        
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-xs"
                          onClick={() => handleAddChecklistIssue(item.id)}
                        >
                          <AlertTriangle className="h-3 w-3 mr-1" />
                          Report Issue
                        </Button>
                      </div>
                    )}
                        </div>
                      );
                    })}
                  </div>
                );
              })}

              <div className="space-y-2">
                <Label className="text-sm font-medium">General notes</Label>
                <Textarea
                  placeholder="Anything else worth recording about this bike…"
                  value={checklistGeneralNotes}
                  onChange={(e) => setChecklistGeneralNotes(e.target.value)}
                  className="text-sm min-h-[60px]"
                />
              </div>

              {hasIssues && (
                <div className="p-3 bg-muted rounded-md">
                  <p className="text-sm font-medium text-destructive">
                    {allChecklistIssues.length} issue{allChecklistIssues.length !== 1 ? 's' : ''} will be reported to the customer
                  </p>
                </div>
              )}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setInspectionChecklistOpen(false)}>
                Cancel
              </Button>
              <Button 
                onClick={handleConfirmInspection}
                disabled={!allItemsChecked || !identityAnswered || markInspectedMutation.isPending || addMultipleIssuesMutation.isPending}
                variant={hasIssues ? "destructive" : "default"}
              >
                {(markInspectedMutation.isPending || addMultipleIssuesMutation.isPending) ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-1" />
                ) : hasIssues ? (
                  <AlertTriangle className="h-4 w-4 mr-1" />
                ) : (
                  <CheckCircle className="h-4 w-4 mr-1" />
                )}
                {hasIssues ? `Submit ${allChecklistIssues.length} Issue${allChecklistIssues.length !== 1 ? 's' : ''}` : 'Complete - No Issues'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog
          open={skipInvoiceDialog.open}
          onOpenChange={(open) => setSkipInvoiceDialog((prev) => ({ ...prev, open }))}
        >
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>No invoice needed</DialogTitle>
            </DialogHeader>
            <div className="space-y-2">
              <Label htmlFor="skip-invoice-reason" className="text-xs">
                Reason (optional)
              </Label>
              <Textarea
                id="skip-invoice-reason"
                placeholder="e.g. goodwill, covered under warranty, internal bike"
                value={skipInvoiceDialog.reason}
                onChange={(e) =>
                  setSkipInvoiceDialog((prev) => ({ ...prev, reason: e.target.value }))
                }
              />
            </div>
            <DialogFooter className="flex-col gap-2 sm:flex-row">
              <Button
                variant="outline"
                className="w-full sm:w-auto"
                onClick={() => setSkipInvoiceDialog({ open: false, inspectionId: null, reason: "" })}
              >
                Cancel
              </Button>
              <Button
                className="w-full sm:w-auto"
                disabled={skipInvoiceMutation.isPending || !skipInvoiceDialog.inspectionId}
                onClick={() =>
                  skipInvoiceDialog.inspectionId &&
                  skipInvoiceMutation.mutate({
                    inspectionId: skipInvoiceDialog.inspectionId,
                    reason: skipInvoiceDialog.reason,
                  })
                }
              >
                {skipInvoiceMutation.isPending && (
                  <Loader2 className="h-4 w-4 animate-spin mr-1" />
                )}
                Mark as not invoiced
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Change storage bay from the inspection card */}
        {messageDialog && (
          <MessageCustomerDialog
            open
            onOpenChange={(o) => { if (!o) setMessageDialog(null); }}
            inspectionId={messageDialog.inspectionId}
            orderId={messageDialog.orderId}
            bikeLabel={messageDialog.bikeLabel}
            recipients={messageDialog.recipients}
          />
        )}
        <ChangeStorageLocationDialog
          open={!!storageDialogOrder}
          onOpenChange={(open) => !open && setStorageDialogOrder(null)}
          subtitle={
            storageDialogOrder
              ? `#${storageDialogOrder.tracking_number} • ${storageDialogOrder.bike_brand ?? ""} ${storageDialogOrder.bike_model ?? ""}`.trim()
              : undefined
          }
          initialLocations={(Array.isArray(storageDialogOrder?.storage_locations)
            ? storageDialogOrder.storage_locations
            : []
          ).map((loc: any) => ({ bay: loc.bay ?? "", position: Number(loc.position) || 0 }))}
          saving={updateStorageLocationsMutation.isPending}
          onSave={(locations) =>
            storageDialogOrder &&
            updateStorageLocationsMutation.mutate({ orderId: storageDialogOrder.id, locations })
          }
        />

        {/* Bike photo lightbox */}
        <Dialog open={!!photoDialog} onOpenChange={(open) => !open && setPhotoDialog(null)}>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="break-words">Collection photos — {photoDialog?.title}</DialogTitle>
            </DialogHeader>
            <div className="grid gap-3 sm:grid-cols-2">
              {photoDialog?.urls.map((url, index) => (
                <a key={index} href={url} target="_blank" rel="noopener noreferrer" className="block">
                  <img
                    src={url}
                    alt={`${photoDialog.title} collection photo ${index + 1}`}
                    loading="lazy"
                    className="w-full rounded-md border object-cover"
                  />
                </a>
              ))}
            </div>
          </DialogContent>
        </Dialog>

        <BillingCustomerDialog
          open={billingDialogState.open}
          onOpenChange={(open) =>
            setBillingDialogState((prev) => ({ ...prev, open }))
          }
          suggestions={billingDialogState.suggestions}
          triedEmails={billingDialogState.triedEmails}
          parties={billingDialogState.parties}
          isSubmitting={createInvoiceMutation.isPending}
          onConfirm={({ quickbooksCustomerId, billingEmailOverride, billFrom }) => {
            if (!billingDialogState.inspectionId) return;
            createInvoiceMutation.mutate({
              inspectionId: billingDialogState.inspectionId,
              quickbooksCustomerId,
              billingEmailOverride,
              billFrom,
            });
          }}
        />
        <AlertDialog
          open={!!manualApprovalLink}
          onOpenChange={(open) => !open && setManualApprovalLink(null)}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Approval link</AlertDialogTitle>
              <AlertDialogDescription>
                Your browser blocked copying. Select the link below and copy it manually.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <Input readOnly value={manualApprovalLink || ""} onFocus={(e) => e.currentTarget.select()} />
            <AlertDialogFooter>
              <AlertDialogCancel>Close</AlertDialogCancel>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </Layout>
  );

};

export default BicycleInspections;
