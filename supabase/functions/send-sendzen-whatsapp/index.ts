import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { Resend } from "https://esm.sh/resend@2.0.0";
import {
  ferryPartnerFor,
  ferryPartnerForLeg,
  isNorthernIrelandAddress,
  niDirectionOf,
  isFerryLeg,
  formatNiReceiverBlock,
  formatNiSenderBlock,
} from "../_shared/northernIreland.ts";
import { requireOpsAuth, createAuthErrorResponse } from "../_shared/auth.ts";
import { mirrorWhatsAppOutbound } from "../_shared/csMirror.ts";
import { trackResend, trackedFetch, providerRequestId } from "../_shared/integrationLog.ts";
import { sendSms, fitSms } from "../_shared/divergentSms.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type JobType = "pickup" | "delivery";

// BST adjustment: Shipday treats time strings as UTC and adds the company's BST
// offset for display, so during BST we subtract 1h from the outgoing time.
function isDateInBST(dateStr: string): boolean {
  const date = new Date(dateStr + "T12:00:00Z");
  const year = date.getUTCFullYear();
  const marchLast = new Date(Date.UTC(year, 2, 31));
  const bstStart = new Date(Date.UTC(year, 2, 31 - marchLast.getUTCDay(), 1, 0, 0));
  const octLast = new Date(Date.UTC(year, 9, 31));
  const bstEnd = new Date(Date.UTC(year, 9, 31 - octLast.getUTCDay(), 1, 0, 0));
  return date >= bstStart && date < bstEnd;
}

function adjustTimeForShipday(timeStr: string, dateStr: string): string {
  if (!isDateInBST(dateStr)) return timeStr;
  const parts = timeStr.split(":");
  let hour = parseInt(parts[0], 10) - 1;
  if (hour < 0) hour = 0;
  const minute = parts[1] || "00";
  const seconds = parts[2] || "00";
  return `${hour.toString().padStart(2, "0")}:${minute}:${seconds}`;
}

interface RelatedJob {
  orderId: string;
  jobType: JobType;
}

interface SendZenRequest {
  orderId: string;
  type: "collection_timeslots" | "delivery_timeslot" | "grouped_timeslot" | "review" | "connection_check";
  recipientType: "sender" | "receiver";
  deliveryTime?: string; // "HH:MM"
  collectionJobList?: string;
  deliveryJobList?: string;
  relatedJobs?: RelatedJob[];
  /** Alternate (work) address / neighbour details chosen for these stops */
  addressOverrides?: AddressOverride[];
  /** Wait for the email and Shipday outcome and return each channel's own result. */
  waitForChannels?: boolean;
}

type ShipdayJobResult = { orderId: string; jobType: JobType; status: string };
type EmailResult = { status: "sent" | "skipped" | "failed"; reason?: string };

interface AddressOverride {
  orderId: string;
  jobType: JobType;
  address?: string;
  source?: "home" | "work";
  neighbourNumber?: string | null;
}

function findOverride(
  overrides: AddressOverride[] | undefined,
  orderId: string,
  jobType: JobType,
): AddressOverride | undefined {
  return overrides?.find((o) => o.orderId === orderId && o.jobType === jobType);
}

function formatDateForTemplate(dateStr: string): string {
  const date = new Date(dateStr);
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const day = date.getUTCDate();
  const localDate = new Date(year, month, day);
  return localDate.toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function calculateEndTime(startTime: string): string {
  const [h, m] = startTime.split(":").map(Number);
  const endHour = Math.min(23, h + 3);
  return `${String(endHour).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function normalizePhone(phone: string): string {
  const digits = phone.replace(/[^\d]/g, "");
  return `+${digits}`;
}

function safeString(v: unknown): string {
  return typeof v === "string" ? v : "";
}

function normalizeAddress(contact: any): string {
  const street = safeString(contact?.address?.street);
  const city = safeString(contact?.address?.city);
  const state = safeString(contact?.address?.state);
  const zip = safeString(contact?.address?.zipCode);
  return [street, city, `${state} ${zip}`.trim()].filter(Boolean).join(", ");
}

function addMinutesToHHMM(timeHHMM: string, minutesToAdd: number) {
  const [h, m] = timeHHMM.split(":").map(Number);
  if (
    Number.isNaN(h) ||
    Number.isNaN(m) ||
    h < 0 ||
    h > 23 ||
    m < 0 ||
    m > 59
  ) {
    throw new Error(`Invalid time (HH:MM): ${timeHHMM}`);
  }

  const total = h * 60 + m + minutesToAdd;
  const dayOffset = Math.floor(total / (24 * 60));
  const minsInDay = ((total % (24 * 60)) + 24 * 60) % (24 * 60);
  const hh = String(Math.floor(minsInDay / 60)).padStart(2, "0");
  const mm = String(minsInDay % 60).padStart(2, "0");
  return { hhmmss: `${hh}:${mm}:00`, dayOffset };
}

function toUTCYYYYMMDD(dateStr: string): string {
  const dt = new Date(dateStr);
  if (Number.isNaN(dt.getTime())) throw new Error(`Invalid date: ${dateStr}`);
  return dt.toISOString().slice(0, 10);
}

function addDaysToUTCYYYYMMDD(yyyyMmDd: string, days: number) {
  const [y, mo, d] = yyyyMmDd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function determinePrimaryJobType(recipientType: "sender" | "receiver"): JobType {
  return recipientType === "sender" ? "pickup" : "delivery";
}

/** Northern Ireland legs are handed over in Manchester, never driven to/from NI. */
function isNiOrder(o: any): boolean {
  return niDirectionOf(o) !== null;
}

/** True when the leg for this recipient happens at the ferry hand-off point. */
function isFerryRecipient(o: any, recipientType: "sender" | "receiver"): boolean {
  return isFerryLeg(o, recipientType === "sender");
}

/** Contact we message / send to Shipday for a delivery leg on an NI order. */
function niHandoffContact(o?: any, isPickup?: boolean) {
  const CITY_AIR_EXPRESS = typeof isPickup === "boolean" ? ferryPartnerForLeg(o, isPickup) : ferryPartnerFor(o);
  return {
    name: CITY_AIR_EXPRESS.name,
    phone: CITY_AIR_EXPRESS.phone,
    email: CITY_AIR_EXPRESS.email,
    address: { ...CITY_AIR_EXPRESS.address },
  };
}

/** Resolve the contact for a leg — the ferry hand-off on whichever side is in NI. */
function resolveLegContact(o: any, isPickup: boolean) {
  if (isFerryLeg(o, isPickup)) return niHandoffContact(o, isPickup);
  return isPickup ? o?.sender : o?.receiver;
}

// ---- Background: Update Shipday (exact copy of send-timeslot-whatsapp logic) ----
async function updateShipday(
  order: any,
  recipientType: "sender" | "receiver",
  deliveryTime: string,
  relatedJobs: RelatedJob[] | undefined,
  supabase: any,
  addressOverrides?: AddressOverride[],
): Promise<ShipdayJobResult[] | null> {
  console.log("--- Starting Shipday operation ---");

  const shipdayApiKey = Deno.env.get("SHIPDAY_API_KEY");
  if (!shipdayApiKey) { console.error("Shipday API key not configured"); return null; }

  const primaryJobType = determinePrimaryJobType(recipientType);
  const jobsToUpdate: Array<{ orderRecord: any; jobType: JobType; isPrimary: boolean }> = [
    { orderRecord: order, jobType: primaryJobType, isPrimary: true },
  ];

  if (relatedJobs?.length) {
    for (const r of relatedJobs) {
      const { data: relatedOrder, error: relatedError } = await supabase
        .from("orders").select("*").eq("id", r.orderId).single();

      if (relatedError || !relatedOrder) {
        console.error(`Failed to fetch related order ${r.orderId}:`, relatedError);
        continue;
      }

      jobsToUpdate.push({
        orderRecord: relatedOrder,
        jobType: r.jobType,
        isPrimary: false,
      });
    }
  }

  console.log(`Updating Shipday for ${jobsToUpdate.length} job(s)...`);

  const shipdayResults: any[] = [];

  // Calculate timeslot start/end safely (handles midnight rollover)
  const start = addMinutesToHHMM(deliveryTime, 0);
  const end = addMinutesToHHMM(deliveryTime, 180);

  for (const item of jobsToUpdate) {
    const orderToUpdate = item.orderRecord;
    const jobType: JobType = item.jobType;
    const isPickup = jobType === "pickup";

    const shipdayId = isPickup
      ? orderToUpdate.shipday_pickup_id
      : orderToUpdate.shipday_delivery_id;

    if (!shipdayId) {
      console.log(`Skipping order ${orderToUpdate.id} (${jobType}): no shipday_${jobType === "pickup" ? "pickup" : "delivery"}_id`);
      shipdayResults.push({
        orderId: orderToUpdate.id,
        jobType,
        status: "no_shipday_id",
      });
      continue;
    }

    const scheduledRaw = isPickup
      ? orderToUpdate.scheduled_pickup_date
      : orderToUpdate.scheduled_delivery_date;

    if (!scheduledRaw) {
      console.log(`Skipping order ${orderToUpdate.id} (${jobType}): no scheduled_${jobType === "pickup" ? "pickup" : "delivery"}_date`);
      shipdayResults.push({
        orderId: orderToUpdate.id,
        jobType,
        status: "no_scheduled_date",
      });
      continue;
    }

    const scheduledUTCDate = toUTCYYYYMMDD(scheduledRaw);
    const expectedPickupTime = start.hhmmss;
    const expectedDeliveryTime = end.hhmmss;

    // If end time rolls into next day, roll expectedDeliveryDate
    const expectedDeliveryDate =
      end.dayOffset === 0
        ? scheduledUTCDate
        : addDaysToUTCYYYYMMDD(scheduledUTCDate, end.dayOffset);

    const jobContact = resolveLegContact(orderToUpdate, isPickup);
    const jobNotes = isPickup ? orderToUpdate.sender_notes : orderToUpdate.receiver_notes;

    // Build delivery instructions
    const bikeInfo =
      orderToUpdate.bike_brand && orderToUpdate.bike_model
        ? `Bike: ${orderToUpdate.bike_brand} ${orderToUpdate.bike_model}`
        : orderToUpdate.bike_brand
          ? `Bike: ${orderToUpdate.bike_brand}`
          : orderToUpdate.bike_model
            ? `Bike: ${orderToUpdate.bike_model}`
            : "";

    const orderDetails: string[] = [];
    if (bikeInfo) orderDetails.push(bikeInfo);
    if (orderToUpdate.customer_order_number)
      orderDetails.push(`Order #: ${orderToUpdate.customer_order_number}`);
    if (orderToUpdate.collection_code)
      orderDetails.push(`eBay Code: ${orderToUpdate.collection_code}`);
    if (orderToUpdate.needs_payment_on_collection)
      orderDetails.push("Payment required on collection");
    if (orderToUpdate.is_ebay_order) orderDetails.push("eBay Order");
    if (orderToUpdate.is_bike_swap) orderDetails.push("Bike Swap");

    const baseDeliveryInstructions = orderToUpdate.delivery_instructions || "";
    const allInstructions = [
      ...orderDetails,
      baseDeliveryInstructions,
      jobNotes,
    ]
      .filter(Boolean)
      .join(" | ");

    // Ferry legs are always the hand-off depot — ignore any customer work address / neighbour
    const jobOverride = isFerryLeg(orderToUpdate, isPickup) ? undefined : findOverride(addressOverrides, orderToUpdate.id, jobType);
    const overrideAddress =
      jobOverride?.source === "work" && jobOverride.address ? jobOverride.address : null;
    const overrideInstructions = [
      overrideAddress ? `WORK ADDRESS: ${overrideAddress}` : "",
      jobOverride?.neighbourNumber
        ? `If no answer, try neighbour at ${jobOverride.neighbourNumber}`
        : "",
    ].filter(Boolean).join(" | ");

    const requestBody = {
      orderNumber:
        orderToUpdate.tracking_number ||
        `${orderToUpdate.id.substring(0, 8)}-UPDATE`,
      customerName: jobContact?.name,
      customerAddress: overrideAddress || normalizeAddress(jobContact),
      customerEmail: jobContact?.email,
      customerPhoneNumber: jobContact?.phone,
      restaurantName: "Cycle Courier Co.",
      restaurantAddress: "Lawden road, birmingham, b100ad, united kingdom",
      expectedPickupTime: adjustTimeForShipday(expectedPickupTime, expectedDeliveryDate),
      expectedDeliveryTime: adjustTimeForShipday(expectedDeliveryTime, expectedDeliveryDate),
      expectedDeliveryDate,
      deliveryInstruction: [overrideInstructions, allInstructions].filter(Boolean).join(" | "),
    };

    console.log("Shipday update payload:", {
      orderId: orderToUpdate.id,
      jobType,
      shipdayId,
      scheduledRaw,
      scheduledUTCDate,
      expectedPickupTime,
      expectedDeliveryTime,
      expectedDeliveryDate,
    });

    try {
      const shipdayUrl = `https://api.shipday.com/order/edit/${shipdayId}`;

      const shipdayResponse = await trackedFetch("shipday", "update order", shipdayUrl, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Basic ${shipdayApiKey}`,
        },
        body: JSON.stringify(requestBody),
      });

      if (shipdayResponse.ok) {
        shipdayResults.push({
          orderId: orderToUpdate.id,
          jobType,
          shipdayId,
          status: "success",
        });
      } else {
        const responseText = await shipdayResponse.text();
        shipdayResults.push({
          orderId: orderToUpdate.id,
          jobType,
          shipdayId,
          status: "failed",
          error: responseText,
        });
      }
    } catch (e: any) {
      shipdayResults.push({
        orderId: orderToUpdate.id,
        jobType,
        shipdayId,
        status: "error",
        error: e?.message || "Unknown error",
      });
    }
  }

  console.log("Shipday operation results:", shipdayResults);
  console.log("Shipday operation result:", shipdayResults.some((r) => r.status === "success") ? "SUCCESS" : "FAILED");
  return shipdayResults.map((r) => ({ orderId: String(r.orderId), jobType: r.jobType, status: String(r.status) }));
}

// ---- Background: Send Email via Resend ----
async function sendEmail(
  order: any,
  contact: any,
  recipientType: "sender" | "receiver",
  type: string,
  deliveryTime: string | undefined,
  scheduledDate: string | undefined,
  collectionJobList: string | undefined,
  deliveryJobList: string | undefined,
  niDeliveryOrders?: any[],
): Promise<EmailResult> {
  const resendApiKey = Deno.env.get("RESEND_API_KEY");
  if (!resendApiKey) { console.error("Resend API key not configured"); return { status: "failed", reason: "not_configured" }; }
  if (!contact?.email) { console.log("No email for recipient, skipping"); return { status: "skipped", reason: "no_email" }; }

  const resend = trackResend(new Resend(resendApiKey), "timeslot email");

  if (type === "review") {
    // No email for review messages
    return { status: "skipped", reason: "not_needed" };
  }

  if (!deliveryTime || !scheduledDate) { console.log("Missing time/date for email"); return { status: "failed", reason: "missing_time" }; }

  const formattedDate = formatDateForTemplate(scheduledDate);
  const startTime = deliveryTime;
  const endTime = calculateEndTime(deliveryTime);

  let emailSubject: string;
  let emailHtml: string;

  if (type === "grouped_timeslot") {
    emailSubject = "Your Bike Deliveries and Collections have been Scheduled";

    const hasCollections = !!(collectionJobList && collectionJobList.trim());
    const hasDeliveries = !!(deliveryJobList && deliveryJobList.trim());

    let itemsHtml = "";
    if (hasCollections) {
      itemsHtml += `<p><strong>Collections: ${collectionJobList}</strong></p>\n`;
    }
    if (hasDeliveries) {
      itemsHtml += `<p><strong>Deliveries: ${deliveryJobList}</strong></p>\n`;
    }

    const collectionInstructions = hasCollections ? `
      <div style="border-left: 4px solid #ffa500; padding-left: 16px; margin: 20px 0; background-color: #fff8f0; padding: 16px; border-radius: 4px;">
        <p style="margin: 0 0 10px 0; font-weight: bold; color: #e67e22;">📦 Collection Instructions</p>
        <ul style="margin: 0; padding-left: 20px; color: #2c3e50;">
          <li style="margin-bottom: 8px;">Please ensure the pedals have been removed from the bikes we are collecting and placed in a secure bag</li>
          <li style="margin-bottom: 8px;">Any other accessories should also be placed in the bag</li>
          <li style="margin-bottom: 0;">Make sure the bag is securely attached to the bike to avoid any loss</li>
        </ul>
      </div>
    ` : "";

    // Collect every NI delivery order in this grouped stop (primary + related),
    // deduped by id, so the ferry contact sees ALL final destinations.
    const niOrders: any[] = [];
    const seenNiIds = new Set<string>();
    for (const o of [order, ...(niDeliveryOrders || [])]) {
      if (!o || !isNiOrder(o)) continue;
      const id = String(o.id);
      if (seenNiIds.has(id)) continue;
      seenNiIds.add(id);
      niOrders.push(o);
    }

    const niBlocksHtml = niOrders.length
      ? `<p style="font-weight: bold; margin-top: 20px;">Final destination${niOrders.length > 1 ? "s" : ""}:</p>` +
        niOrders
          .map(
            (o) =>
              `<pre style="font-family: Arial, sans-serif; white-space: pre-wrap; background-color: #f5f5f5; padding: 16px; border-radius: 8px; margin-bottom: 12px;">${
                niDirectionOf(o) === "inbound"
                  ? formatNiSenderBlock(o.sender, o.tracking_number)
                  : formatNiReceiverBlock(o.receiver, o.tracking_number)
              }</pre>`,
          )
          .join("\n")
      : "";

    emailHtml = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; background-color: #ffffff; padding: 20px;">
        <h2>Dear ${contact.name || "Customer"},</h2>
        <p>We are due to be with you on <strong>${formattedDate}</strong> between <strong>${startTime}</strong> and <strong>${endTime}</strong>.</p>
        ${itemsHtml}
        ${
          niBlocksHtml && isFerryRecipient(order, recipientType)
            ? niBlocksHtml
            : `<p>You will receive a text with a live tracking link once the driver is on his way.</p>`
        }
        ${collectionInstructions}
        <p style="margin-top: 30px; font-weight: bold;">Thank you!</p>
        <p><strong>Cycle Courier Co.</strong></p>
      </div>
    `;
  } else {
    // Individual timeslot (collection_timeslots or delivery_timeslot)
    const isCollection = type === "collection_timeslots";
    const bikeBrand = order.bike_brand || "bike";
    const bikeModel = order.bike_model || "";

    const orderNo = order.customer_order_number ? String(order.customer_order_number) : "";
    emailSubject = `Your ${bikeBrand} ${isCollection ? "collection" : "delivery"} has been scheduled - ${order.tracking_number || ""}${orderNo ? ` (Order #: ${orderNo})` : ""}`;

    emailHtml = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; background-color: #ffffff; padding: 20px;">
        <h2>Dear ${contact.name || "Customer"},</h2>
        <p>Your <strong>${bikeBrand} ${bikeModel}</strong> ${isCollection ? "Collection" : "Delivery"} has been scheduled for:</p>
        ${orderNo ? `<p>Order #: <strong>${orderNo}</strong></p>` : ""}
        <div style="background-color: #f5f5f5; padding: 20px; border-radius: 8px; margin: 20px 0;">
          <p style="margin: 0; font-size: 18px;"><strong>${formattedDate}</strong></p>
          <p style="margin: 5px 0; font-size: 16px;">Between <strong>${startTime}</strong> and <strong>${endTime}</strong></p>
        </div>
        ${
          isFerryLeg(order, isCollection)
            ? `<pre style="font-family: Arial, sans-serif; white-space: pre-wrap; background-color: #f5f5f5; padding: 16px; border-radius: 8px;">${
                isCollection
                  ? formatNiSenderBlock(order.sender, order.tracking_number)
                  : formatNiReceiverBlock(order.receiver, order.tracking_number)
              }</pre>`
            : `<p>You will receive a text with a live tracking link once the driver is on their way.</p>`
        }
        ${isCollection ? `
          <div style="border-left: 4px solid #ffa500; padding-left: 16px; margin: 20px 0; background-color: #fff8f0; padding: 16px; border-radius: 4px;">
            <p style="margin: 0 0 10px 0; font-weight: bold; color: #e67e22;">📦 Collection Instructions</p>
            <ul style="margin: 0; padding-left: 20px; color: #2c3e50;">
              <li style="margin-bottom: 8px;">Please ensure the pedals have been removed from the bike and placed in a secure bag</li>
              <li style="margin-bottom: 8px;">Any other accessories should also be placed in the bag</li>
              <li style="margin-bottom: 0;">Make sure the bag is securely attached to the bike to avoid any loss</li>
            </ul>
          </div>
        ` : ""}
        <p style="margin-top: 30px;">Thank you!</p>
        <p><strong>Cycle Courier Co.</strong></p>
      </div>
    `;
  }

  try {
    const emailData = await resend.emails.send({
      from: "CCC - Cycle Courier Co. <Ccc@notification.cyclecourierco.com>",
      to: [contact.email],
      subject: emailSubject,
      html: emailHtml,
      reply_to: "Info@cyclecourierco.com",
      tags: [
        { name: "email_type", value: "timeslot" },
        { name: "side", value: recipientType },
        { name: "order_id", value: String(order?.id ?? "") },
      ],
    });
    const emailError = (emailData as any)?.error;
    if (emailError) {
      console.error("Email send rejected:", emailError?.name || "resend_error");
      return { status: "failed", reason: String(emailError?.name || "rejected").slice(0, 60) };
    }
    if ((emailData as any)?.data?.id === "skipped-by-email-centre") {
      return { status: "skipped", reason: "switched_off" };
    }
    console.log("Email sent successfully:", JSON.stringify(emailData));

    // Log initial "sent" event so the UI badge appears immediately,
    // before Resend's webhook fires.
    const sentEmailId = (emailData as any)?.data?.id ?? (emailData as any)?.id ?? null;
    if (sentEmailId && order?.id) {
      try {
        const supaUrl = Deno.env.get("SUPABASE_URL");
        const svcKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
        if (supaUrl && svcKey) {
          await fetch(`${supaUrl}/rest/v1/email_delivery_events`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              apikey: svcKey,
              Authorization: `Bearer ${svcKey}`,
              Prefer: "return=minimal",
            },
            body: JSON.stringify({
              resend_email_id: sentEmailId,
              recipient: contact.email,
              event_type: "sent",
              order_id: order.id,
              side: recipientType,
              email_type: "timeslot",
              payload: { source: "send-sendzen-whatsapp" },
            }),
          });
        }
      } catch (logErr) {
        console.error("Failed to log sendzen timeslot sent event:", logErr);
      }
    }
    return { status: "sent" };
  } catch (e: any) {
    console.error("Email send error:", e?.message);
    return { status: "failed", reason: "send_error" };
  }
}

serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const auth = await requireOpsAuth(req, ['admin', 'route_planner', 'loader']);
  if (!auth.success) {
    return createAuthErrorResponse(auth.error!, auth.status!);
  }

  try {
    const {
      orderId,
      type,
      recipientType,
      deliveryTime,
      collectionJobList,
      deliveryJobList,
      relatedJobs,
      addressOverrides,
      waitForChannels,
    }: SendZenRequest = await req.json();

    console.log(`SendZen request: type=${type}, orderId=${orderId}, recipientType=${recipientType}`);

    const sendzenApiKey = Deno.env.get("SENDZEN_API_KEY");
    if (!sendzenApiKey) {
      return new Response(
        JSON.stringify({ error: "SendZen API key not configured" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Connection check: posts an empty message to SendZen. Nothing can be delivered
    // (there is no recipient), but the answer shows whether the key is accepted and
    // carries SendZen's request reference for their support team.
    if (type === "connection_check") {
      const res = await trackedFetch("whatsapp", "connection check", "https://api.sendzen.io/v1/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${sendzenApiKey}` },
        body: "{}",
      });
      const ref = providerRequestId(res);
      const text = (await res.text()).slice(0, 300);
      return new Response(
        JSON.stringify({
          keyAccepted: res.status !== 401 && res.status !== 403,
          status: res.status,
          requestId: ref?.id ?? null,
          requestIdHeader: ref?.header ?? null,
          response: text,
          checkedAt: new Date().toISOString(),
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Initialize Supabase client
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    );

    // Fetch the order
    const { data: order, error: orderError } = await supabase
      .from("orders")
      .select("*")
      .eq("id", orderId)
      .single();

    if (orderError || !order) {
      console.error("Order not found:", orderError);
      return new Response(
        JSON.stringify({ error: "Order not found" }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Get contact based on recipientType
    const primaryIsNiDelivery = isFerryRecipient(order, recipientType);
    if (primaryIsNiDelivery) {
      console.log("NI ferry leg — messaging ferry hand-off contact instead of the customer");
    }
    const contact = primaryIsNiDelivery
      ? niHandoffContact(order)
      : (recipientType === "sender" ? order.sender : order.receiver);
    if (!contact?.phone) {
      return new Response(
        JSON.stringify({ error: `No phone number found for ${recipientType}` }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const phone = normalizePhone(contact.phone);
    const fromNumber = "441217980767";

    // Scheduled date for email/Shipday
    const scheduledDate = recipientType === "sender"
      ? order.scheduled_pickup_date
      : order.scheduled_delivery_date;

    // Build the SendZen API request based on template type
    let sendzenBody: any;

    if (type === "collection_timeslots" || type === "delivery_timeslot") {
      if (!scheduledDate || !deliveryTime) {
        return new Response(
          JSON.stringify({ error: "Missing scheduled date or delivery time" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const formattedDate = formatDateForTemplate(scheduledDate);
      const startTime = deliveryTime;
      const endTime = calculateEndTime(deliveryTime);
      const bikeBrand = order.bike_brand || "bike";
      const bikeModel = `${order.bike_model || ""}${order.customer_order_number ? ` (Order #: ${order.customer_order_number})` : ""}`.trim();
      const trackingUrl = order.tracking_number
        ? `https://cyclecourierco.com/tracking/${order.tracking_number}`
        : "https://cyclecourierco.com";

      sendzenBody = {
        to: phone,
        from: fromNumber,
        type: "template",
        template: {
          name: type,
          lang_code: "en_GB",
          components: [
            {
              type: "body",
              parameters: [
                { type: "text", text: contact.name || "Customer", parameter_name: "contact_name" },
                { type: "text", text: bikeBrand, parameter_name: "bike_brand" },
                { type: "text", text: bikeModel, parameter_name: "bike_model" },
                { type: "text", text: formattedDate, parameter_name: "date" },
                { type: "text", text: startTime, parameter_name: "start_time" },
                { type: "text", text: endTime, parameter_name: "end_time" },
              ],
            },
            {
              type: "button",
              sub_type: "url",
              index: 0,
              parameters: [
                { type: "text", text: trackingUrl, parameter_name: "tracking_url" },
              ],
            },
          ],
        },
      };
    } else if (type === "grouped_timeslot") {
      if (!scheduledDate || !deliveryTime) {
        return new Response(
          JSON.stringify({ error: "Missing scheduled date or delivery time" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const formattedDate = formatDateForTemplate(scheduledDate);
      const startTime = deliveryTime;
      const endTime = calculateEndTime(deliveryTime);

      sendzenBody = {
        to: phone,
        from: fromNumber,
        type: "template",
        template: {
          name: "grouped_timeslot",
          lang_code: "en_GB",
          components: [
            {
              type: "body",
              parameters: [
                { type: "text", text: contact.name || "Customer", parameter_name: "contact_name" },
                { type: "text", text: formattedDate, parameter_name: "date" },
                { type: "text", text: startTime, parameter_name: "start_time" },
                { type: "text", text: endTime, parameter_name: "end_time" },
                { type: "text", text: collectionJobList || "No collections", parameter_name: "collection_job_list" },
                { type: "text", text: deliveryJobList || "No deliveries", parameter_name: "delivery_job_list" },
              ],
            },
          ],
        },
      };
    } else if (type === "review") {
      sendzenBody = {
        to: phone,
        from: fromNumber,
        type: "template",
        template: {
          name: "review",
          lang_code: "en_GB",
          components: [
            {
              type: "body",
              parameters: [
                { type: "text", text: contact.name || "Customer", parameter_name: "customer_name" },
              ],
            },
          ],
        },
      };
    } else {
      return new Response(
        JSON.stringify({ error: `Unknown template type: ${type}` }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log("Sending SendZen request:", JSON.stringify({ template: type, to: phone }));

    // Send WhatsApp synchronously so we get a real success/failure signal
    let sendzenSuccess = false;
    let sendzenResponseText = "";
    let sendzenStatus: number | null = null;
    let sendzenRef: { header: string; id: string } | null = null;
    try {
      const sendzenRes = await trackedFetch("whatsapp", "send template", "https://api.sendzen.io/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${sendzenApiKey}`,
        },
        body: JSON.stringify(sendzenBody),
      });
      sendzenResponseText = await sendzenRes.text();
      sendzenSuccess = sendzenRes.ok;
      sendzenStatus = sendzenRes.status;
      sendzenRef = providerRequestId(sendzenRes);
      console.log("SendZen send complete:", sendzenRes.status, sendzenResponseText, sendzenRef ? `${sendzenRef.header}=${sendzenRef.id}` : "no request id header");
    } catch (err: any) {
      console.error("SendZen send failed:", err?.message);
      sendzenResponseText = err?.message || "fetch error";
    }

    const mirrorText = type === "review"
      ? `[Automated: review request] Hi ${contact.name || "Customer"}, how did we do? Please leave us a review.`
      : `[Automated: ${type.replace(/_/g, " ")}] ${scheduledDate ? formatDateForTemplate(scheduledDate) : ""}${deliveryTime ? ` ${deliveryTime}–${calculateEndTime(deliveryTime)}` : ""}${order.tracking_number ? ` · ${order.tracking_number}` : ""}`.trim();
    await mirrorWhatsAppOutbound(supabase, { phone, text: mirrorText, ok: sendzenSuccess, respText: sendzenSuccess || !sendzenRef ? sendzenResponseText : `${sendzenResponseText.slice(0, 200)} (request id ${sendzenRef.id})`, orderId, name: contact.name || null });

    // For grouped stops, fetch the other delivery-leg orders so the email can
    // list every final destination (NI ferry hand-off carries multiple bikes).
    let relatedDeliveryOrders: any[] = [];
    if (type === "grouped_timeslot" && relatedJobs?.length) {
      const deliveryIds = relatedJobs
        .filter((r) => r.jobType === "delivery" && r.orderId && r.orderId !== orderId)
        .map((r) => r.orderId);
      if (deliveryIds.length) {
        const { data: relatedOrders, error: relatedErr } = await supabase
          .from("orders")
          .select("*")
          .in("id", deliveryIds);
        if (relatedErr) {
          console.error("Failed to fetch related delivery orders for email");
        } else {
          relatedDeliveryOrders = relatedOrders || [];
        }
      }
    }

    // Timeslot SMS alongside WhatsApp (skipped for review and test accounts)
    const sendTimeslotSms = async () => {
      if (type === "review" || !deliveryTime || !scheduledDate) return;
      if (order.user_id) {
        const { data: prof } = await supabase.from("profiles").select("is_test_account").eq("id", order.user_id).maybeSingle();
        if (prof?.is_test_account) return;
      }
      const d = new Date(scheduledDate);
      const day = new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
        .toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
      const leg = type === "grouped_timeslot" ? "collection/delivery" : type === "collection_timeslots" ? "collection" : "delivery";
      const link = order.tracking_number ? `https://cyclecourierco.com/tracking/${order.tracking_number}` : undefined;
      await sendSms(supabase, {
        phone: contact.phone,
        content: fitSms(`Cycle Courier Co: your bike ${leg} is booked for ${day}, ${deliveryTime}-${calculateEndTime(deliveryTime)}.${link ? " Track:" : ""}`, link),
        orderId: order.id, type, side: recipientType,
        idempotencyKey: `${order.id}-${type}-${recipientType}-${scheduledDate}-${deliveryTime}`,
      });
    };

    // Shipday, email and SMS each run whatever WhatsApp did: one channel failing
    // must never stop, or be reported as, another.
    const shipdayRun: Promise<ShipdayJobResult[] | null> = type !== "review" && deliveryTime
      ? updateShipday(order, recipientType, deliveryTime, relatedJobs, supabase, addressOverrides)
      : Promise.resolve([]);
    const emailRun: Promise<EmailResult> = type !== "review"
      ? sendEmail(order, contact, recipientType, type, deliveryTime, scheduledDate, collectionJobList, deliveryJobList, relatedDeliveryOrders)
      : Promise.resolve({ status: "skipped", reason: "not_needed" });

    const whatsapp = {
      success: sendzenSuccess,
      status: sendzenStatus,
      requestId: sendzenRef?.id ?? null,
      requestIdHeader: sendzenRef?.header ?? null,
      error: sendzenSuccess ? null : sendzenResponseText.slice(0, 200),
    };

    let channels: Record<string, unknown> | undefined;
    if (waitForChannels) {
      // The caller wants the real outcome of each channel (route send report).
      EdgeRuntime.waitUntil(sendTimeslotSms().catch(() => {}));
      const [shipdaySettled, emailSettled] = await Promise.allSettled([shipdayRun, emailRun]);
      const shipdayJobs = shipdaySettled.status === "fulfilled" ? shipdaySettled.value : null;
      channels = {
        email: emailSettled.status === "fulfilled" ? emailSettled.value : { status: "failed", reason: "send_error" },
        shipday: { configured: shipdayJobs !== null, jobs: shipdayJobs ?? [] },
      };
    } else {
      EdgeRuntime.waitUntil(
        Promise.allSettled([shipdayRun, emailRun, sendTimeslotSms()]).then((results) => {
          console.log("Background operations complete:", results.map(r => r.status));
        })
      );
    }

    return new Response(
      JSON.stringify({
        success: sendzenSuccess,
        data: { status: sendzenSuccess ? "sent" : "failed", sendzenResponse: sendzenResponseText },
        whatsapp,
        ...(channels ? { channels } : {}),
      }),
      { status: sendzenSuccess ? 200 : 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error: any) {
    console.error("SendZen edge function error:", error);
    return new Response(
      JSON.stringify({ success: false, error: error?.message || "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
