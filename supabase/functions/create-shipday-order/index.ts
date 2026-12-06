import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.41.0";
import { corsHeaders } from "../_shared/cors.ts";
import { initSentry, captureException } from "../_shared/sentry.ts";
import { ferryPartnerFor, legFerryRegion, ferryRegionLabel, ferryRegionOf, ferryRegionOfAddress, formatNiReceiverBlock, formatNiSenderBlock, niDirectionOf } from "../_shared/northernIreland.ts";
import { requireOpsAuth, createAuthErrorResponse } from "../_shared/auth.ts";
import { trackedFetch } from "../_shared/integrationLog.ts";
import { isRouteDate, isRouteTime, routeLegSchedule, shipdayLegBlock, shipdayLegBlockMessage } from "../_shared/shipdayLegRules.ts";


interface OrderRequest {
  orderNumber: string;
  customerName: string;
  customerAddress: string;
  customerEmail?: string;
  customerPhoneNumber: string;
  restaurantName: string;
  restaurantAddress: string;
  expectedPickupTime?: string;   // Start of time window
  expectedDeliveryTime?: string; // End of time window
  orderType?: string;
  expectedDeliveryDate?: string;
  expectedPickupDate?: string;
  deliveryInstruction?: string;
}

const isDateInBST = (dateStr: string): boolean => {
  const date = new Date(dateStr + 'T12:00:00Z');
  const year = date.getUTCFullYear();
  // BST starts: last Sunday of March at 01:00 UTC
  const marchLast = new Date(Date.UTC(year, 2, 31));
  const bstStart = new Date(Date.UTC(year, 2, 31 - marchLast.getUTCDay(), 1, 0, 0));
  // BST ends: last Sunday of October at 01:00 UTC
  const octLast = new Date(Date.UTC(year, 9, 31));
  const bstEnd = new Date(Date.UTC(year, 9, 31 - octLast.getUTCDay(), 1, 0, 0));
  return date >= bstStart && date < bstEnd;
};

const adjustTimeForShipday = (timeStr: string, dateStr: string): string => {
  if (!isDateInBST(dateStr)) return timeStr;
  // Subtract 1 hour so Shipday's BST display matches portal time
  const [hourStr, minuteStr] = timeStr.split(':');
  let hour = parseInt(hourStr, 10) - 1;
  if (hour < 0) hour = 0; // clamp to 00:00
  const minute = minuteStr || '00';
  const seconds = timeStr.split(':')[2] || '00';
  return `${hour.toString().padStart(2, '0')}:${minute}:${seconds}`;
};

const formatDateForShipday = (date: Date | null) => {
  if (!date) return undefined;
  
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const seconds = String(date.getSeconds()).padStart(2, '0');
  
  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
};

const formatDateOnly = (date: Date | null) => {
  if (!date) return undefined;
  
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  
  return `${year}-${month}-${day}`;
};

const formatTimeOnly = (date: Date | null) => {
  if (!date) return undefined;
  
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const seconds = "00";
  
  return `${hours}:${minutes}:${seconds}`;
};

serve(async (req) => {
  // Initialize Sentry for this request
  initSentry("create-shipday-order");
  
  if (req.method === "OPTIONS") {
    return new Response(null, { 
      status: 204,
      headers: corsHeaders 
    });
  }

  const auth = await requireOpsAuth(req, ['admin', 'route_planner']);
  if (!auth.success) {
    return createAuthErrorResponse(auth.error!, auth.status!);
  }

  try {
    let body;
    try {
      body = await req.json();
    } catch (e) {
      console.error("Error parsing request body:", e);
      return new Response(
        JSON.stringify({ error: "Invalid request body" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 400 }
      );
    }

    const { orderId, jobType, forceNorthernIreland, replace } = body;
    // Planner's home/work choice from the route builder (same shape as send-sendzen-whatsapp)
    const addressOverride = body?.addressOverride && typeof body.addressOverride === 'object' ? body.addressOverride : null;
    const ovAddress = addressOverride?.source === 'work' && typeof addressOverride.address === 'string' && addressOverride.address.trim()
      ? addressOverride.address.trim().slice(0, 300) : null;
    const ovNeighbour = typeof addressOverride?.neighbourNumber === 'string' ? addressOverride.neighbourNumber.slice(0, 50) : null;
    const ovNotes = [ovAddress ? `WORK ADDRESS: ${ovAddress}` : '', ovNeighbour ? `If no answer, try neighbour at ${ovNeighbour}` : ''].filter(Boolean).join(' | ');
    const shouldReplace = replace === true;
    // Route builder: the route's day (YYYY-MM-DD) and planned start (HH:MM) for this leg
    if (body?.scheduledDate !== undefined && !isRouteDate(body.scheduledDate)) {
      return new Response(
        JSON.stringify({ error: "scheduledDate must be YYYY-MM-DD" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 400 }
      );
    }
    if (body?.timeslot !== undefined && body.timeslot !== null && !isRouteTime(body.timeslot)) {
      return new Response(
        JSON.stringify({ error: "timeslot must be HH:MM" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 400 }
      );
    }
    if (body?.scheduledDate !== undefined && jobType !== "pickup" && jobType !== "delivery") {
      return new Response(
        JSON.stringify({ error: "scheduledDate needs a jobType" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 400 }
      );
    }
    const routeDate: string | null = isRouteDate(body?.scheduledDate) ? body.scheduledDate : null;
    const routeTime: string | null = isRouteTime(body?.timeslot) ? body.timeslot : null;

    if (!orderId) {
      return new Response(
        JSON.stringify({ error: "Order ID is required" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 400 }
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    const supabase = createClient(supabaseUrl, supabaseKey);

    const { data: order, error } = await supabase
      .from("orders")
      .select("*")
      .eq("id", orderId)
      .single();

    if (error || !order) {
      return new Response(
        JSON.stringify({ error: error?.message || "Order not found" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 404 }
      );
    }

    // Check if the order owner is a test account
    const { data: profile } = await supabase
      .from("profiles")
      .select("is_test_account")
      .eq("id", order.user_id)
      .single();

    if (profile?.is_test_account) {
      console.log("Skipping Shipday creation for test account");
      return new Response(
        JSON.stringify({ success: true, skipped: true, reason: "test_account" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 }
      );
    }

    // Cancelled orders, and legs that failed and haven't been given a new day,
    // must not go back onto Shipday (a driver would be sent out again).
    const blockedLegs: Array<{ leg: "pickup" | "delivery"; reason: string; message: string }> = [];
    for (const leg of ["pickup", "delivery"] as const) {
      if (jobType && jobType !== leg) continue;
      const block = shipdayLegBlock(order, leg, jobType === leg ? routeDate : null);
      if (block) blockedLegs.push({ leg, reason: block, message: shipdayLegBlockMessage(block, leg) });
    }
    if (blockedLegs.length > 0 && (jobType || blockedLegs.length === 2 || order.status === "cancelled")) {
      return new Response(
        JSON.stringify({ success: false, blocked: blockedLegs[0].reason, error: blockedLegs[0].message, blockedLegs }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 }
      );
    }
    const blockedLegSet = new Set(blockedLegs.map((b) => b.leg));

    const shipdayApiKey = Deno.env.get("SHIPDAY_API_KEY");
    
    if (!shipdayApiKey) {
      return new Response(
        JSON.stringify({ error: "Shipday API key is not configured" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 500 }
      );
    }

    const sender = order.sender;
    const receiver = order.receiver;

    const CITY_AIR_EXPRESS = ferryPartnerFor(order);
    const ferryRegionName = ferryRegionLabel(order).toUpperCase();
    const ferryAddress = `${CITY_AIR_EXPRESS.address.street}, ${CITY_AIR_EXPRESS.address.city}, ${CITY_AIR_EXPRESS.address.state} ${CITY_AIR_EXPRESS.address.zipCode}`;

    // Northern Ireland legs are always driven to/from the ferry hand-off in Manchester,
    // never to the Northern Irish address.
    //  - outbound (receiver in NI): the DELIVERY leg goes to the hand-off point
    //  - inbound (sender in NI): the PICKUP leg is collected from the hand-off point
    const niDirection = niDirectionOf(order);
    const niByPostcode = ferryRegionOfAddress(receiver?.address) !== null;
    const forcedNi = typeof forceNorthernIreland === "boolean" ? forceNorthernIreland : null;
    const isNI = forcedNi !== null ? forcedNi : (niDirection !== null || niByPostcode);
    const isInboundNI = isNI && (forcedNi === true ? niDirection === "inbound" : niDirection === "inbound");
    const isOutboundNI = isNI && !isInboundNI;

    console.log("NI routing decision:", JSON.stringify({
      isNI,
      direction: isInboundNI ? "inbound" : (isOutboundNI ? "outbound" : "none"),
      source: forcedNi !== null ? "request_override" : (niDirection ? "order_direction" : (niByPostcode ? "postcode" : "none")),
    }));

    // Each leg has its own hand-off partner: on Isle of Man ↔ Northern Ireland jobs
    // both ends go via a partner, and our van only moves the bike between the two.
    const fmtPartner = (p: any) => `${p.address.street}, ${p.address.city}, ${p.address.state} ${p.address.zipCode}`;
    const pickupRegion = isInboundNI ? ferryRegionOf(order) : (isNI ? legFerryRegion(order, true) : null);
    const deliveryRegion = isOutboundNI ? ferryRegionOf(order) : (isNI ? legFerryRegion(order, false) : null);
    const pickupFerry = isInboundNI || !!pickupRegion;
    const deliveryFerry = isOutboundNI || !!deliveryRegion;
    const PICKUP_PARTNER = pickupRegion ? ferryPartnerFor(pickupRegion) : CITY_AIR_EXPRESS;
    const DELIVERY_PARTNER = deliveryRegion ? ferryPartnerFor(deliveryRegion) : CITY_AIR_EXPRESS;
    const pickupRegionName = pickupRegion ? ferryRegionLabel(pickupRegion).toUpperCase() : ferryRegionName;
    const deliveryRegionName = deliveryRegion ? ferryRegionLabel(deliveryRegion).toUpperCase() : ferryRegionName;

    const senderAddress = pickupFerry
      ? fmtPartner(PICKUP_PARTNER)
      : `${sender.address.street}, ${sender.address.city}, ${sender.address.state} ${sender.address.zipCode}`;

    const receiverAddress = deliveryFerry
      ? fmtPartner(DELIVERY_PARTNER)
      : `${receiver.address.street}, ${receiver.address.city}, ${receiver.address.state} ${receiver.address.zipCode}`;

    // Parse timeslots and create 3-hour windows (same as send-timeslot-whatsapp)
    const parseTimeSlot = (timeslot: string | null | undefined): { start: string; end: string } => {
      if (!timeslot) {
        // Default to 09:00 if no timeslot set
        return { start: '09:00:00', end: '12:00:00' };
      }
      
      // Handle both "HH:MM" and "HH:MM:SS" formats
      const [hourStr, minuteStr] = timeslot.split(':');
      const hour = parseInt(hourStr, 10);
      const minute = parseInt(minuteStr, 10) || 0;
      
      const startTime = `${hour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}:00`;
      const endHour = Math.min(23, hour + 3); // 3-hour window, capped at 23:00
      const endTime = `${endHour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}:00`;
      
      return { start: startTime, end: endTime };
    };

    // Sent from a route: use the route's day (and its planned time unless the
    // customer already has a timeslot for that day) for this leg.
    const routeSchedule = routeDate && (jobType === "pickup" || jobType === "delivery")
      ? routeLegSchedule(order, jobType, routeDate, routeTime)
      : null;

    // Get the actual timeslots from the order
    const pickupWindow = parseTimeSlot(routeSchedule && jobType === "pickup" ? routeSchedule.timeslot : order.pickup_timeslot);
    const deliveryWindow = parseTimeSlot(routeSchedule && jobType === "delivery" ? routeSchedule.timeslot : order.delivery_timeslot);

    // Get DATE portion from scheduled dates, default to tomorrow if not set
    let expectedPickupDateFormatted: string;
    let expectedDeliveryDateFormatted: string;
    
    if (routeSchedule && jobType === "pickup") {
      expectedPickupDateFormatted = routeSchedule.date;
    } else if (order.scheduled_pickup_date) {
      expectedPickupDateFormatted = formatDateOnly(new Date(order.scheduled_pickup_date)) || '';
    } else {
      expectedPickupDateFormatted = formatDateOnly(new Date(Date.now() + 24 * 60 * 60 * 1000)) || '';
    }
    
    if (routeSchedule && jobType === "delivery") {
      expectedDeliveryDateFormatted = routeSchedule.date;
    } else if (order.scheduled_delivery_date) {
      expectedDeliveryDateFormatted = formatDateOnly(new Date(order.scheduled_delivery_date)) || '';
    } else {
      expectedDeliveryDateFormatted = formatDateOnly(new Date(Date.now() + 24 * 60 * 60 * 1000)) || '';
    }
    
    // Adjust times for BST so Shipday displays correctly
    pickupWindow.start = adjustTimeForShipday(pickupWindow.start, expectedPickupDateFormatted);
    pickupWindow.end = adjustTimeForShipday(pickupWindow.end, expectedPickupDateFormatted);
    deliveryWindow.start = adjustTimeForShipday(deliveryWindow.start, expectedDeliveryDateFormatted);
    deliveryWindow.end = adjustTimeForShipday(deliveryWindow.end, expectedDeliveryDateFormatted);
    
    console.log('Pickup timeslot from order:', order.pickup_timeslot, '-> Window (BST-adjusted):', pickupWindow);
    console.log('Delivery timeslot from order:', order.delivery_timeslot, '-> Window (BST-adjusted):', deliveryWindow);
    console.log('BST active for pickup date?', isDateInBST(expectedPickupDateFormatted));
    console.log('BST active for delivery date?', isDateInBST(expectedDeliveryDateFormatted));

    // Build comprehensive delivery instructions with all order details
    const bikeInfo = order.bike_brand && order.bike_model 
      ? `Bike: ${order.bike_brand} ${order.bike_model}` 
      : order.bike_brand 
        ? `Bike: ${order.bike_brand}` 
        : order.bike_model 
          ? `Bike: ${order.bike_model}` 
          : '';

    // Build common order details array
    const orderDetails = [];
    if (bikeInfo) orderDetails.push(bikeInfo);
    if (order.customer_order_number) orderDetails.push(`Order #: ${order.customer_order_number}`);
    if (order.collection_code) orderDetails.push(`eBay Code: ${order.collection_code}`);
    if (order.needs_payment_on_collection) orderDetails.push('Payment required on collection');
    if (order.is_ebay_order) orderDetails.push('eBay Order');
    if (order.is_bike_swap) orderDetails.push('Bike Swap');

    const baseDeliveryInstructions = order.delivery_instructions || '';
    const senderNotes = order.sender_notes || '';
    const pickupInstructions = [
      ...orderDetails,
      pickupFerry ? `${pickupRegionName} (inbound) — collect from the ferry hand-off point` : '',
      pickupFerry ? formatNiSenderBlock(sender, order.tracking_number, pickupRegion || ferryRegionOf(order)) : '',
      baseDeliveryInstructions,
      senderNotes
    ].filter(Boolean).join(' | ');
    
    const receiverNotes = order.receiver_notes || '';
    const deliveryInstructions = [
      ...orderDetails,
      deliveryFerry ? `${deliveryRegionName} — hand over at the ferry hand-off point` : '',
      deliveryFerry ? formatNiReceiverBlock(receiver, order.tracking_number, deliveryRegion || ferryRegionOf(order)) : '',
      baseDeliveryInstructions,
      receiverNotes
    ].filter(Boolean).join(' | ');


    const orderReference = order.tracking_number || orderId.substring(0, 8);

    // Create pickup order with correct timeslot window
    const pickupOrderData: OrderRequest = {
      orderNumber: `${orderReference}-PICKUP`,
      customerName: pickupFerry ? PICKUP_PARTNER.name : sender.name,
      customerPhoneNumber: pickupFerry ? PICKUP_PARTNER.phone : sender.phone,
      customerEmail: (pickupFerry ? PICKUP_PARTNER.email : sender.email) || undefined,
      customerAddress: (!pickupFerry && jobType === 'pickup' && ovAddress) || senderAddress,
      restaurantName: "Cycle Courier Co.",
      restaurantAddress: "Lawden road, birmingham, b100ad, united kingdom",
      orderType: "PICKUP",
      expectedPickupTime: pickupWindow.start,  // Start of 3-hour window
      expectedDeliveryTime: pickupWindow.end,  // End of 3-hour window
      expectedPickupDate: expectedPickupDateFormatted,
      expectedDeliveryDate: expectedPickupDateFormatted,
      deliveryInstruction: [jobType === 'pickup' && !pickupFerry ? ovNotes : '', pickupInstructions].filter(Boolean).join(' | ')
    };

    // Create delivery order with correct timeslot window
    const deliveryOrderData: OrderRequest = {
      orderNumber: `${orderReference}-DELIVERY`,
      customerName: deliveryFerry ? DELIVERY_PARTNER.name : receiver.name,
      customerPhoneNumber: deliveryFerry ? DELIVERY_PARTNER.phone : receiver.phone,
      customerEmail: (deliveryFerry ? DELIVERY_PARTNER.email : receiver.email) || undefined,
      customerAddress: (!deliveryFerry && jobType === 'delivery' && ovAddress) || receiverAddress,

      restaurantName: "Cycle Courier Co.",
      restaurantAddress: "Lawden road, birmingham, b100ad, united kingdom",
      orderType: "DELIVERY",
      expectedPickupTime: deliveryWindow.start,  // Start of 3-hour window
      expectedDeliveryTime: deliveryWindow.end,  // End of 3-hour window
      expectedDeliveryDate: expectedDeliveryDateFormatted,
      deliveryInstruction: [jobType === 'delivery' && !deliveryFerry ? ovNotes : '', deliveryInstructions].filter(Boolean).join(' | ')
    };

    const authHeader = `Basic ${shipdayApiKey}`;

    // Replacing a stale job (e.g. an inbound NI collection created against the
    // Northern Irish address instead of the ferry hand-off point): remove the old
    // Shipday job first so the corrected one is not a duplicate.
    if (shouldReplace) {
      const staleIds: string[] = [];
      if ((!jobType || jobType === "pickup") && order.shipday_pickup_id) {
        staleIds.push(String(order.shipday_pickup_id));
      }
      if ((!jobType || jobType === "delivery") && order.shipday_delivery_id) {
        staleIds.push(String(order.shipday_delivery_id));
      }
      for (const staleId of staleIds) {
        try {
          const del = await trackedFetch("shipday", "delete order", `https://api.shipday.com/orders/${staleId}`, {
            method: "DELETE",
            headers: { "Content-Type": "application/json", "Authorization": authHeader },
          });
          console.log(`Deleted stale Shipday job ${staleId}: HTTP ${del.status}`);
          if (!del.ok && del.status !== 404) {
            return new Response(
              JSON.stringify({ error: `Could not remove the existing Shipday job (HTTP ${del.status}). Nothing was changed.` }),
              { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 502 }
            );
          }
        } catch (e) {
          console.error("Error deleting stale Shipday job:", e instanceof Error ? e.message : "unknown");
          return new Response(
            JSON.stringify({ error: "Could not reach Shipday to remove the existing job. Nothing was changed." }),
            { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 502 }
          );
        }
      }
    }

    let pickupResponse = null;
    let pickupResponseData = null;
    let deliveryResponse = null;
    let deliveryResponseData = null;
    
    const createPickup = (!jobType || jobType === 'pickup') && !blockedLegSet.has('pickup');
    let createDelivery = (!jobType || jobType === 'delivery') && !blockedLegSet.has('delivery');

    // Box My Bike: never create the delivery leg on Shipday.
    // The 3rd-party courier handles delivery from our depot.
    if (order.is_box_my_bike === true || order.is_warehouse_storage === true) {
      if (jobType === 'delivery') {
        console.log("Skipping Shipday delivery for Box My Bike order");
        return new Response(
          JSON.stringify({ success: true, skipped: true, reason: "box_my_bike_delivery" }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 }
        );
      }
      createDelivery = false;
    }
    
    if (createPickup) {
      console.log("Creating Shipday pickup order");
      
      try {
        const response = await trackedFetch("shipday", "create order", "https://api.shipday.com/orders", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": authHeader
          },
          body: JSON.stringify(pickupOrderData)
        });
        
        const responseText = await response.text();
        console.log(`Shipday pickup API response status: ${response.status}`);
        
        try {
          pickupResponseData = responseText ? JSON.parse(responseText) : { status: response.status };
        } catch (e) {
          pickupResponseData = { 
            rawResponse: responseText,
            status: response.status,
            parseError: e instanceof Error ? e.message : 'Parse error'
          };
        }
        
        pickupResponse = response;
      } catch (e) {
        console.error("Error sending pickup request to Shipday:", e);
        pickupResponseData = {
          error: e instanceof Error ? e.message : 'Network error',
          networkError: true
        };
      }
    }
    
    if (createDelivery) {
      console.log("Creating Shipday delivery order");
      
      try {
        const response = await trackedFetch("shipday", "create order", "https://api.shipday.com/orders", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": authHeader
          },
          body: JSON.stringify(deliveryOrderData)
        });
        
        const responseText = await response.text();
        console.log(`Shipday delivery API response status: ${response.status}`);
        
        try {
          deliveryResponseData = responseText ? JSON.parse(responseText) : { status: response.status };
        } catch (e) {
          deliveryResponseData = { 
            rawResponse: responseText,
            status: response.status,
            parseError: e instanceof Error ? e.message : 'Parse error'
          };
        }
        
        deliveryResponse = response;
      } catch (e) {
        console.error("Error sending delivery request to Shipday:", e);
        deliveryResponseData = {
          error: e instanceof Error ? e.message : 'Network error',
          networkError: true
        };
      }
    }
    
    const pickupFailed = createPickup && (!pickupResponse || !pickupResponse.ok);
    const deliveryFailed = createDelivery && (!deliveryResponse || !deliveryResponse.ok);
    
    if (pickupFailed || deliveryFailed) {
      return new Response(
        JSON.stringify({ 
          error: "Failed to create orders in Shipday", 
          pickup_status: pickupResponse?.status,
          pickup_response: pickupResponseData,
          delivery_status: deliveryResponse?.status,
          delivery_response: deliveryResponseData
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 500 }
      );
    }
    
    const shipdayPickupId = createPickup && pickupResponseData ? 
                           (pickupResponseData?.orderId || 
                           `SD-P-${pickupResponseData?.id}` || 
                           pickupResponseData?.trackingNumber || 
                           `SD-P-${Date.now()}`) : null;
    
    const shipdayDeliveryId = createDelivery && deliveryResponseData ? 
                             (deliveryResponseData?.orderId || 
                             `SD-D-${deliveryResponseData?.id}` || 
                             deliveryResponseData?.trackingNumber || 
                             `SD-D-${Date.now()}`) : null;
    
    // Merge the references atomically so a concurrent webhook/reconcile write
    // can never drop the Shipday ids or the accumulated status history.
    const { error: updateError } = await supabase.rpc("apply_shipday_tracking", {
      p_order_id: orderId,
      p_pickup_id: createPickup && shipdayPickupId ? String(shipdayPickupId) : null,
      p_delivery_id: createDelivery && shipdayDeliveryId ? String(shipdayDeliveryId) : null,
      p_event: null,
      p_set_created_at: true,
    });

    if (updateError) {
      console.error("Failed to record Shipday references:", updateError.message);
      return new Response(
        JSON.stringify({ error: updateError.message }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 500 }
      );
    }

    return new Response(
      JSON.stringify({ 
        success: true, 
        message: "Orders created in Shipday successfully", 
        shipdayPickupId,
        shipdayDeliveryId,
        trackingNumber: order.tracking_number,
        scheduledDate: routeSchedule?.date ?? null,
        blockedLegs,
        pickup_response: pickupResponseData,
        delivery_response: deliveryResponseData
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 }
    );
  } catch (err) {
    console.error("Error processing request:", err);
    captureException(err as Error, { context: 'create_shipday_order_handler' });
    
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Internal server error" }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 500 }
    );
  }
});
