import { supabase } from "@/integrations/supabase/client";
import { Order, OrderStatus } from "@/types/order";
import { CreateOrderFormData } from "@/types/order";
import { mapDbOrderToOrderType } from "./orderServiceUtils";
import { 
  sendOrderCreationConfirmationToUser,
  sendOrderNotificationToReceiver, 
  resendReceiverAvailabilityEmail,
  sendSenderAvailabilityEmail,
  resendSenderAvailabilityEmail,
  sendReceiverAvailabilityEmail
} from "@/services/emailService";
import { generateTrackingNumber } from "@/services/trackingService";
import { upsertContact } from "@/services/contactService";
import { geocodeAddress, buildAddressString } from "@/utils/geocoding";
import { resolveRegion, ferryRegionOfAddress } from "@/utils/northernIreland";
import { resolveScotlandDirection } from "@/utils/scotland";
import { canFilterByCustomer } from "@/lib/roles";


const attachInspectionSummary = async (order: Order, orderIdentifier: string): Promise<Order> => {
  if (!order.needsInspection) {
    return order;
  }

  try {
    const { data: summary } = await supabase.rpc(
      "get_public_inspection_summary" as any,
      { order_identifier: orderIdentifier }
    );

    if (summary) {
      order.inspectionSummary = summary;
    }
  } catch (error) {
    console.warn("Failed to fetch inspection summary:", error);
  }

  return order;
};

export const getOrder = async (id: string): Promise<Order | null> => {
  try {
    const { data, error } = await supabase
      .from("orders")
      .select("*")
      .eq("id", id)
      .single();

    if (error) {
      return null;
    }

    const order = mapDbOrderToOrderType(data);
    return attachInspectionSummary(order, id);
  } catch (error) {
    return null;
  }
};

export const getOrderById = getOrder;

export const getPublicOrder = async (id: string): Promise<Order | null> => {
  try {
    const { data, error } = await supabase
      .from("orders")
      .select("id, status, bike_brand, bike_model, sender_notes, receiver_notes, pickup_date, delivery_date")
      .eq("id", id)
      .single();

    if (error) {
      return null;
    }

    return mapDbOrderToOrderType(data);
  } catch (error) {
    return null;
  }
};

export const getOrders = async (): Promise<Order[]> => {
  try {
    const { data, error } = await supabase
      .from("orders")
      .select("*")
      .limit(10000); // Increase limit to fetch all orders

    if (error) {
      return [];
    }

    return data.map(mapDbOrderToOrderType);
  } catch (error) {
    return [];
  }
};

// Optimized query specifically for the loading/unloading page
export const getOrdersForLoading = async (): Promise<Order[]> => {
  try {
    const { data, error } = await supabase
      .from("orders")
      .select("*, bicycle_inspections(status)")
      .not('status', 'in', '("cancelled","delivered","collected_by_3p","delivered_by_3p","delivered_to_ferry")')

      .order("created_at", { ascending: false })
      .limit(5000);

    if (error) {
      console.error('Error fetching orders for loading:', error);
      return [];
    }

    return data.map(order => {
      const mappedOrder = mapDbOrderToOrderType(order);
      const inspections = order.bicycle_inspections as { status: string }[] | null;
      return {
        ...mappedOrder,
        inspection_status: inspections?.[0]?.status as Order['inspection_status'] || null
      };
    });
  } catch (error) {
    console.error('Error in getOrdersForLoading:', error);
    return [];
  }
};

export interface OrderFilters {
  page?: number;
  pageSize?: number;
  search?: string;
  status?: string[];
  bikeType?: string[];
  dateFrom?: Date;
  dateTo?: Date;
  sortBy?: string;
  userId?: string;
  userRole?: string;
  customerId?: string;
  missingDates?: 'sender' | 'receiver' | 'either';
  /** Only jobs touching the Isle of Man. */
  isleOfMan?: boolean;
}

export interface OrdersResponse {
  data: Order[];
  count: number;
}

export const getOrdersWithFilters = async (filters: OrderFilters = {}): Promise<OrdersResponse> => {
  try {
    const {
      page = 1,
      pageSize = 10,
      search = "",
      status = [],
      bikeType = [],
      dateFrom,
      dateTo,
      sortBy = "created_desc",
      userId,
      userRole,
      customerId,
      missingDates,
      isleOfMan
    } = filters;

    let query = supabase.from("orders").select("*", { count: "exact" });

    // Apply role-based filtering
    if (userRole !== "admin" && userRole !== "route_planner" && userId) {
      query = query.eq("user_id", userId);
    }

    // Apply customer filter for staff who see all customers' jobs
    if (canFilterByCustomer(userRole) && customerId) {
      query = query.eq("user_id", customerId);
    }

    // Apply search filter across multiple fields
    if (search && search.trim()) {
      const searchTerm = search.trim();
      query = query.or(
        `sender->>name.ilike.%${searchTerm}%,` +
        `receiver->>name.ilike.%${searchTerm}%,` +
        `sender->>email.ilike.%${searchTerm}%,` +
        `receiver->>email.ilike.%${searchTerm}%,` +
        `sender->>phone.ilike.%${searchTerm}%,` +
        `receiver->>phone.ilike.%${searchTerm}%,` +
        `sender->address->>zipCode.ilike.%${searchTerm}%,` +
        `receiver->address->>zipCode.ilike.%${searchTerm}%,` +
        `tracking_number.ilike.%${searchTerm}%,` +
        `bike_brand.ilike.%${searchTerm}%,` +
        `bike_model.ilike.%${searchTerm}%,` +
        `customer_order_number.ilike.%${searchTerm}%`
      );
    }

    // Apply status filter
    if (status.length > 0) {
      query = query.in("status", status as any);
    }

    if (isleOfMan) {
      query = query.eq("is_isle_of_man", true);
    }

    // Apply bike type filter
    if (bikeType.length > 0) {
      query = query.in("bike_type", bikeType);
    }

    // Apply date range filter
    if (dateFrom) {
      query = query.gte("created_at", dateFrom.toISOString());
    }
    if (dateTo) {
      const dateToEnd = new Date(dateTo);
      dateToEnd.setHours(23, 59, 59, 999);
    }

    // Apply missing-dates filter (sender/receiver hasn't picked availability yet)
    if (missingDates) {
      // Exclude completed/cancelled orders so this is actionable
      query = query.not('status', 'in', '(delivered,cancelled)');
      if (missingDates === 'sender') {
        // Bikes already collected never need sender collection dates
        query = query.eq('order_collected', false).or('pickup_date.is.null,pickup_date.eq.{}');
      } else if (missingDates === 'receiver') {
        query = query.or('delivery_date.is.null,delivery_date.eq.{}');
      } else if (missingDates === 'either') {
        query = query.or('and(order_collected.eq.false,or(pickup_date.is.null,pickup_date.eq.{})),delivery_date.is.null,delivery_date.eq.{}');
      }
    }

    // Apply sorting
    switch (sortBy) {
      case "created_asc":
        query = query.order("created_at", { ascending: true });
        break;
      case "created_desc":
        query = query.order("created_at", { ascending: false });
        break;
      case "sender_name":
        query = query.order("sender->name", { ascending: true });
        break;
      case "receiver_name":
        query = query.order("receiver->name", { ascending: true });
        break;
      default:
        query = query.order("created_at", { ascending: false });
    }

    // Apply pagination
    const start = (page - 1) * pageSize;
    const end = start + pageSize - 1;
    query = query.range(start, end);

    const { data, error, count } = await query;

    if (error) {
      console.error("Error fetching orders:", error);
      return { data: [], count: 0 };
    }

    return {
      data: (data || []).map(mapDbOrderToOrderType),
      count: count || 0
    };
  } catch (error) {
    console.error("Error in getOrdersWithFilters:", error);
    return { data: [], count: 0 };
  }
};

export const updateOrderStatus = async (id: string, status: OrderStatus): Promise<Order | null> => {
  try {
    const { data, error } = await supabase
      .from("orders")
      .update({ status })
      .eq("id", id)
      .select()
      .single();

    if (error) {
      return null;
    }

    return mapDbOrderToOrderType(data);
  } catch (error) {
    return null;
  }
};

export const updateAdminOrderStatus = updateOrderStatus;

/**
 * Flag a bike as physically collected: sets the collected marker as well as the
 * status, so route/timeslot views (which read order_collected) show it as
 * collected and the chasers stop asking the sender for collection dates.
 */
export const markOrderCollected = async (id: string): Promise<Order | null> => {
  const { data, error } = await supabase
    .from("orders")
    .update({
      order_collected: true,
      status: "collected",
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select()
    .single();

  if (error) {
    console.error("Error marking order collected:", error);
    return null;
  }

  return mapDbOrderToOrderType(data);
};

/**
 * Reverse a collection: unset the collected flag, free any van/bay allocation,
 * and smart-revert the status to wherever the order actually stands.
 */
export const markOrderNotCollected = async (id: string): Promise<Order | null> => {
  const { data: current, error: fetchError } = await supabase
    .from("orders")
    .select("scheduled_pickup_date, sender_confirmed_at, pickup_date")
    .eq("id", id)
    .single();

  if (fetchError) {
    console.error("Error fetching order before un-marking collected:", fetchError);
    return null;
  }

  const senderDatesGiven =
    !!current.sender_confirmed_at ||
    (Array.isArray(current.pickup_date) && current.pickup_date.length > 0);

  const revertedStatus = current.scheduled_pickup_date
    ? "collection_scheduled"
    : senderDatesGiven
      ? "sender_availability_confirmed"
      : "sender_availability_pending";

  const { data, error } = await supabase
    .from("orders")
    .update({
      order_collected: false,
      status: revertedStatus,
      loaded_onto_van: false,
      loaded_onto_van_at: null,
      held_by_driver_name: null,
      held_by_driver_at: null,
      storage_locations: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select()
    .single();

  if (error) {
    console.error("Error marking order not collected:", error);
    return null;
  }

  return mapDbOrderToOrderType(data);
};

export const updateOrderBikes = async (
  id: string,
  bikes: Array<{ brand: string; model: string; type: string; value?: string }>
): Promise<boolean> => {
  // Routed through a role-gated database function so customer service can fix
  // bike details without being able to change anything else on the order.
  const { error } = await (supabase as any).rpc("cs_update_order_bikes", {
    p_order_id: id,
    p_bikes: bikes,
  });
  if (error) {
    console.error("updateOrderBikes error", error);
    return false;
  }
  return true;
};

export const createOrder = async (data: CreateOrderFormData): Promise<Order> => {
  try {
    const { sender, receiver, bikeBrand, bikeModel, bikeType, bikeQuantity, bikes, customerOrderNumber, needsPaymentOnCollection, paymentCollectionPhone, isBikeSwap, partExchangeBikeBrand, partExchangeBikeModel, partExchangeBikeType, partExchangeBikeValue, isEbayOrder, collectionCode, deliveryInstructions, needsInspection, inspectionType, isBoxMyBike, boxBuyer, isWarehouseStorage } = data as any;

    const {
      street: senderStreet,
      city: senderCity,
      state: senderState,
      zipCode: senderZipCode,
      country: senderCountry,
      lat: senderLat,
      lon: senderLon,
    } = sender.address;

    const {
      street: receiverStreet,
      city: receiverCity,
      state: receiverState,
      zipCode: receiverZipCode,
      country: receiverCountry,
      lat: receiverLat,
      lon: receiverLon,
    } = receiver.address;

    // Geocode addresses if lat/lon are missing
    let finalSenderLat = senderLat;
    let finalSenderLon = senderLon;
    let finalReceiverLat = receiverLat;
    let finalReceiverLon = receiverLon;

    const geocodePromises: Promise<void>[] = [];

    if (!finalSenderLat || !finalSenderLon) {
      geocodePromises.push(
        geocodeAddress(buildAddressString({ street: senderStreet, city: senderCity, state: senderState, zipCode: senderZipCode, country: senderCountry }))
          .then(result => { if (result) { finalSenderLat = result.lat; finalSenderLon = result.lon; } })
      );
    }

    if (!finalReceiverLat || !finalReceiverLon) {
      geocodePromises.push(
        geocodeAddress(buildAddressString({ street: receiverStreet, city: receiverCity, state: receiverState, zipCode: receiverZipCode, country: receiverCountry }))
          .then(result => { if (result) { finalReceiverLat = result.lat; finalReceiverLon = result.lon; } })
      );
    }

    if (geocodePromises.length > 0) {
      await Promise.all(geocodePromises);
    }

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      throw new Error("User not authenticated");
    }

    // -- Get user profile details for name/email --
    // Prefer `user.user_metadata.name`, fall back to profile, fall back to email.
    let userName: string | null = null;
    let userEmail: string | null = null;
    const ownerId: string = (data as any).onBehalfOfUserId || user.id;
    const bookedById = user.id;
    let bookedByName: string | null = user.user_metadata?.name || user.email || null;
    try {
      const { data: me } = await supabase.from("profiles").select("name").eq("id", user.id).maybeSingle();
      if (me?.name) bookedByName = me.name;
    } catch { /* ignore */ }
    try {
      if (ownerId !== user.id) {
        const { data: owner } = await supabase.from("profiles").select("name, email, is_business, account_status").eq("id", ownerId).maybeSingle();
        if (!owner) throw new Error("Selected customer account not found");
        if ((owner as any).is_business && (owner as any).account_status !== "approved") {
          throw new Error("Selected customer account is not approved yet");
        }
        userEmail = owner.email;
        userName = owner.name || null;
        throw "__owner_loaded__";
      }
      userEmail = user.email;
      userName = user.user_metadata?.name || null;

      // Try profile if name is not there
      if (!userName && user.id) {
        const { data: profile } = await supabase
          .from("profiles")
          .select("name")
          .eq("id", user.id)
          .maybeSingle();
        if (profile && profile.name) {
          userName = profile.name;
        }
      }
    } catch (userErr) {
      if (userErr instanceof Error && userErr.message.startsWith("Selected customer account")) throw userErr;
      // Silently handle profile fetch errors
    }
    if (!userName) userName = userEmail || "Customer";

    const timestamp = new Date().toISOString();

    const trackingNumber = await generateTrackingNumber(sender.name, receiver.address.zipCode);

    // Classify the delivery destination (England / Scotland / Wales / Northern Ireland)
    const receiverRegionInput = {
      region: (receiver.address as any).region,
      state: receiverState,
      zipCode: receiverZipCode,
      country: receiverCountry,
    };
    const destinationRegion = resolveRegion(receiverRegionInput);
    const senderRegionInput = {
      region: (sender.address as any).region,
      state: senderState,
      zipCode: senderZipCode,
      country: senderCountry,
    };
    // Northern Ireland can be either end of the journey:
    // outbound = mainland -> NI, inbound = NI -> mainland (ferry partner collects in NI).
    // Isle of Man runs the same ferry process with a different partner.
    const receiverFerry = ferryRegionOfAddress(receiverRegionInput);
    const senderFerry = ferryRegionOfAddress(senderRegionInput);
    const receiverIsNi = receiverFerry !== null;
    const senderIsNi = senderFerry !== null;
    // An Isle of Man end always decides the region and direction (IoM ↔ NI is an IoM job).
    const iomEnd = receiverFerry === 'isle_of_man' ? 'receiver' : senderFerry === 'isle_of_man' ? 'sender' : null;
    const ferryRegion = iomEnd ? 'isle_of_man' : (receiverFerry || senderFerry);
    const niDirection: 'outbound' | 'inbound' | null = iomEnd
      ? (iomEnd === 'receiver' ? 'outbound' : 'inbound')
      : receiverIsNi
        ? 'outbound'
        : (senderIsNi ? 'inbound' : null);
    const isNorthernIreland = niDirection !== null;

    // Scotland can also be either end of the journey. Detection uses the same
    // geocoded region as NI (no postcode list), so a Scottish leg is flagged for
    // the trunk-run planner between our two depots.
    const scotlandDirection = resolveScotlandDirection(senderRegionInput, receiverRegionInput);
    const isScotland = !isNorthernIreland && scotlandDirection !== null;

    const { data: order, error } = await supabase
      .from("orders")
      .insert({
        user_id: ownerId,
        booked_by_id: bookedById,
        booked_by_name: bookedByName,
        sender: {
          name: sender.name,
          email: sender.email,
          phone: sender.phone,
          address: {
            street: senderStreet,
            city: senderCity,
            state: senderState,
            zipCode: senderZipCode,
            country: senderCountry,
            region: (sender.address as any).region || null,
            lat: finalSenderLat,
            lon: finalSenderLon,
          },
        },
        receiver: {
          name: receiver.name,
          email: receiver.email,
          phone: receiver.phone,
          address: {
            street: receiverStreet,
            city: receiverCity,
            state: receiverState,
            zipCode: receiverZipCode,
            country: receiverCountry,
            region: (receiver.address as any).region || null,
            lat: finalReceiverLat,
            lon: finalReceiverLon,
          },
        },

        bike_brand: bikeBrand || bikes?.[0]?.brand,
        bike_model: bikeModel || bikes?.[0]?.model,
        bike_type: bikeType || bikes?.[0]?.type,
        bike_quantity: bikeQuantity || 1,
        bikes: bikes || null,
        bike_value: bikes?.[0]?.value ? parseFloat(bikes[0].value) : null,
        customer_order_number: customerOrderNumber,
        needs_payment_on_collection: needsPaymentOnCollection,
        payment_collection_phone: paymentCollectionPhone,
        is_bike_swap: isBikeSwap,
        is_ebay_order: isEbayOrder,
        collection_code: collectionCode,
        delivery_instructions: deliveryInstructions,
        needs_inspection: needsInspection || false,
        inspection_type: needsInspection ? inspectionType : null,
        is_box_my_bike: isBoxMyBike || false,
        is_warehouse_storage: isWarehouseStorage || false,
        box_my_bike_status: isBoxMyBike ? 'awaiting_depot' : null,
        box_buyer: isBoxMyBike && boxBuyer?.email ? boxBuyer : null,
        destination_region: receiverFerry === 'isle_of_man' ? 'Isle of Man' : destinationRegion,
        is_northern_ireland: isNorthernIreland,
        ferry_region: ferryRegion,
        ni_direction: niDirection,
        // Outbound NI bikes enter the Foam My Bike pipeline immediately.
        // Inbound bikes arrive already packed, so there is no foam step.
        foam_status: niDirection === 'outbound' ? 'pending_collection' : null,
        foam_pending_collection_at: niDirection === 'outbound' ? timestamp : null,

        status: "created",
        created_at: timestamp,
        updated_at: timestamp,
        tracking_number: trackingNumber,
      })
      .select()
      .single();
    
    if (error) {
      throw error;
    }

    // Outbound Northern Ireland: notify the ferry partner so they can book their leg.
    // Inbound jobs wait until the NI customer has chosen their collection day, so
    // the partner is emailed from the availability flow instead.
    // Fire-and-forget; the edge function is idempotent via ferry_partner_notified_at.
    if (isNorthernIreland && niDirection === 'outbound' && order?.id) {
      void supabase.functions
        .invoke("send-ferry-partner-notification", { body: { orderId: order.id } })
        .catch((e) => console.warn("Ferry partner notification failed", e));
    }

    // Upsert contacts and link them to the order
    try {
      const [senderContactId, receiverContactId] = await Promise.all([
        upsertContact(ownerId, {
          name: sender.name,
          email: sender.email,
          phone: sender.phone,
          street: senderStreet,
          city: senderCity,
          state: senderState,
          postal_code: senderZipCode,
          country: senderCountry,
          lat: finalSenderLat,
          lon: finalSenderLon,
        }),
        upsertContact(ownerId, {
          name: receiver.name,
          email: receiver.email,
          phone: receiver.phone,
          street: receiverStreet,
          city: receiverCity,
          state: receiverState,
          postal_code: receiverZipCode,
          country: receiverCountry,
          lat: finalReceiverLat,
          lon: finalReceiverLon,
        }),
      ]);

      // Update order with contact IDs if we got them
      if (senderContactId || receiverContactId) {
        await supabase
          .from('orders')
          .update({
            sender_contact_id: senderContactId,
            receiver_contact_id: receiverContactId,
          })
          .eq('id', order.id);
        console.log('Order linked to contacts:', { senderContactId, receiverContactId });
      }
    } catch (contactError) {
      // Don't fail order creation if contact upsert fails
      console.error('Failed to upsert contacts:', contactError);
    }
    
    // Create reverse order for part exchange
    if (isBikeSwap && partExchangeBikeBrand && partExchangeBikeModel && partExchangeBikeType) {
      try {
        const reverseTrackingNumber = await generateTrackingNumber(receiver.name, sender.address.zipCode);
        
        const { data: reverseOrder, error: reverseError } = await supabase
          .from("orders")
          .insert({
            user_id: ownerId,
            booked_by_id: bookedById,
            booked_by_name: bookedByName,
            sender: {
              name: receiver.name,
              email: receiver.email,
              phone: receiver.phone,
              address: {
                street: receiverStreet,
                city: receiverCity,
                state: receiverState,
                zipCode: receiverZipCode,
                country: receiverCountry,
                lat: receiverLat,
                lon: receiverLon,
              },
            },
            receiver: {
              name: sender.name,
              email: sender.email,
              phone: sender.phone,
              address: {
                street: senderStreet,
                city: senderCity,
                state: senderState,
                zipCode: senderZipCode,
                country: senderCountry,
                lat: senderLat,
                lon: senderLon,
              },
            },
            bike_brand: partExchangeBikeBrand,
            bike_model: partExchangeBikeModel,
            bike_type: partExchangeBikeType,
            bike_quantity: 1,
            bike_value: partExchangeBikeValue ? parseFloat(partExchangeBikeValue) : null,
            customer_order_number: customerOrderNumber ? `${customerOrderNumber}-RETURN` : undefined,
            needs_payment_on_collection: false,
            is_bike_swap: false, // The reverse order is not itself a swap
            is_ebay_order: false,
            delivery_instructions: `Part exchange return for order ${trackingNumber}`,
            status: 'created',
            created_at: timestamp,
            updated_at: timestamp,
            tracking_number: reverseTrackingNumber,
          })
          .select()
          .single();

        // Automatic Shipday creation on booking is switched off (insert trigger disabled); staff push jobs manually.
      } catch (reverseOrderError) {
        console.error('Failed to create reverse order:', reverseOrderError);
        // Don't throw here - we don't want to fail the main order creation
      }
    }
    
    const sendEmails = async () => {
      try {
        // 1. Confirmation email to user (not sender)
        const userEmailResult = await sendOrderCreationConfirmationToUser(order.id, userEmail!, userName!);
        
        // 2. Sender availability email as before
        const senderAvailabilityResult = await sendSenderAvailabilityEmail(order.id);
        
        // 3. Receiver notification email as before
        // Warehouse storage bookings deliver to our own depot, so no receiver email.
        const receiverEmailResult = isWarehouseStorage ? null : await sendOrderNotificationToReceiver(order.id);
        
        return { 
          userConfirmation: userEmailResult, 
          senderAvailability: senderAvailabilityResult,
          receiver: receiverEmailResult 
        };
      } catch (emailError) {
        return { 
          userConfirmation: false, 
          senderAvailability: false,
          receiver: false, 
          error: emailError 
        };
      }
    };
    
    sendEmails().catch(() => {
      // Handle errors silently in background
    });
    
    // Automatic Shipday creation on booking is switched off (insert trigger disabled); staff push jobs manually.

    return mapDbOrderToOrderType(order);
  } catch (error) {
    throw error;
  }
};

export const updateOrderSchedule = async (
  id: string,
  pickupDate?: Date,
  deliveryDate?: Date
): Promise<Order | null> => {
  try {
    let status = 'scheduled';
    if (pickupDate && !deliveryDate) {
      status = 'collection_scheduled';
    } else if (!pickupDate && deliveryDate) {
      status = 'delivery_scheduled';
    }

    const updateData: any = {
      status,
      updated_at: new Date().toISOString()
    };

    if (pickupDate) {
      updateData.scheduled_pickup_date = pickupDate.toISOString();
    }
    if (deliveryDate) {
      updateData.scheduled_delivery_date = deliveryDate.toISOString();
    }
    if (pickupDate && deliveryDate) {
      updateData.scheduled_at = new Date().toISOString();
    }

    const { data, error } = await supabase
      .from("orders")
      .update(updateData)
      .eq("id", id)
      .select()
      .single();

    if (error) {
      return null;
    }

    return mapDbOrderToOrderType(data);
  } catch (error) {
    return null;
  }
};

export const updateOrderScheduledDates = async (
  id: string,
  pickupDate: Date,
  deliveryDate: Date
): Promise<Order | null> => {
  return updateOrderSchedule(id, pickupDate, deliveryDate);
};

export const getOrdersByScheduledDate = async (date: string, userId?: string): Promise<{ pickupOrders: Order[], deliveryOrders: Order[] }> => {
  try {
    const startOfDay = `${date}T00:00:00.000Z`;
    const endOfDay = `${date}T23:59:59.999Z`;

    let pickupQuery = supabase
      .from("orders")
      .select("*")
      .gte("scheduled_pickup_date", startOfDay)
      .lte("scheduled_pickup_date", endOfDay);

    let deliveryQuery = supabase
      .from("orders")
      .select("*")
      .gte("scheduled_delivery_date", startOfDay)
      .lte("scheduled_delivery_date", endOfDay);

    if (userId) {
      pickupQuery = pickupQuery.eq("user_id", userId);
      deliveryQuery = deliveryQuery.eq("user_id", userId);
    }

    const [pickupResult, deliveryResult] = await Promise.all([
      pickupQuery,
      deliveryQuery,
    ]);

    const pickupOrders = (pickupResult.data || []).map(mapDbOrderToOrderType);
    const deliveryOrders = (deliveryResult.data || []).map(mapDbOrderToOrderType);

    return { pickupOrders, deliveryOrders };
  } catch (error) {
    console.error("Error in getOrdersByScheduledDate:", error);
    return { pickupOrders: [], deliveryOrders: [] };
  }
};

export { resendSenderAvailabilityEmail, resendReceiverAvailabilityEmail };

export const pollOrderUpdates = (
  orderId: string, 
  callback: (order: Order) => void,
  interval: number = 10000
): () => void => {
  const intervalId = setInterval(async () => {
    try {
      const updatedOrder = await getOrder(orderId);
      if (updatedOrder) {
        callback(updatedOrder);
      }
    } catch (error) {
      // Silently handle polling errors
    }
  }, interval);

  return () => clearInterval(intervalId);
};

export type GuaranteedDeliveryPayer = "account" | "sender" | "receiver";

export const setGuaranteedDelivery = async (
  orderId: string,
  payer: GuaranteedDeliveryPayer,
  amount: number,
  note?: string,
  markedBy?: { id?: string | null; name?: string | null },
  guaranteedDate?: string | null
): Promise<void> => {
  const { error } = await supabase
    .from("orders")
    .update({
      guaranteed_delivery: true,
      guaranteed_delivery_payer: payer,
      guaranteed_delivery_amount: amount,
      guaranteed_delivery_date: guaranteedDate || null,
      guaranteed_delivery_note: note || null,
      guaranteed_delivery_marked_at: new Date().toISOString(),
      guaranteed_delivery_marked_by_id: markedBy?.id || null,
      guaranteed_delivery_marked_by_name: markedBy?.name || null,
      updated_at: new Date().toISOString(),
    } as any)
    .eq("id", orderId);

  if (error) throw error;
};

export const clearGuaranteedDelivery = async (orderId: string): Promise<void> => {
  const { error } = await supabase
    .from("orders")
    .update({
      guaranteed_delivery: false,
      guaranteed_delivery_payer: null,
      guaranteed_delivery_amount: 0,
      guaranteed_delivery_date: null,
      guaranteed_type: "delivery",
      guaranteed_collection_date: null,
      guaranteed_delivery_note: null,
      guaranteed_delivery_invoice_id: null,
      guaranteed_delivery_invoice_number: null,
      guaranteed_delivery_invoice_url: null,
      guaranteed_delivery_invoice_public_url: null,
      guaranteed_delivery_invoiced_at: null,
      guaranteed_delivery_marked_at: null,
      guaranteed_delivery_marked_by_id: null,
      guaranteed_delivery_marked_by_name: null,
      updated_at: new Date().toISOString(),
    } as any)
    .eq("id", orderId);

  if (error) throw error;
};
