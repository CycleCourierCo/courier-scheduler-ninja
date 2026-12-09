import { supabase } from '@/integrations/supabase/client';
import { mechanicJobMinutes } from '@/lib/mechanicJobTime';
import { getInspectionCollectedAt } from '@/lib/inspectionCollection';
import { bikeWorkshopTime } from '@/lib/workshopDates';

/**
 * Standard assumed minutes per task. Actual per-job start/finish times are not
 * recorded, so these are estimates — edit here to tune.
 */
export const STANDARD_MINUTES = {
  inspection: 15,
  service: 30,
  boxMyBike: 20,
  foamMyBike: 15,
  repairFallback: 30,
} as const;

/** Difference (in minutes) between clocked time and recorded work that triggers the clock-out explanation. */
export const EXPLANATION_THRESHOLD_MINUTES = 30;

export type WorkKind = 'inspection' | 'service' | 'repair' | 'box' | 'foam';

export interface WorkItem {
  kind: WorkKind;
  at: string; // ISO timestamp
  label: string;
  detail: string | null; // tracking number
  minutes: number;
  /** How long the bike has been (or was) with us, e.g. "In workshop 3 days 4 hrs". */
  withUs?: string | null;
}

export interface DayWork {
  items: WorkItem[];
  totalMinutes: number;
}

const londonDate = (iso: string): string =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/London',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso));

async function loadLabourMinutes(): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  const { data, error } = await supabase.from('labour_times').select('repair_name, labour_minutes');
  if (error || !data) return map;
  for (const row of data as any[]) {
    const name = (row.repair_name || '').toLowerCase().trim();
    if (name && row.labour_minutes != null) map.set(name, Number(row.labour_minutes));
  }
  return map;
}

function matchRepairMinutes(description: string, labour: Map<string, number>): number {
  const desc = description.toLowerCase();
  for (const [name, minutes] of labour) {
    if (desc.includes(name) || name.includes(desc)) return minutes;
  }
  return STANDARD_MINUTES.repairFallback;
}

/**
 * Fetch the work a mechanic did across a set of dates (YYYY-MM-DD, Europe/London)
 * and group it by date. Covers inspections, services, repairs, Box My Bike and Foam My Bike.
 */
export async function getMechanicWorkByDate(
  userId: string,
  dates: string[]
): Promise<Record<string, DayWork>> {
  const result: Record<string, DayWork> = {};
  if (!dates.length) return result;
  const sorted = [...dates].sort();
  const min = sorted[0];
  const max = sorted[sorted.length - 1];
  // Wide UTC bounds so London-local days are fully covered in both GMT and BST.
  const from = `${min}T00:00:00Z`;
  const toDate = new Date(`${max}T00:00:00Z`);
  toDate.setUTCDate(toDate.getUTCDate() + 2);
  const to = toDate.toISOString();
  const wanted = new Set(dates);

  const [inspectionsRes, issuesRes, boxRes, foamRes, labour] = await Promise.all([
    supabase
      .from('bicycle_inspections')
      .select('inspected_at, bike_brand, bike_model, order_id')
      .eq('inspected_by_id', userId)
      .gte('inspected_at', from)
      .lte('inspected_at', to),
    supabase
      .from('inspection_issues')
      .select('resolved_at, issue_description, order_id')
      .eq('resolved_by_id', userId)
      .not('resolved_at', 'is', null)
      .gte('resolved_at', from)
      .lte('resolved_at', to),
    supabase
      .from('orders')
      .select('id, tracking_number, box_boxed_at')
      .eq('box_boxed_by_id', userId)
      .not('box_boxed_at', 'is', null)
      .gte('box_boxed_at', from)
      .lte('box_boxed_at', to),
    supabase
      .from('orders')
      .select('id, tracking_number, foam_foamed_at')
      .eq('foam_foamed_by_id', userId)
      .not('foam_foamed_at', 'is', null)
      .gte('foam_foamed_at', from)
      .lte('foam_foamed_at', to),
    loadLabourMinutes(),
  ]);

  // Tracking numbers for inspection/repair items.
  const orderIds = new Set<string>();
  (inspectionsRes.data || []).forEach((r: any) => r.order_id && orderIds.add(r.order_id));
  (issuesRes.data || []).forEach((r: any) => r.order_id && orderIds.add(r.order_id));
  (boxRes.data || []).forEach((r: any) => r.id && orderIds.add(r.id));
  (foamRes.data || []).forEach((r: any) => r.id && orderIds.add(r.id));
  const trackingById = new Map<string, string>();
  const withUsById = new Map<string, string>();
  if (orderIds.size) {
    const { data: orders } = await supabase
      .from('orders')
      .select('id, tracking_number, status, order_collected, order_delivered, collection_confirmation_sent_at, delivery_confirmation_sent_at, scheduled_pickup_date, updated_at, created_at')
      .in('id', Array.from(orderIds));
    (orders || []).forEach((o: any) => {
      trackingById.set(o.id, o.tracking_number);
      // Same rule as the workshop board: from collection until delivered, or until now.
      const time = bikeWorkshopTime(o, getInspectionCollectedAt(o));
      if (time) withUsById.set(o.id, time.label);
    });
  }
  const withUs = (orderId: string | null | undefined) => (orderId ? withUsById.get(orderId) ?? null : null);

  // Inspection and service are fixed standard jobs, so the dated estimate adjustment skips them.
  const add = (iso: string, item: WorkItem, fixed = false) => {
    const day = londonDate(iso);
    if (!wanted.has(day)) return;
    if (!result[day]) result[day] = { items: [], totalMinutes: 0 };
    const timedItem = { ...item, minutes: fixed ? item.minutes : mechanicJobMinutes(item.minutes, iso) };
    result[day].items.push(timedItem);
    result[day].totalMinutes += timedItem.minutes;
  };

  for (const r of (inspectionsRes.data || []) as any[]) {
    const bike = [r.bike_brand, r.bike_model].filter(Boolean).join(' ') || 'Bike';
    const detail = r.order_id ? trackingById.get(r.order_id) ?? null : null;
    add(r.inspected_at, { kind: 'inspection', at: r.inspected_at, label: `Inspection — ${bike}`, detail, withUs: withUs(r.order_id), minutes: STANDARD_MINUTES.inspection }, true);
    add(r.inspected_at, { kind: 'service', at: r.inspected_at, label: `Service — ${bike}`, detail, withUs: withUs(r.order_id), minutes: STANDARD_MINUTES.service }, true);
  }
  for (const r of (issuesRes.data || []) as any[]) {
    const desc = (r.issue_description || 'Repair').trim();
    add(r.resolved_at, {
      kind: 'repair',
      at: r.resolved_at,
      label: `Repair — ${desc}`,
      detail: r.order_id ? trackingById.get(r.order_id) ?? null : null,
      withUs: withUs(r.order_id),
      minutes: matchRepairMinutes(desc, labour),
    });
  }
  for (const r of (boxRes.data || []) as any[]) {
    add(r.box_boxed_at, {
      kind: 'box',
      at: r.box_boxed_at,
      label: 'Box My Bike — boxed',
      detail: r.tracking_number ?? null,
      withUs: withUs(r.id),
      minutes: STANDARD_MINUTES.boxMyBike,
    });
  }
  for (const r of (foamRes.data || []) as any[]) {
    add(r.foam_foamed_at, {
      kind: 'foam',
      at: r.foam_foamed_at,
      label: 'Foam My Bike — foamed',
      detail: r.tracking_number ?? null,
      withUs: withUs(r.id),
      minutes: STANDARD_MINUTES.foamMyBike,
    });
  }

  for (const day of Object.values(result)) {
    day.items.sort((a, b) => a.at.localeCompare(b.at));
  }
  return result;
}

export function formatMinutes(minutes: number): string {
  const rounded = Math.round(minutes);
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  if (h && m) return `${h}h ${m}m`;
  if (h) return `${h}h`;
  return `${m}m`;
}
