import { pushIssueStatusToInspectaBike } from '@/services/inspectabikeService';
import { supabase } from "@/integrations/supabase/client";
import { BicycleInspection, InspectionIssue, InspectionStatus, InspectionType, IssueStatus, ServiceDecision } from "@/types/inspection";
import { resendReceiverAvailabilityEmail } from "./emailService";

// ---- PDI report helpers -----------------------------------------------------
// Regenerates the printable inspection report PDF (no pricing) and stores the
// link on the inspection row. Safe to call on any milestone; failures are
// non-fatal so they never block a status change.
export const regenerateInspectionReport = async (
  args: { inspectionId?: string; orderId?: string }
): Promise<string | null> => {
  try {
    const { data, error } = await supabase.functions.invoke('inspection-report', { body: args });
    if (error) throw error;
    return (data as any)?.url ?? null;
  } catch (error) {
    console.error('Error generating inspection report:', error);
    return null;
  }
};

// Fire-and-forget refresh used by milestone handlers.
const refreshReport = (inspectionId?: string | null) => {
  if (!inspectionId) return;
  void regenerateInspectionReport({ inspectionId });
};

const refreshReportForIssue = async (issueId: string) => {
  try {
    const { data } = await supabase
      .from('inspection_issues')
      .select('inspection_id')
      .eq('id', issueId)
      .maybeSingle();
    refreshReport((data as any)?.inspection_id);
  } catch (error) {
    console.error('Error resolving inspection for report refresh:', error);
  }
};

// Re-runs stage reconciliation for the inspection an issue belongs to, so the
// declined/receiver stages update immediately after a staff or receiver action.
const reconcileForIssue = async (issueId: string) => {
  try {
    const { data } = await supabase
      .from('inspection_issues')
      .select('inspection_id')
      .eq('id', issueId)
      .maybeSingle();
    const inspectionId = (data as any)?.inspection_id as string | undefined;
    if (inspectionId) await reconcileInspectionStatuses(inspectionId);
  } catch (error) {
    console.error('Error reconciling inspection stage for issue:', error);
  }
};

const reconcileForOrder = async (orderId: string) => {
  try {
    const { data } = await supabase
      .from('bicycle_inspections')
      .select('id')
      .eq('order_id', orderId);
    for (const row of data || []) {
      await reconcileInspectionStatuses((row as any).id);
    }
  } catch (error) {
    console.error('Error reconciling inspection stages for order:', error);
  }
};

// Emails whoever is set to approve the identified repairs: the booking account,
// the receiver/buyer, or the walk-in customer on a workshop-only inspection.
export const sendInspectionApprovalEmail = async (
  inspectionId: string,
  force = false,
  recipient?: 'customer' | 'sender' | 'receiver' | 'walkin'
): Promise<{ success: boolean; skipped?: string }> => {
  try {
    const { data, error } = await supabase.functions.invoke('send-inspection-approval', {
      body: { inspectionId, force, ...(recipient ? { recipient } : {}) },
    });
    if (error) throw error;
    if (data?.error || data?.success === false) throw new Error(data?.error || 'Approval email could not be sent');
    return { success: true, skipped: (data as any)?.skipped };
  } catch (error) {
    console.error('Error sending inspection approval email:', error);
    throw error;
  }
};


// Returns true when the receiver availability flow should be deferred because
// the bike still needs inspection / repair. Used by every code path that would
// otherwise email the receiver or move the order into receiver_availability_pending.
export const isReceiverAvailabilityBlockedByInspection = async (
  orderId: string
): Promise<boolean> => {
  try {
    const { data: order } = await supabase
      .from('orders')
      .select('needs_inspection')
      .eq('id', orderId)
      .maybeSingle();
    if (!order || (order as any).needs_inspection !== true) return false;

    // Workshop is only finished once EVERY inspection row on the order has
    // reached the terminal 'repaired' stage. 'inspected' (not yet cleaned /
    // repaired) still counts as in the workshop, so we don't chase dates.
    const { data: inspections } = await supabase
      .from('bicycle_inspections')
      .select('status')
      .eq('order_id', orderId);

    const rows = inspections || [];
    const isComplete =
      rows.length > 0 &&
      rows.every((i: any) => i.status === 'repaired' || i.status === 'ship_as_is');
    return !isComplete;
  } catch (err) {
    console.error('Error checking inspection block for receiver availability:', err);
    // Fail safe: block when uncertain
    return true;
  }
};

// When an inspection transitions to 'repaired' (all approved issues repaired,
// or every issue declined), trigger receiver availability email if it hasn't
// been sent yet. This is the deferred handoff for orders with needs_inspection.
const triggerReceiverAvailabilityIfDeferred = async (inspectionId: string): Promise<void> => {
  try {
    const { data: inspection } = await supabase
      .from('bicycle_inspections')
      .select('order_id')
      .eq('id', inspectionId)
      .maybeSingle();
    if (!inspection?.order_id) return;

    const { data: order } = await supabase
      .from('orders')
      .select('id, status, needs_inspection, delivery_date')
      .eq('id', inspection.order_id)
      .maybeSingle();
    if (!order) return;

    const needsInspection = (order as any).needs_inspection === true;
    const hasReceiverDates = Array.isArray((order as any).delivery_date) && (order as any).delivery_date.length > 0;
    // Idempotency guard: only fire when this is an inspection order and the
    // receiver hasn't picked dates yet. Do NOT gate on order.status — by the
    // time inspection completes the order is usually further along (collected,
    // at_depot, etc.) and gating here would suppress the email indefinitely.
    if (!needsInspection) return;
    if (hasReceiverDates) return;

    // Only nudge status forward when we're still in the pre-receiver phase.
    // For more-advanced statuses (collected, at_depot, ...), leave status alone
    // so we don't move the order backwards.
    const currentStatus = (order as any).status;
    if (['sender_availability_confirmed', 'receiver_availability_pending'].includes(currentStatus)) {
      await supabase
        .from('orders')
        .update({
          status: 'receiver_availability_pending',
          updated_at: new Date().toISOString(),
        })
        .eq('id', order.id);
    }

    const sent = await resendReceiverAvailabilityEmail(order.id);
    console.log('Post-inspection receiver availability email sent:', sent, 'for order:', order.id);
  } catch (err) {
    console.error('Error triggering post-inspection receiver availability email:', err);
  }
};


// Fields that should never leak to non-admin/non-mechanic users.
const ADMIN_ONLY_ISSUE_FIELDS = [
  'part_name',
  'part_spec',
  'part_number',
  'priced_at',
  'priced_by_id',
  'priced_by_name',
  'parts_ordered_at',
  'parts_ordered_by_id',
  'parts_ordered_by_name',
] as const;

const stripAdminOnlyFromIssue = (issue: any) => {
  if (!issue) return issue;
  const cleaned: any = { ...issue };
  for (const f of ADMIN_ONLY_ISSUE_FIELDS) cleaned[f] = null;
  return cleaned;
};

// Reconcile inspection statuses based on the new multi-stage workflow.
// Customer-facing transitions only — admin gates (pricing release) stay manual.
export const reconcileInspectionStatuses = async (
  onlyInspectionId?: string
): Promise<number> => {
  try {
    let query = supabase
      .from('bicycle_inspections')
      .select(
        'id, status, order_id, approval_recipient, released_to_customer_at, inspection_type, service_decision, frame_cleaned_at, drivetrain_degreased_at, inspection_issues(status, parts_arrived, parts_ordered, parts_in_stock, offered_to_receiver_at, receiver_approved_at, receiver_declined_at, billing_party)'
      )
      .in('status', [
        'issues_found',
        'repairs_declined',
        'pending_receiver_approval',
        'awaiting_parts',
        'awaiting_repair',
        'in_repair',
        'ship_as_is',
      ]);
    if (onlyInspectionId) query = query.eq('id', onlyInspectionId);
    const { data: inspections, error } = await query;

    if (error) throw error;
    if (!inspections || inspections.length === 0) return 0;

    let updatedCount = 0;

    for (const inspection of inspections) {
      if (inspection.inspection_type === 'inspection_only' && inspection.service_decision === 'pending') continue;
      const issues =
        (inspection.inspection_issues as {
          status: string;
          parts_arrived: boolean;
          parts_ordered: boolean;
          parts_in_stock?: boolean;
          offered_to_receiver_at?: string | null;
          receiver_approved_at?: string | null;
          receiver_declined_at?: string | null;
          billing_party?: string | null;
        }[]) || [];
      if (issues.length === 0) continue;

      let nextStatus: InspectionStatus | null = null;

      const allResponded = issues.every(i =>
        ['approved', 'declined', 'resolved', 'repaired'].includes(i.status)
      );
      const approved = issues.filter(i =>
        ['approved', 'resolved', 'repaired'].includes(i.status)
      );
      const allApprovedRepaired =
        approved.length > 0 && approved.every(i => i.status === 'repaired' || i.status === 'resolved');
      const allPartsReady =
        approved.length > 0 &&
        approved.every(
          i =>
            i.parts_in_stock === true ||
            i.status === 'repaired' ||
            i.status === 'resolved' ||
            (i.parts_arrived === true && i.parts_ordered === true)
        );

      // Declined repairs that could still be sold to the receiver.
      const declinedOpen = issues.filter(
        i => i.status === 'declined' && !i.receiver_declined_at
      );
      const declinedNotOffered = declinedOpen.filter(i => !i.offered_to_receiver_at);
      const declinedOffered = declinedOpen.filter(i => !!i.offered_to_receiver_at);
      // Approved work still to be done (customer- or receiver-billed).
      const outstandingApproved = approved.filter(
        i => i.status !== 'repaired' && i.status !== 'resolved'
      );

      const currentStatus = inspection.status as InspectionStatus;

      const postApprovalStatus = (): InspectionStatus =>
        allPartsReady ? 'awaiting_repair' : 'awaiting_parts';

      // Nothing was actually repaired (every issue declined by the customer and
      // either never offered to the receiver or declined by them too) — the bike
      // ships unrepaired rather than being marked as serviced.
      const terminalStatus = (): InspectionStatus => {
        if (inspection.inspection_type === 'inspection_only' && inspection.service_decision === 'declined' && approved.length === 0) return 'ship_as_is';
        if (approved.length === 0 && issues.some(i => i.status === 'declined') && inspection.service_decision !== 'accepted') return 'ship_as_is';
        if (inspection.service_decision === 'accepted' && (!inspection.frame_cleaned_at || !inspection.drivetrain_degreased_at)) return 'cleaning';
        return 'repaired';
      };

      // Delivery jobs approved by the booking account/sender can pass declined
      // repairs on to the buyer — that decision must come before repair work.
      const recipient = (inspection as any).approval_recipient as string | null;
      const hasOnwardStep =
        !!(inspection as any).order_id && recipient !== 'receiver' && recipient !== 'walkin';

      const decide = (): InspectionStatus => {
        if (hasOnwardStep && declinedNotOffered.length > 0) return 'repairs_declined';
        if (hasOnwardStep && declinedOffered.length > 0) return 'pending_receiver_approval';
        if (outstandingApproved.length > 0) return postApprovalStatus();
        if (declinedNotOffered.length > 0) return 'repairs_declined';
        if (declinedOffered.length > 0) return 'pending_receiver_approval';
        // Account and buyer both declined every repair: a mechanic still
        // finishes the bike, so it goes to the repair queue, not ship as-is.
        if (
          hasOnwardStep &&
          approved.length === 0 &&
          issues.some(i => i.status === 'declined' && !!i.receiver_declined_at)
        ) return 'awaiting_repair';
        return terminalStatus();
      };

      if (currentStatus === 'issues_found' && allResponded) {
        nextStatus = decide();
      } else if (currentStatus === 'repairs_declined' || currentStatus === 'pending_receiver_approval') {
        nextStatus = decide();
      } else if (currentStatus === 'awaiting_parts' && allPartsReady) {
        nextStatus = 'awaiting_repair';
      } else if (
        (currentStatus === 'awaiting_repair' || currentStatus === 'in_repair') &&
        allApprovedRepaired
      ) {
        // All agreed work done — but hold the bike if declined repairs are still
        // with (or waiting to go to) the receiver.
        if (declinedNotOffered.length > 0) nextStatus = 'repairs_declined';
        else if (declinedOffered.length > 0) nextStatus = 'pending_receiver_approval';
        else nextStatus = terminalStatus();
      } else if (currentStatus === 'in_repair') {
        // Legacy rows: shift to awaiting_repair so the new UI handles them.
        nextStatus = 'awaiting_repair';
      }

      if (nextStatus && nextStatus !== currentStatus) {
        const statusPatch: any = { status: nextStatus };
        // Finishing the workshop always makes the record customer-visible, even
        // when the repairs were approved in-house and no approval email was sent.
        if (
          (nextStatus === 'repaired' || nextStatus === 'ship_as_is') &&
          !(inspection as any).released_to_customer_at
        ) {
          statusPatch.released_to_customer_at = new Date().toISOString();
        }
        const { error: updateError } = await supabase
          .from('bicycle_inspections')
          .update(statusPatch)
          .eq('id', inspection.id);
        if (!updateError) {
          updatedCount++;
          if (nextStatus === 'repaired' || nextStatus === 'ship_as_is') {
            await triggerReceiverAvailabilityIfDeferred(inspection.id);
          }
        }
      }
    }


    return updatedCount;
  } catch (error) {
    console.error('Error reconciling inspection statuses:', error);
    return 0;
  }
};

// Get or create inspection record for an order. If a bikeType is provided and
// the inspection either doesn't exist yet or has no bike_type set, it's persisted.
export const getOrCreateInspection = async (
  orderId: string,
  bikeType?: string | null
): Promise<BicycleInspection | null> => {
  try {
    // Tolerate legacy duplicates: take the earliest record rather than erroring.
    const { data: byOrderRows, error: fetchError } = await supabase
      .from('bicycle_inspections')
      .select('*')
      .eq('order_id', orderId)
      .order('created_at', { ascending: true })
      .limit(1);
    const byOrder = byOrderRows?.[0] ?? null;

    if (fetchError) throw fetchError;

    // Workshop-only inspections have no order, and the UI keys them by the
    // inspection's own id — look that up before creating anything.
    let existing: any = byOrder;
    if (!existing) {
      const { data: byId } = await supabase
        .from('bicycle_inspections')
        .select('*')
        .eq('id', orderId)
        .maybeSingle();
      existing = byId || null;
    }

    if (existing) {
      if (bikeType && !(existing as any).bike_type) {
        const { data: updated } = await supabase
          .from('bicycle_inspections')
          .update({ bike_type: bikeType } as any)
          .eq('id', (existing as any).id)
          .select()
          .single();
        return (updated ?? existing) as BicycleInspection;
      }
      return existing as BicycleInspection;
    }


    const { data: newInspection, error: createError } = await supabase
      .from('bicycle_inspections')
      .insert({
        order_id: orderId,
        status: 'pending' as InspectionStatus,
        ...(bikeType ? { bike_type: bikeType } : {}),
      } as any)
      .select()
      .single();

    if (createError) {
      // Two submissions raced: re-read the record the other one created.
      if ((createError as any).code === '23505') {
        const { data: raced } = await supabase
          .from('bicycle_inspections')
          .select('*')
          .eq('order_id', orderId)
          .order('created_at', { ascending: true })
          .limit(1);
        if (raced?.[0]) return raced[0] as BicycleInspection;
      }
      throw createError;
    }

    return newInspection as BicycleInspection;
  } catch (error) {
    console.error('Error getting or creating inspection:', error);
    throw error;
  }
};

// Update the bike category on an inspection (admin/mechanic during pricing/inspection)
export const updateInspectionBikeType = async (
  inspectionId: string,
  bikeType: string | null
): Promise<void> => {
  const { error } = await supabase
    .from('bicycle_inspections')
    .update({ bike_type: bikeType } as any)
    .eq('id', inspectionId);
  if (error) throw error;
};

export const updateInspectionFrameSize = async (
  inspectionId: string,
  frameSize: string | null
): Promise<void> => {
  const { error } = await supabase
    .from('bicycle_inspections')
    .update({ actual_frame_size: frameSize?.trim() || null } as any)
    .eq('id', inspectionId);
  if (error) throw error;
};

export interface InspectionIdentityInput {
  matches: boolean;
  actualBrand?: string | null;
  actualModel?: string | null;
  actualFrameSize?: string | null;
  notes?: string | null;
}

// Persist the mechanic's brand/model/frame-size verification against the booking.
export const saveInspectionIdentity = async (
  orderId: string,
  identity: InspectionIdentityInput,
  bikeType?: string | null
): Promise<void> => {
  const inspection = await getOrCreateInspection(orderId, bikeType ?? null);
  if (!inspection) throw new Error('Failed to get or create inspection');

  const { error } = await supabase
    .from('bicycle_inspections')
    .update({
      identity_checked_at: new Date().toISOString(),
      identity_matches: identity.matches,
      actual_bike_brand: identity.actualBrand?.trim() || null,
      actual_bike_model: identity.actualModel?.trim() || null,
      actual_frame_size: identity.actualFrameSize?.trim() || null,
      identity_notes: identity.notes?.trim() || null,
      // A fresh check clears any previous admin sign-off.
      identity_reviewed_at: null,
      identity_reviewed_by_id: null,
      identity_reviewed_by_name: null,
    } as any)
    .eq('id', (inspection as any).id);
  if (error) throw error;
};

// Admin clears a details-mismatch flag once they've dealt with it.
export const reviewInspectionIdentity = async (
  inspectionId: string,
  reviewerId: string,
  reviewerName: string
): Promise<void> => {
  const { error } = await supabase
    .from('bicycle_inspections')
    .update({
      identity_reviewed_at: new Date().toISOString(),
      identity_reviewed_by_id: reviewerId,
      identity_reviewed_by_name: reviewerName,
    } as any)
    .eq('id', inspectionId);
  if (error) throw error;
};

// Notify admin that repairs awaiting approval were declined. Fire-and-forget:
// the edge function batches every un-notified decline on the order into one email.
export const notifyRepairsDeclined = async (orderId?: string | null): Promise<void> => {
  if (!orderId) return;
  try {
    await supabase.functions.invoke('notify-repairs-declined', { body: { orderId } });
  } catch (error) {

    console.error('Failed to queue declined-repairs notification');
  }
};

const notifyDeclineForIssue = async (issueId: string): Promise<void> => {
  try {
    const { data } = await supabase
      .from('inspection_issues')
      .select('order_id')
      .eq('id', issueId)
      .maybeSingle();
    const orderId = (data as any)?.order_id;
    if (orderId) await notifyRepairsDeclined(orderId);
  } catch (error) {
    console.error('Failed to resolve order for declined repair notification');
  }
};




// Enable inspection for an existing order (admin action)
export const enableInspectionForOrder = async (orderId: string, inspectionType: InspectionType): Promise<BicycleInspection | null> => {
  try {
    const { error: orderError } = await supabase
      .from('orders')
      .update({ needs_inspection: true, inspection_type: inspectionType } as any)
      .eq('id', orderId);

    if (orderError) throw orderError;

    const inspection = await getOrCreateInspection(orderId);
    if (inspection && inspection.inspection_type !== inspectionType) {
      const { data, error } = await supabase
        .from('bicycle_inspections')
        .update({
          inspection_type: inspectionType,
          service_decision: inspectionType === 'inspection_only' ? 'pending' : 'accepted',
        } as any)
        .eq('id', inspection.id)
        .select()
        .single();
      if (error) throw error;
      return data as BicycleInspection;
    }
    return inspection;
  } catch (error) {
    console.error('Error enabling inspection for order:', error);
    throw error;
  }
};

// Remove inspection from an order (admin action). Only allowed while no
// workshop work has been recorded — otherwise we'd destroy history/invoices.
export const disableInspectionForOrder = async (orderId: string): Promise<void> => {
  const { data: inspections, error: fetchError } = await supabase
    .from('bicycle_inspections')
    .select('*')
    .eq('order_id', orderId);

  if (fetchError) throw fetchError;

  const rows = (inspections || []) as any[];

  const { data: issues, error: issuesError } = await supabase
    .from('inspection_issues')
    .select('id')
    .eq('order_id', orderId);

  if (issuesError) throw issuesError;

  if ((issues || []).length > 0) {
    throw new Error(
      'This inspection already has repair items recorded, so it can\'t be removed. Remove the repair items first.'
    );
  }

  const started = rows.find(
    (r) =>
      r.inspected_at ||
      r.released_to_customer_at ||
      (r.status && !['pending', 'awaiting_pricing'].includes(r.status))
  );

  if (started) {
    throw new Error(
      'Workshop work has already been recorded against this bike, so the inspection can\'t be removed.'
    );
  }

  if (rows.length > 0) {
    const { error: deleteError } = await supabase
      .from('bicycle_inspections')
      .delete()
      .eq('order_id', orderId);
    if (deleteError) throw deleteError;
  }

  const { error: orderError } = await supabase
    .from('orders')
    .update({ needs_inspection: false })
    .eq('id', orderId);

  if (orderError) throw orderError;
};

// Get all pending inspections (admin only)
export const getPendingInspections = async () => {
  try {
    const { data, error } = await supabase
      .from('orders')
      .select(`
        id,
        tracking_number,
        bike_brand,
        bike_model,
        bike_quantity,
        status,
        sender,
        receiver,
        user_id,
        needs_inspection,
        storage_locations,
        customer_order_number,
        collection_confirmation_sent_at,
        delivery_confirmation_sent_at,
        order_collected,
        order_delivered,
        scheduled_pickup_date,
        updated_at,
        pickup_date,
        created_at,
        tracking_events,
        shopify_order_id,
        created_via_api
      `)
      .eq('needs_inspection', true)
      .neq('status', 'cancelled')
      .order('created_at', { ascending: true });

    if (error) throw error;

    const orderIds = data?.map(o => o.id) || [];
    const userIds = Array.from(new Set((data || []).map(o => o.user_id).filter(Boolean))) as string[];

    // These three reads are independent — run them together instead of waiting
    // for each in turn.
    const [
      { data: inspections, error: inspError },
      { data: profs },
      { data: workshopInspections, error: workshopError },
    ] = await Promise.all([
      supabase
        .from('bicycle_inspections')
        .select('*, inspection_issues(*, inspection_issue_photos(*)), inspection_stage_history(*)')
        .in('order_id', orderIds),
      userIds.length > 0
        ? (supabase.rpc as any)('get_booking_account_names', { p_user_ids: userIds })
        : Promise.resolve({ data: [] as any[], error: null } as any),
      supabase
        .from('bicycle_inspections')
        .select('*, inspection_issues(*, inspection_issue_photos(*)), inspection_stage_history(*)')
        .is('order_id', null)
        .order('created_at', { ascending: true }),
    ]);

    if (inspError) throw inspError;
    if (workshopError) throw workshopError;

    // Look up booking-account names so the UI can filter/label by customer.
    const profileMap = new Map<string, { name: string | null; email: string | null; company: string | null }>(
      (profs || []).map((p: any) => [p.id, { name: p.display_name ?? null, email: p.email ?? null, company: null }])
    );

    // Index inspections by order so we don't rescan the list for every order.
    const inspectionByOrder = new Map<string, any>();
    for (const insp of inspections || []) {
      if (insp.order_id && !inspectionByOrder.has(insp.order_id)) inspectionByOrder.set(insp.order_id, insp);
    }

    const orderRows = data?.map(order => {
      const prof = order.user_id ? profileMap.get(order.user_id) : undefined;
      const insp = inspectionByOrder.get(order.id) || null;
      return {
        ...order,
        workshop_only: false,
        booking_customer_name: prof?.company || prof?.name || prof?.email || null,
        booking_customer_email: prof?.email || null,
        inspection: insp,
        issues: insp?.inspection_issues || []
      };
    }) || [];

    // Workshop-only inspections (walk-ins) have no transport job, so present
    // them as order-shaped rows the inspections page can render alongside.


    const workshopRows = (workshopInspections || []).map((insp: any) => ({
      id: insp.id,
      workshop_only: true,
      tracking_number: insp.reference || null,
      bike_brand: insp.bike_brand || null,
      bike_model: insp.bike_model || null,
      bike_quantity: 1,
      status: 'workshop_only',
      sender: null,
      receiver: null,
      user_id: null,
      needs_inspection: true,
      storage_locations: null,
      customer_order_number: insp.reference || null,
      collection_confirmation_sent_at: null,
      order_collected: false,
      order_delivered: false,
      scheduled_pickup_date: null,
      updated_at: insp.updated_at,
      pickup_date: null,
      created_at: insp.created_at,
      tracking_events: null,
      shopify_order_id: null,
      created_via_api: false,
      booking_customer_name: insp.customer_company || insp.customer_name || insp.customer_email || null,
      booking_customer_email: insp.customer_email || null,
      inspection: insp,
      issues: insp.inspection_issues || [],
    }));

    return [...workshopRows, ...orderRows];


  } catch (error) {
    console.error('Error fetching pending inspections:', error);
    return [];
  }
};

// Get inspections for user's orders (customer view).
// Hides part details and pricing audit fields, and any inspection still in awaiting_pricing.
export const getMyInspections = async (userId: string) => {
  try {
    const { data, error } = await supabase
      .from('orders')
      .select(`
        id,
        tracking_number,
        bike_brand,
        bike_model,
        bike_quantity,
        status,
        sender,
        receiver,
        user_id,
        needs_inspection,
        storage_locations,
        customer_order_number,
        collection_confirmation_sent_at,
        delivery_confirmation_sent_at,
        order_collected,
        order_delivered,
        scheduled_pickup_date,
        updated_at,
        pickup_date,
        created_at
      `)
      .eq('user_id', userId)
      .eq('needs_inspection', true)
      .neq('status', 'cancelled')
      .order('created_at', { ascending: false });

    if (error) throw error;

    const orderIds = data?.map(o => o.id) || [];
    if (orderIds.length === 0) return [];

    const { data: inspections, error: inspError } = await supabase
      .from('bicycle_inspections')
      .select('*, inspection_issues(*)')
      .in('order_id', orderIds);

    if (inspError) throw inspError;

    return data?.map(order => {
      const insp = inspections?.find(i => i.order_id === order.id);
      // Hide inspection from customer until admin has released it
      const visibleInsp = insp && (insp as any).released_to_customer_at ? insp : null;
      const rawIssues = visibleInsp?.inspection_issues || [];
      const sanitisedIssues = (rawIssues as any[]).map(stripAdminOnlyFromIssue);
      return {
        ...order,
        inspection: visibleInsp
          ? { ...visibleInsp, inspection_issues: sanitisedIssues }
          : null,
        issues: sanitisedIssues,
      };
    }) || [];
  } catch (error) {
    console.error('Error fetching my inspections:', error);
    return [];
  }
};

// Mark bike as inspected (no issues path). If cleaning tasks aren't finished,
// the row goes to the internal 'cleaning' stage instead — invisible on customer
// tracking; auto-promotes to 'inspected' once cleaning is completed.
export const markAsInspected = async (
  orderId: string,
  inspectorId: string,
  inspectorName: string,
  notes?: string
): Promise<BicycleInspection | null> => {
  try {
    const inspection = await getOrCreateInspection(orderId);
    if (!inspection) throw new Error('Failed to get or create inspection');

    const now = new Date().toISOString();
    const requiresService = inspection.inspection_type !== 'inspection_only' || inspection.service_decision === 'accepted';
    const cleaningDone = !requiresService ||
      !!(inspection as any).frame_cleaned_at && !!(inspection as any).drivetrain_degreased_at;

    const patch: any = {
      inspected_at: now,
      inspected_by_id: inspectorId,
      inspected_by_name: inspectorName,
      notes: notes || null,
    };
    if (inspection.inspection_type === 'inspection_only' && inspection.service_decision === 'pending') {
      patch.status = 'issues_found' as InspectionStatus;
      patch.released_to_customer_at = now;
      patch.released_by_id = inspectorId;
      patch.released_by_name = inspectorName;
    } else if (cleaningDone) {
      patch.status = 'inspected' as InspectionStatus;
      patch.released_to_customer_at = now;
      patch.released_by_id = inspectorId;
      patch.released_by_name = inspectorName;
    } else {
      patch.status = 'cleaning' as InspectionStatus;
    }

    const { data, error } = await supabase
      .from('bicycle_inspections')
      .update(patch)
      .eq('id', inspection.id)
      .select()
      .single();

    if (error) throw error;

    if (cleaningDone && inspection.service_decision !== 'pending') {
      // No-issues + clean path completes the inspection; trigger any deferred
      // receiver availability email now.
      await triggerReceiverAvailabilityIfDeferred(inspection.id);
      refreshReport(inspection.id);
    }

    if (inspection.inspection_type === 'inspection_only' && inspection.service_decision === 'pending') {
      await regenerateInspectionReport({ inspectionId: inspection.id });
      await sendInspectionApprovalEmail(inspection.id);
    }

    return data as BicycleInspection;
  } catch (error) {
    console.error('Error marking as inspected:', error);
    throw error;
  }
};

// Add inspection issue (mechanic reports issue with optional part info).
// Moves inspection into awaiting_pricing — customer does not see it yet.
export const addInspectionIssue = async (
  orderId: string,
  issueDescription: string,
  estimatedCost: number | null,
  requestedById: string,
  requestedByName: string,
  partInfo?: { part_name?: string | null; part_spec?: string | null; part_number?: string | null; parts_in_stock?: boolean; inventory_item_id?: string | null; inventory_qty?: number | null },
  extra?: {
    bike_type?: string | null;
    repair_id?: string | null;
    parts_cost?: number | null;
    labour_cost?: number | null;
    inspection_notes?: string | null;
  }
): Promise<InspectionIssue | null> => {
  try {
    const inspection = await getOrCreateInspection(orderId, extra?.bike_type ?? null);
    if (!inspection) throw new Error('Failed to get or create inspection');

    await supabase
      .from('bicycle_inspections')
      .update({
        status: 'awaiting_pricing' as InspectionStatus,
        inspected_at: new Date().toISOString(),
        inspected_by_id: requestedById,
        inspected_by_name: requestedByName,
        ...(extra?.inspection_notes ? { notes: extra.inspection_notes } : {}),
      })
      .eq('id', inspection.id);

    const now = new Date().toISOString();
    const hasSplit = extra?.parts_cost != null || extra?.labour_cost != null;
    const hasAnyPrice = estimatedCost != null || hasSplit;
    const { data, error } = await supabase
      .from('inspection_issues')
      .insert({
        inspection_id: inspection.id,
        order_id: (inspection as any).order_id ?? null,
        issue_description: issueDescription,
        estimated_cost: estimatedCost,
        parts_cost: extra?.parts_cost ?? null,
        labour_cost: extra?.labour_cost ?? null,
        repair_id: extra?.repair_id ?? null,
        requested_by_id: requestedById,
        requested_by_name: requestedByName,
        status: 'pending' as IssueStatus,
        part_name: partInfo?.part_name || null,
        part_spec: partInfo?.part_spec || null,
        part_number: partInfo?.part_number || null,
        ...(partInfo?.inventory_item_id ? { inventory_item_id: partInfo.inventory_item_id, inventory_qty: partInfo.inventory_qty ?? 1 } : {}),
        parts_in_stock: !!partInfo?.parts_in_stock,
        parts_in_stock_at: partInfo?.parts_in_stock ? now : null,
        parts_in_stock_by_id: partInfo?.parts_in_stock ? requestedById : null,
        parts_in_stock_by_name: partInfo?.parts_in_stock ? requestedByName : null,
        priced_at: hasAnyPrice ? now : null,
        priced_by_id: hasAnyPrice ? requestedById : null,
        priced_by_name: hasAnyPrice ? requestedByName : null,
      } as any)
      .select()
      .single();

    if (error) throw error;

    return data as InspectionIssue;
  } catch (error) {
    console.error('Error adding inspection issue:', error);
    throw error;
  }
};

// Admin sets/updates the price for an issue (split into parts + labour).
// estimated_cost is auto-computed by DB trigger as parts + labour.
export const setIssuePrice = async (
  issueId: string,
  partsCost: number,
  labourCost: number,
  pricedById: string,
  pricedByName: string,
  repairId?: string | null
): Promise<InspectionIssue | null> => {
  try {
    const update: Record<string, any> = {
      parts_cost: partsCost,
      labour_cost: labourCost,
      priced_at: new Date().toISOString(),
      priced_by_id: pricedById,
      priced_by_name: pricedByName,
    };
    if (repairId !== undefined) update.repair_id = repairId;
    const { data, error } = await supabase
      .from('inspection_issues')
      .update(update)
      .eq('id', issueId)
      .select()
      .single();

    if (error) throw error;
    return data as InspectionIssue;
  } catch (error) {
    console.error('Error setting issue price:', error);
    throw error;
  }
};


// Admin releases inspection to customer — moves from awaiting_pricing to issues_found.
// Requires every issue to have a price.
export const releaseInspectionToCustomer = async (
  inspectionId: string,
  releasedById: string,
  releasedByName: string,
  /** Who should be asked to approve the repairs. Defaults to the stored choice. */
  recipient?: 'customer' | 'sender' | 'receiver' | 'walkin'
): Promise<BicycleInspection | null> => {
  try {
    const { data: issues, error: issuesError } = await supabase
      .from('inspection_issues')
      .select('id, estimated_cost')
      .eq('inspection_id', inspectionId);

    if (issuesError) throw issuesError;
    if (!issues || issues.length === 0) {
      throw new Error('No issues found for this inspection');
    }
    const missingPrice = issues.find(i => i.estimated_cost == null);
    if (missingPrice) {
      throw new Error('All issues must have a price before releasing to the customer');
    }

    const now = new Date().toISOString();
    const { data, error } = await supabase
      .from('bicycle_inspections')
      .update({
        status: 'issues_found' as InspectionStatus,
        released_to_customer_at: now,
        released_by_id: releasedById,
        released_by_name: releasedByName,
      })
      .eq('id', inspectionId)
      .select()
      .single();

    if (error) throw error;
    // Generate the customer-facing report, then ask the chosen party to approve.
    await regenerateInspectionReport({ inspectionId });
    if (recipient) {
      try {
        await setApprovalRecipient(inspectionId, recipient);
      } catch (recipientError) {
        console.error('Failed to store approval recipient:', recipientError);
      }
    }
    try {
      await sendInspectionApprovalEmail(inspectionId, false, recipient);
    } catch (emailError) {
      console.error('Approval email failed after release:', emailError);
    }
    return data as BicycleInspection;
  } catch (error) {
    console.error('Error releasing inspection to customer:', error);
    throw error;
  }
};

// Submit customer response to issue
export const submitCustomerResponse = async (
  issueId: string,
  response: string
): Promise<InspectionIssue | null> => {
  try {
    const { data, error } = await supabase
      .from('inspection_issues')
      .update({
        customer_response: response,
        customer_responded_at: new Date().toISOString(),
      })
      .eq('id', issueId)
      .select()
      .single();

    if (error) throw error;
    return data as InspectionIssue;
  } catch (error) {
    console.error('Error submitting customer response:', error);
    throw error;
  }
};

// Resolve issue (admin only)
export const resolveIssue = async (
  issueId: string,
  resolverId: string,
  resolverName: string
): Promise<InspectionIssue | null> => {
  try {
    const { data, error } = await supabase
      .from('inspection_issues')
      .update({
        status: 'resolved' as IssueStatus,
        resolved_at: new Date().toISOString(),
        resolved_by_id: resolverId,
        resolved_by_name: resolverName,
      })
      .eq('id', issueId)
      .select()
      .single();

    if (error) throw error;
    return data as InspectionIssue;
  } catch (error) {
    console.error('Error resolving issue:', error);
    throw error;
  }
};

// Reset inspection back to pending
export const resetToPending = async (
  inspectionId: string
): Promise<BicycleInspection | null> => {
  try {
    const { data, error } = await supabase
      .from('bicycle_inspections')
      .update({
        status: 'pending' as InspectionStatus,
        inspected_at: null,
        inspected_by_id: null,
        inspected_by_name: null,
        released_to_customer_at: null,
        released_by_id: null,
        released_by_name: null,
        notes: null,
      })
      .eq('id', inspectionId)
      .select()
      .single();

    if (error) throw error;
    return data as BicycleInspection;
  } catch (error) {
    console.error('Error resetting inspection to pending:', error);
    throw error;
  }
};

// Accept issue (customer approves the repair)
export const acceptIssue = async (issueId: string): Promise<InspectionIssue | null> => {
  try {
    const { data, error } = await supabase
      .from('inspection_issues')
      .update({
        status: 'approved' as IssueStatus,
        customer_response: 'Approved',
        customer_responded_at: new Date().toISOString(),
      })
      .eq('id', issueId)
      .select()
      .single();

    if (error) throw error;
    pushIssueStatusToInspectaBike(issueId);
    void refreshReportForIssue(issueId);
    await reconcileForIssue(issueId);
    return data as InspectionIssue;
  } catch (error) {
    console.error('Error accepting issue:', error);
    throw error;
  }
};

// Decline issue (customer rejects the repair)
export const declineIssue = async (
  issueId: string,
  reason?: string
): Promise<InspectionIssue | null> => {
  try {
    const { data, error } = await supabase
      .from('inspection_issues')
      .update({
        status: 'declined' as IssueStatus,
        customer_response: reason || 'Declined',
        customer_responded_at: new Date().toISOString(),
      })
      .eq('id', issueId)
      .select()
      .single();

    if (error) throw error;
    pushIssueStatusToInspectaBike(issueId);
    void refreshReportForIssue(issueId);
    void notifyRepairsDeclined((data as any)?.order_id);
    await reconcileForIssue(issueId);

    return data as InspectionIssue;
  } catch (error) {
    console.error('Error declining issue:', error);
    throw error;
  }
};

// Admin override: force an issue to approved / declined / pending regardless of stage.
export const setIssueStatusAsAdmin = async (
  issueId: string,
  status: 'pending' | 'approved' | 'declined',
  actorName?: string
): Promise<InspectionIssue | null> => {
  try {
    const update: Record<string, any> = { status };
    if (status === 'pending') {
      update.customer_response = null;
      update.customer_responded_at = null;
    } else {
      update.customer_response = `${status === 'approved' ? 'Approved' : 'Declined'} by staff${actorName ? ` (${actorName})` : ''}`;
      update.customer_responded_at = new Date().toISOString();
    }

    const { data, error } = await supabase
      .from('inspection_issues')
      .update(update)
      .eq('id', issueId)
      .select()
      .single();

    if (error) throw error;
    pushIssueStatusToInspectaBike(issueId);
    if (status === 'declined') void notifyDeclineForIssue(issueId);
    await reconcileForIssue(issueId);
    return data as InspectionIssue;

  } catch (error) {
    console.error('Error overriding issue status:', error);
    throw error;
  }
};

// Mark a part as ordered for an issue (mechanic/admin)
export const markPartsOrdered = async (
  issueId: string,
  byId: string,
  byName: string
): Promise<InspectionIssue | null> => {
  try {
    const { data, error } = await supabase
      .from('inspection_issues')
      .update({
        parts_ordered: true,
        parts_ordered_at: new Date().toISOString(),
        parts_ordered_by_id: byId,
        parts_ordered_by_name: byName,
      })
      .eq('id', issueId)
      .select()
      .single();

    if (error) throw error;
    pushIssueStatusToInspectaBike(issueId);
    return data as InspectionIssue;
  } catch (error) {
    console.error('Error marking parts ordered:', error);
    throw error;
  }
};

export const unmarkPartsOrdered = async (issueId: string): Promise<InspectionIssue | null> => {
  try {
    // Unmarking ordered also clears arrived (can't have arrived without being ordered)
    const { data, error } = await supabase
      .from('inspection_issues')
      .update({
        parts_ordered: false,
        parts_ordered_at: null,
        parts_ordered_by_id: null,
        parts_ordered_by_name: null,
        parts_arrived: false,
        parts_arrived_at: null,
        parts_arrived_by_id: null,
        parts_arrived_by_name: null,
      })
      .eq('id', issueId)
      .select()
      .single();

    if (error) throw error;
    pushIssueStatusToInspectaBike(issueId);
    return data as InspectionIssue;
  } catch (error) {
    console.error('Error unmarking parts ordered:', error);
    throw error;
  }
};

// Mark a part as arrived for an issue (mechanic/admin)
export const markPartsArrived = async (
  issueId: string,
  byId: string,
  byName: string
): Promise<InspectionIssue | null> => {
  try {
    const { data, error } = await supabase
      .from('inspection_issues')
      .update({
        parts_arrived: true,
        parts_arrived_at: new Date().toISOString(),
        parts_arrived_by_id: byId,
        parts_arrived_by_name: byName,
      })
      .eq('id', issueId)
      .select()
      .single();

    if (error) throw error;
    pushIssueStatusToInspectaBike(issueId);
    return data as InspectionIssue;
  } catch (error) {
    console.error('Error marking parts arrived:', error);
    throw error;
  }
};

export const unmarkPartsArrived = async (issueId: string): Promise<InspectionIssue | null> => {
  try {
    const { data, error } = await supabase
      .from('inspection_issues')
      .update({
        parts_arrived: false,
        parts_arrived_at: null,
        parts_arrived_by_id: null,
        parts_arrived_by_name: null,
      })
      .eq('id', issueId)
      .select()
      .single();

    if (error) throw error;
    pushIssueStatusToInspectaBike(issueId);
    return data as InspectionIssue;
  } catch (error) {
    console.error('Error unmarking parts arrived:', error);
    throw error;
  }
};

// Mark/unmark that we already hold the part in stock — no ordering needed.
// In-stock parts count as ready, so the bike can go straight to awaiting repair.
export const setIssuePartsInStock = async (
  issueId: string,
  inStock: boolean,
  byId?: string,
  byName?: string
): Promise<InspectionIssue | null> => {
  try {
    const now = new Date().toISOString();
    const { data, error } = await supabase
      .from('inspection_issues')
      .update({
        parts_in_stock: inStock,
        parts_in_stock_at: inStock ? now : null,
        parts_in_stock_by_id: inStock ? byId ?? null : null,
        parts_in_stock_by_name: inStock ? byName ?? null : null,
      } as any)
      .eq('id', issueId)
      .select()
      .single();

    if (error) throw error;
    // Reconcile only this bike; unrelated inspections must not be rewritten.
    await reconcileForIssue(issueId);
    return data as InspectionIssue;
  } catch (error) {
    console.error('Error setting parts in stock:', error);
    throw error;
  }
};



// Mark an inspection as deliberately not invoiced (admin decision)
export const markInvoiceNotNeeded = async (
  inspectionId: string,
  reason: string | null,
  markedBy: { id?: string | null; name?: string | null }
) => {
  const { data, error } = await supabase
    .from('bicycle_inspections')
    .update({
      invoice_skipped_at: new Date().toISOString(),
      invoice_skipped_by_id: markedBy?.id || null,
      invoice_skipped_by_name: markedBy?.name || null,
      invoice_skip_reason: reason?.trim() || null,
    })
    .eq('id', inspectionId)
    .select()
    .single();

  if (error) throw error;
  return data;
};

// Undo the "no invoice needed" decision so the job becomes invoiceable again
export const clearInvoiceSkip = async (inspectionId: string) => {
  const { data, error } = await supabase
    .from('bicycle_inspections')
    .update({
      invoice_skipped_at: null,
      invoice_skipped_by_id: null,
      invoice_skipped_by_name: null,
      invoice_skip_reason: null,
    })
    .eq('id', inspectionId)
    .select()
    .single();

  if (error) throw error;
  return data;
};

// Move to "Awaiting Repair" status (legacy alias kept for invoice/reuse callers)
export const moveToInRepair = async (inspectionId: string): Promise<BicycleInspection | null> => {
  try {
    const { data, error } = await supabase
      .from('bicycle_inspections')
      .update({ status: 'awaiting_repair' as InspectionStatus })
      .eq('id', inspectionId)
      .select()
      .single();

    if (error) throw error;
    return data as BicycleInspection;
  } catch (error) {
    console.error('Error moving to awaiting_repair:', error);
    throw error;
  }
};

// Mark issue as repaired (admin/mechanic action)
export const markIssueRepaired = async (
  issueId: string,
  repairerId: string,
  repairerName: string
): Promise<InspectionIssue | null> => {
  try {
    const { data, error } = await supabase
      .from('inspection_issues')
      .update({
        status: 'repaired' as IssueStatus,
        resolved_at: new Date().toISOString(),
        resolved_by_id: repairerId,
        resolved_by_name: repairerName,
      })
      .eq('id', issueId)
      .select()
      .single();

    if (error) throw error;
    void refreshReportForIssue(issueId);
    return data as InspectionIssue;
  } catch (error) {
    console.error('Error marking issue as repaired:', error);
    throw error;
  }
};

// Move to "Repaired" status — or to the internal 'cleaning' stage if cleaning
// tasks aren't done yet. Cleaning stage is invisible on customer tracking and
// auto-promotes to 'repaired' when both cleaning tasks are ticked.
export const moveToRepaired = async (inspectionId: string): Promise<BicycleInspection | null> => {
  try {
    const { data: current } = await supabase
      .from('bicycle_inspections')
      .select('frame_cleaned_at, drivetrain_degreased_at, inspection_type, service_decision')
      .eq('id', inspectionId)
      .maybeSingle();
    const cleaningDone = current?.inspection_type === 'inspection_only' && current?.service_decision === 'declined' ||
      !!current?.frame_cleaned_at && !!current?.drivetrain_degreased_at;
    const nextStatus: InspectionStatus = cleaningDone ? 'repaired' : 'cleaning';

    const { data, error } = await supabase
      .from('bicycle_inspections')
      .update({ status: nextStatus })
      .eq('id', inspectionId)
      .select()
      .single();

    if (error) throw error;
    if (nextStatus === 'repaired') {
      await triggerReceiverAvailabilityIfDeferred(inspectionId);
    }
    refreshReport(inspectionId);
    return data as BicycleInspection;
  } catch (error) {
    console.error('Error moving to repaired:', error);
    throw error;
  }
};

// Admin manual status override — no side effects (no emails, no flags).
export const adminSetInspectionStatus = async (
  inspectionId: string,
  status: InspectionStatus
): Promise<void> => {
  const { error } = await supabase
    .from('bicycle_inspections')
    .update({ status })
    .eq('id', inspectionId);
  if (error) throw error;
};

// Check if all issues have been responded to by customer
export const checkAllIssuesResolved = (issues: InspectionIssue[]): boolean => {
  return issues.length > 0 && issues.every(
    issue => issue.status === 'approved' || issue.status === 'declined' || issue.status === 'repaired' || issue.status === 'resolved'
  );
};

// Check if all approved issues are repaired
export const checkAllApprovedRepaired = (issues: InspectionIssue[]): boolean => {
  const approvedIssues = issues.filter(i => i.status === 'approved' || i.status === 'repaired');
  if (approvedIssues.length === 0) return true;
  return approvedIssues.every(issue => issue.status === 'repaired');
};

// Check if all approved issues are ready (in stock, or parts ordered AND arrived)
export const checkAllPartsArrived = (issues: InspectionIssue[]): boolean => {
  const approvedIssues = issues.filter(i => i.status === 'approved' || i.status === 'repaired' || i.status === 'resolved');
  if (approvedIssues.length === 0) return false;
  return approvedIssues.every(issue =>
    issue.status === 'repaired' || issue.status === 'resolved' ||
    !!issue.parts_in_stock ||
    (!!issue.parts_arrived && !!issue.parts_ordered)
  );
};

// Get inspection status for an order (for badges on job scheduling)
export const getInspectionStatusForOrder = async (orderId: string): Promise<{
  status: InspectionStatus | null;
  hasOpenIssues: boolean;
} | null> => {
  try {
    const { data: inspection, error } = await supabase
      .from('bicycle_inspections')
      .select('status, inspection_issues(status)')
      .eq('order_id', orderId)
      .maybeSingle();

    if (error) throw error;

    if (!inspection) {
      return { status: null, hasOpenIssues: false };
    }

    const openIssues = (inspection.inspection_issues as any[])?.filter(
      (issue: any) => issue.status === 'pending'
    ) || [];

    return {
      status: inspection.status as InspectionStatus,
      hasOpenIssues: openIssues.length > 0,
    };
  } catch (error) {
    console.error('Error getting inspection status:', error);
    return null;
  }
};

// Update fields on an existing inspection issue (admin/mechanic — used in pricing stage).
// When estimated_cost is provided, also stamps priced_* so the "all priced" gate still works.
export const updateInspectionIssue = async (
  issueId: string,
  fields: {
    issue_description?: string;
    estimated_cost?: number | null;
    parts_cost?: number | null;
    labour_cost?: number | null;
    part_name?: string | null;
    part_spec?: string | null;
    part_number?: string | null;
    repair_id?: string | null;
    parts_in_stock?: boolean;
    /** Bike parts stock: the part is held now and taken off stock by the database when the repair is completed. */
    inventory_item_id?: string | null;
    inventory_qty?: number | null;
  },

  actorId?: string,
  actorName?: string
): Promise<InspectionIssue | null> => {
  try {
    const update: Record<string, any> = { ...fields };
    if (Object.prototype.hasOwnProperty.call(fields, 'parts_in_stock')) {
      const inStock = !!fields.parts_in_stock;
      update.parts_in_stock_at = inStock ? new Date().toISOString() : null;
      update.parts_in_stock_by_id = inStock ? actorId ?? null : null;
      update.parts_in_stock_by_name = inStock ? actorName ?? null : null;
    }
    const priceChanged =
      Object.prototype.hasOwnProperty.call(fields, 'estimated_cost') ||
      Object.prototype.hasOwnProperty.call(fields, 'parts_cost') ||
      Object.prototype.hasOwnProperty.call(fields, 'labour_cost');
    if (priceChanged) {
      const hasPrice =
        (fields.estimated_cost != null) ||
        (fields.parts_cost != null) ||
        (fields.labour_cost != null);
      if (hasPrice) {
        update.priced_at = new Date().toISOString();
        if (actorId) update.priced_by_id = actorId;
        if (actorName) update.priced_by_name = actorName;
      } else {
        update.priced_at = null;
        update.priced_by_id = null;
        update.priced_by_name = null;
      }
    }

    const { data, error } = await supabase
      .from('inspection_issues')
      .update(update)
      .eq('id', issueId)
      .select()
      .single();

    if (error) throw error;
    return data as InspectionIssue;
  } catch (error) {
    console.error('Error updating inspection issue:', error);
    throw error;
  }
};

// Delete an existing inspection issue (admin only per RLS).
export const deleteInspectionIssue = async (issueId: string): Promise<void> => {
  try {
    const { error } = await supabase
      .from('inspection_issues')
      .delete()
      .eq('id', issueId);
    if (error) throw error;
  } catch (error) {
    console.error('Error deleting inspection issue:', error);
    throw error;
  }
};

// Insert a new issue against an existing inspection (used in pricing stage so we
// don't re-trigger the status reset that addInspectionIssue does).
export const addIssueToExistingInspection = async (
  inspectionId: string,
  /** Null for workshop-only inspections that aren't tied to a transport job. */
  orderId: string | null,
  issueDescription: string,
  estimatedCost: number | null,
  requestedById: string,
  requestedByName: string,
  partInfo?: { part_name?: string | null; part_spec?: string | null; part_number?: string | null; parts_in_stock?: boolean; inventory_item_id?: string | null; inventory_qty?: number | null },
  extra?: {
    repair_id?: string | null;
    parts_cost?: number | null;
    labour_cost?: number | null;
    /** Defaults to 'pending' (pricing-stage behaviour). */
    status?: IssueStatus;
    /** 'receiver' bills the repair to the order's receiver. */
    billing_party?: 'customer' | 'receiver';
  }
): Promise<InspectionIssue | null> => {
  try {
    const now = new Date().toISOString();
    const hasSplit = extra?.parts_cost != null || extra?.labour_cost != null;
    const hasAnyPrice = estimatedCost != null || hasSplit;
    const status: IssueStatus = extra?.status ?? ('pending' as IssueStatus);
    const billingParty = extra?.billing_party ?? 'customer';
    const receiverBilled = billingParty === 'receiver';
    const { data, error } = await supabase
      .from('inspection_issues')
      .insert({
        inspection_id: inspectionId,
        order_id: orderId || null,
        issue_description: issueDescription,
        estimated_cost: estimatedCost,
        parts_cost: extra?.parts_cost ?? null,
        labour_cost: extra?.labour_cost ?? null,
        repair_id: extra?.repair_id ?? null,
        requested_by_id: requestedById,
        requested_by_name: requestedByName,
        status,
        billing_party: billingParty,
        part_name: partInfo?.part_name || null,
        part_spec: partInfo?.part_spec || null,
        part_number: partInfo?.part_number || null,
        ...(partInfo?.inventory_item_id ? { inventory_item_id: partInfo.inventory_item_id, inventory_qty: partInfo.inventory_qty ?? 1 } : {}),
        parts_in_stock: !!partInfo?.parts_in_stock,
        parts_in_stock_at: partInfo?.parts_in_stock ? now : null,
        parts_in_stock_by_id: partInfo?.parts_in_stock ? requestedById : null,
        parts_in_stock_by_name: partInfo?.parts_in_stock ? requestedByName : null,
        priced_at: hasAnyPrice ? now : null,
        priced_by_id: hasAnyPrice ? requestedById : null,
        priced_by_name: hasAnyPrice ? requestedByName : null,
        ...(status === 'approved'
          ? {
              customer_response: receiverBilled
                ? `Approved by receiver (added by ${requestedByName})`
                : `Approved (added by ${requestedByName})`,
              customer_responded_at: now,
            }
          : {}),
        ...(receiverBilled
          ? {
              receiver_approved_at: now,
              receiver_approved_source: 'staff',
              offered_to_receiver_at: now,
              offered_to_receiver_by_id: requestedById,
              offered_to_receiver_by_name: requestedByName,
            }
          : {}),
      } as any)
      .select()
      .single();
    if (error) throw error;
    return data as InspectionIssue;
  } catch (error) {
    console.error('Error adding issue to existing inspection:', error);
    throw error;
  }
};



export const createInspectionServiceInvoice = async (
  orderId: string
): Promise<{ invoiceNumber: string; invoiceId: string | null; invoiceUrl: string | null; totalAmount?: number; alreadyInvoiced?: boolean }> => {
  const { data, error } = await supabase.functions.invoke('create-inspection-service-invoice', {
    body: { orderId },
  });
  if (error) {
    let body: any = null;
    try { body = await (error as any).context?.json?.(); } catch { /* ignore */ }
    throw new Error(body?.error || error.message);
  }
  if (data?.error) throw new Error(data.error);
  return data;
};

export type EnableInspectionResult = {
  enabled: boolean;
  deferred?: boolean;
  awaitingServiceDecision?: boolean;
  alreadyInvoiced?: boolean;
  invoiceNumber?: string;
  invoiceUrl?: string;
  error?: string;
};

/** Staff (admin / customer service) add an inspection; invoices now only if transport is already invoiced. */
export const enableInspectionWithInvoicing = async (
  orderId: string,
  inspectionType: InspectionType
): Promise<EnableInspectionResult> => {
  const { data, error } = await supabase.functions.invoke('create-inspection-service-invoice', {
    body: { orderId, mode: 'enable', inspectionType },
  });
  if (error) {
    let body: any = null;
    try { body = await (error as any).context?.json?.(); } catch { /* ignore */ }
    if (body?.enabled) return { enabled: true, error: body.error };
    throw new Error(body?.error || error.message);
  }
  if (data?.error) throw new Error(data.error);
  return data as EnableInspectionResult;
};

export type CleaningTaskKey = 'frame' | 'drivetrain';

export const setInspectionCleaningTask = async (
  inspectionId: string,
  task: CleaningTaskKey,
  done: boolean,
  userId: string,
  userName: string
): Promise<BicycleInspection | null> => {
  const { data: current, error: readError } = await supabase
    .from('bicycle_inspections')
    .select('inspection_type, service_decision')
    .eq('id', inspectionId)
    .single();
  if (readError) throw readError;
  if (current.inspection_type === 'inspection_only' && current.service_decision !== 'accepted') {
    throw new Error('Cleaning is only available when the customer accepts a service');
  }
  const now = new Date().toISOString();
  const prefix = task === 'frame' ? 'frame_cleaned' : 'drivetrain_degreased';
  const patch: any = {
    [`${prefix}_at`]: done ? now : null,
    [`${prefix}_by_id`]: done ? userId : null,
    [`${prefix}_by_name`]: done ? userName : null,
  };
  const { data, error } = await supabase
    .from('bicycle_inspections')
    .update(patch)
    .eq('id', inspectionId)
    .select('*, inspection_issues(status)')
    .single();
  if (error) throw error;

  // Auto-promote from the internal 'cleaning' stage once both cleaning tasks
  // are done. Pick the terminal status based on whether there were any
  // approved issues (repaired) vs the no-issues path (inspected).
  const row: any = data;
  const bothClean = !!row?.frame_cleaned_at && !!row?.drivetrain_degreased_at;
  if (row?.status === 'cleaning' && bothClean) {
    const issues: any[] = row.inspection_issues || [];
    const hadApproved = issues.some((i) =>
      ['approved', 'resolved', 'repaired'].includes(i.status)
    );
    const finalStatus: InspectionStatus = hadApproved ? 'repaired' : 'inspected';
    const finalPatch: any = { status: finalStatus };
    // Stamp the record as shared with the customer on both routes. Without this,
    // in-house approved repairs finished with no stamp at all, and the customer
    // stayed stuck on "still in the workshop" on tracking and the dates page.
    if (!row?.released_to_customer_at) {
      const nowIso = new Date().toISOString();
      finalPatch.released_to_customer_at = nowIso;
      finalPatch.released_by_id = userId;
      finalPatch.released_by_name = userName;
    }
    const { data: promoted, error: pErr } = await supabase
      .from('bicycle_inspections')
      .update(finalPatch)
      .eq('id', inspectionId)
      .select()
      .single();
    if (pErr) throw pErr;
    await triggerReceiverAvailabilityIfDeferred(inspectionId);
    return promoted as BicycleInspection;
  }

  return data as BicycleInspection;
};

// ---------------------------------------------------------------------------
// Receiver repair offers
//
// When a customer (the seller/booker) declines recommended repairs, staff can
// offer the same work to the receiver, who pays for it directly. Approvals made
// this way are billed to the receiver (`billing_party = 'receiver'`).
// ---------------------------------------------------------------------------

export interface RepairOfferIssue {
  id: string;
  description: string;
  cost?: number;
}

export interface PublicRepairOffer {
  found: boolean;
  order_id?: string;
  tracking_number?: string | null;
  bike_brand?: string | null;
  bike_model?: string | null;
  receiver_name?: string | null;
  approved?: RepairOfferIssue[];
  offered?: RepairOfferIssue[];
  receiver_approved?: RepairOfferIssue[];
  responded_at?: string | null;
  report_url?: string | null;
}

export type RepairOfferRecipient = 'customer' | 'sender' | 'receiver';

/**
 * Emails/WhatsApps an offer for every declined repair on an order to the chosen
 * person: the account that booked it, the sender, or the receiver (default).
 */
export const offerDeclinedRepairsToReceiver = async (
  orderId: string,
  recipient: RepairOfferRecipient = 'receiver'
): Promise<{ offered: number; email?: string; whatsapp?: string; link?: string; recipient?: string }> => {
  const { data, error } = await supabase.functions.invoke('send-repair-offer', {
    body: { orderId, recipient },
  });
  if (error) {
    let details = error.message;
    try {
      const ctx = (error as any)?.context;
      if (ctx?.text) details = await ctx.text();
    } catch {
      // keep the original message
    }
    throw new Error(details || 'Failed to send repair offer');
  }
  if (data?.error) throw new Error(data.error);
  // Move the inspection into "Pending receiver approval".
  await reconcileForOrder(orderId);
  return data;
};

/** Public (unauthenticated) read of the receiver's repair offer. */
export const fetchPublicRepairOffer = async (orderId: string): Promise<PublicRepairOffer> => {
  const { data, error } = await supabase.rpc('get_public_repair_offer', { p_order_id: orderId });
  if (error) throw error;
  return (data ?? { found: false }) as unknown as PublicRepairOffer;
};

/** Public (unauthenticated) submission of the receiver's chosen repairs. */
export const submitPublicRepairOffer = async (
  orderId: string,
  approvedIssueIds: string[]
): Promise<{ success: boolean; approved?: number; declined?: number; error?: string }> => {
  const { data, error } = await supabase.rpc('submit_public_repair_offer', {
    p_order_id: orderId,
    p_approved_issue_ids: approvedIssueIds,
  });
  if (error) throw error;
  // Raise the receiver's invoice (and email it) for anything they just approved.
  if ((data as any)?.approved > 0) {
    void supabase.functions
      .invoke('finalise-public-repair-offer', { body: { orderId } })
      .then(({ error: invoiceError }) => {
        if (invoiceError) {
          console.error('Failed to trigger receiver invoicing:', invoiceError.message);
        }
      });
  }
  return (data || { success: false }) as any;

};

export interface WorkshopInspectionInput {
  customer_name: string;
  customer_email: string;
  inspection_type: InspectionType;
  customer_phone?: string | null;
  customer_company?: string | null;
  customer_address?: {
    line1?: string | null;
    line2?: string | null;
    city?: string | null;
    postcode?: string | null;
  } | null;
  bike_brand?: string | null;
  bike_model?: string | null;
  frame_size?: string | null;
  bike_type?: string | null;
  reference?: string | null;
  notes?: string | null;
}

/** Create a workshop-only inspection for a walk-in bike (no transport job). */
export const createWorkshopInspection = async (
  input: WorkshopInspectionInput,
  createdById: string,
  createdByName: string
): Promise<BicycleInspection> => {
  const { data, error } = await supabase
    .from('bicycle_inspections')
    .insert({
      order_id: null,
      status: 'pending' as InspectionStatus,
      inspection_type: input.inspection_type,
      service_decision: input.inspection_type === 'inspection_only' ? 'pending' : 'accepted',
      customer_name: input.customer_name,
      customer_email: input.customer_email,
      customer_phone: input.customer_phone || null,
      customer_company: input.customer_company || null,
      customer_address: input.customer_address || null,
      bike_brand: input.bike_brand || null,
      bike_model: input.bike_model || null,
      frame_size: input.frame_size || null,
      bike_type: input.bike_type || null,
      reference: input.reference || null,
      notes: input.notes || null,
      approval_recipient: 'walkin',
      created_by_id: createdById,
      created_by_name: createdByName,
    } as any)
    .select()
    .single();
  if (error) throw error;
  return data as BicycleInspection;
};

/** Choose who is asked to approve the repairs on an inspection. */
export const setApprovalRecipient = async (
  inspectionId: string,
  recipient: 'customer' | 'sender' | 'receiver' | 'walkin'
): Promise<void> => {
  const { error } = await supabase
    .from('bicycle_inspections')
    .update({ approval_recipient: recipient } as any)
    .eq('id', inspectionId);
  if (error) throw error;
};

/** Public (unauthenticated) read of an inspection approval request. */
export const fetchPublicInspectionApproval = async (inspectionId: string): Promise<any> => {
  const { data, error } = await supabase.functions.invoke('public-inspection-approval', {
    body: { inspectionId, action: 'read' },
  });
  if (error) throw error;
  return data ?? { found: false };
};

/** Public: customer confirms whether the size the mechanic measured is right. */
export const submitPublicSizeConfirmation = async (
  inspectionId: string,
  sizeResponse: 'matches' | 'does_not_match',
  sizeNote?: string
): Promise<{ success: boolean; error?: string }> => {
  const { data, error } = await supabase.functions.invoke('public-inspection-approval', {
    body: { inspectionId, action: 'size', sizeResponse, sizeNote: sizeNote?.trim() || undefined },
  });
  if (error) throw error;
  return (data || { success: false }) as any;
};

/** Public (unauthenticated) submission of the approved repairs. */
export const submitPublicInspectionApproval = async (
  inspectionId: string,
  approvedIssueIds: string[],
  serviceDecision?: Exclude<ServiceDecision, 'pending'>
): Promise<{ success: boolean; approved?: number; declined?: number; service_decision?: ServiceDecision; error?: string }> => {
  const { data, error } = await supabase.functions.invoke('public-inspection-approval', {
    body: { inspectionId, approvedIssueIds, serviceDecision },
  });
  if (error) throw error;
  return (data || { success: false }) as any;
};


export interface ReturnToSellerResult {
  success: boolean;
  declined?: number;
  returnOrderId?: string | null;
  returnTrackingNumber?: string | null;
  shipdayCleared?: boolean;
  alreadyReturned?: boolean;
  failedLegs?: Array<{ leg: string; status: number }>;
  error?: string;
}

/**
 * Account holder (or staff on their behalf) declines every outstanding repair
 * and has the bike sent back to the seller: the original job is cancelled and
 * its courier legs removed, and a return job is created already marked as
 * collected in the same warehouse bay.
 */
export const rejectRepairsAndReturnToSeller = async (
  orderId: string
): Promise<ReturnToSellerResult> => {
  const { data, error } = await supabase.functions.invoke('reject-repairs-return-to-seller', {
    body: { orderId },
  });

  if (error) {
    let parsed: any = null;
    try {
      parsed = await (error as any)?.context?.json?.();
    } catch {
      parsed = null;
    }
    return { success: false, error: parsed?.error || error.message };
  }

  return (data || { success: false, error: 'Return failed' }) as ReturnToSellerResult;
};

/**
 * Admin/mechanic override: mark a declined issue as approved by the receiver
 * (rather than the customer) so the work can go ahead and be billed to them.
 */
export const markIssueReceiverApproved = async (
  issueId: string,
  userId: string,
  userName: string
): Promise<void> => {
  const now = new Date().toISOString();
  const { error } = await supabase
    .from('inspection_issues')
    .update({
      status: 'approved',
      billing_party: 'receiver',
      receiver_approved_at: now,
      receiver_approved_source: 'staff',
      receiver_declined_at: null,
      customer_response: `Approved by receiver (recorded by ${userName})`,
      customer_responded_at: now,
      offered_to_receiver_at: now,
      offered_to_receiver_by_id: userId,
      offered_to_receiver_by_name: userName,
      updated_at: now,
    })
    .eq('id', issueId);
  if (error) throw error;
  void refreshReportForIssue(issueId);
  await reconcileForIssue(issueId);
};



/**
 * Creates a QuickBooks invoice for a receiver-billed repair issue.
 * The invoice is billed to the order's receiver (not the booking customer).
 */
export const createReceiverInspectionInvoice = async (
  issueId: string,
  inspectionId?: string
): Promise<{ invoiceNumber: string; invoiceId: string; invoiceUrl: string; totalAmount: number; alreadyExists?: boolean }> => {
  const { data, error } = await supabase.functions.invoke('create-receiver-inspection-invoice', {
    body: { issueId, ...(inspectionId ? { inspectionId } : {}) },
  });

  if (error) {
    let details = error.message;
    try {
      const ctx = (error as any)?.context;
      if (ctx?.text) details = await ctx.text();
    } catch {
      // keep the original message
    }
    throw new Error(details || 'Failed to create receiver invoice');
  }
  if (data?.error) throw new Error(data.error);
  return data;
};

/** Reverts a receiver approval back to a declined repair. */
export const undoIssueReceiverApproval = async (issueId: string): Promise<void> => {
  const { error } = await supabase
    .from('inspection_issues')
    .update({
      status: 'declined',

      billing_party: 'customer',
      receiver_approved_at: null,
      receiver_approved_source: null,
      customer_response: 'Declined',
      // Clear any invoice created for the receiver so it can be re-billed later if needed.
      invoice_number: null,
      invoice_id: null,
      invoice_url: null,
      invoiced_at: null,
      invoiced_by_id: null,
      invoiced_by_name: null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', issueId);
  if (error) throw error;
  await reconcileForIssue(issueId);
};

/**
 * Staff reversal: move a declined issue back to approved, billed to the
 * booking customer as normal (clears any receiver-offer traces).
 */
export const reinstateDeclinedIssue = async (
  issueId: string,
  userId: string,
  userName: string
): Promise<void> => {
  const now = new Date().toISOString();
  const { error } = await supabase
    .from('inspection_issues')
    .update({
      status: 'approved' as IssueStatus,
      billing_party: 'customer',
      receiver_approved_at: null,
      receiver_approved_source: null,
      receiver_declined_at: null,
      customer_response: `Approved (decline reversed by ${userName})`,
      customer_responded_at: now,
      updated_at: now,
    })
    .eq('id', issueId);
  if (error) throw error;
  pushIssueStatusToInspectaBike(issueId);
  void refreshReportForIssue(issueId);
};
