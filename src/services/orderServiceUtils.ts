
import { Order, OrderStatus } from "@/types/order";
import { parseAltLocation } from "@/lib/altLocation";

export const mapDbOrderToOrderType = (dbOrder: any): Order => {
  if (!dbOrder) {
    throw new Error("Cannot map null or undefined database order");
  }

  
  
  // Convert date strings to Date objects where applicable with validation
  const parseDate = (dateValue: any): Date => {
    if (!dateValue) return new Date();
    const parsedDate = new Date(dateValue);
    return isNaN(parsedDate.getTime()) ? new Date() : parsedDate;
  };

  const result: Order = {
    id: dbOrder.id,
    user_id: dbOrder.user_id,
    ...({ booked_by_id: dbOrder.booked_by_id || null, booked_by_name: dbOrder.booked_by_name || null } as any),
    sender: dbOrder.sender,
    receiver: dbOrder.receiver,
    status: dbOrder.status as OrderStatus,
    createdAt: parseDate(dbOrder.created_at),
    updatedAt: parseDate(dbOrder.updated_at),
    trackingNumber: dbOrder.tracking_number,
    bikeBrand: dbOrder.bike_brand,
    bikeModel: dbOrder.bike_model,
    bikeType: dbOrder.bike_type,
    bikeQuantity: dbOrder.bike_quantity || 1,
    customerOrderNumber: dbOrder.customer_order_number,
    needsPaymentOnCollection: dbOrder.needs_payment_on_collection,
    paymentCollectionPhone: dbOrder.payment_collection_phone,
    needsPaymentOnDelivery: dbOrder.needs_payment_on_delivery === true,
    paymentDeliveryPhone: dbOrder.payment_delivery_phone ?? undefined,
    isBikeSwap: dbOrder.is_bike_swap,
    isEbayOrder: dbOrder.is_ebay_order || false,
    useLargeBikeRate: dbOrder.use_large_bike_rate || false,
    collectionCode: dbOrder.collection_code,
    deliveryInstructions: dbOrder.delivery_instructions,
    senderNotes: dbOrder.sender_notes,
    receiverNotes: dbOrder.receiver_notes,
    senderAltLocation: parseAltLocation(dbOrder.sender_alt_location),
    receiverAltLocation: parseAltLocation(dbOrder.receiver_alt_location),
    // Public availability links use these to offer business-hours scheduling
    senderIsBusiness: dbOrder.sender_is_business ?? false,
    receiverIsBusiness: dbOrder.receiver_is_business ?? false,
    senderOpeningHours: dbOrder.sender_opening_hours ?? null,
    receiverOpeningHours: dbOrder.receiver_opening_hours ?? null,
    senderPolygonSegment: dbOrder.sender_polygon_segment,
    receiverPolygonSegment: dbOrder.receiver_polygon_segment,
    pickupTimeslot: dbOrder.pickup_timeslot,
    deliveryTimeslot: dbOrder.delivery_timeslot,
    // Handle optional date fields
    trackingEvents: dbOrder.tracking_events,
    storage_locations: dbOrder.storage_locations,
    loaded_from_locations: dbOrder.loaded_from_locations ?? null,
    misallocated_at: dbOrder.misallocated_at ?? null,
    misallocated_from: dbOrder.misallocated_from ?? null,
    misallocated_by_name: dbOrder.misallocated_by_name ?? null,
    misallocated_original_by_name: dbOrder.misallocated_original_by_name ?? null,
    misallocated_original_at: dbOrder.misallocated_original_at ?? null,
    loaded_onto_van: dbOrder.loaded_onto_van || false,
    loaded_onto_van_at: dbOrder.loaded_onto_van_at ? parseDate(dbOrder.loaded_onto_van_at) : undefined,
    held_by_driver_name: dbOrder.held_by_driver_name || null,
    held_by_driver_at: dbOrder.held_by_driver_at ? parseDate(dbOrder.held_by_driver_at) : undefined,
    collection_driver_name: dbOrder.collection_driver_name,
    delivery_driver_name: dbOrder.delivery_driver_name,
    needsInspection: dbOrder.needs_inspection || false,
    inspectionType: dbOrder.inspection_type || (dbOrder.needs_inspection ? 'inspection_and_service' : null),
    createdViaApi: dbOrder.created_via_api || false,
    bikeValue: dbOrder.bike_value || undefined,
    bikes: dbOrder.bikes || undefined,
    isBoxMyBike: dbOrder.is_box_my_bike || false,
    isWarehouseStorage: dbOrder.is_warehouse_storage || false,
    boxMyBikeStatus: dbOrder.box_my_bike_status || null,
    boxBuyer: dbOrder.box_buyer || null,
    boxBuyerBoxingEmailSentAt: dbOrder.box_buyer_boxing_email_sent_at || null,
    boxBuyerCollectedEmailSentAt: dbOrder.box_buyer_collected_email_sent_at || null,
    boxLabelUrl: dbOrder.box_label_url || null,
    boxTrackingUrl: dbOrder.box_tracking_url || null,
    boxLabelUploadedAt: dbOrder.box_label_uploaded_at ? parseDate(dbOrder.box_label_uploaded_at) : null,
    boxLabelUploadedBy: dbOrder.box_label_uploaded_by || null,
    boxMyBikeInvoiceId: dbOrder.box_my_bike_invoice_id || null,
    boxMyBikeInvoiceNumber: dbOrder.box_my_bike_invoice_number || null,
    boxMyBikeInvoiceUrl: dbOrder.box_my_bike_invoice_url || null,
    boxInDepotAt: dbOrder.box_in_depot_at ? parseDate(dbOrder.box_in_depot_at) : null,
    boxBoxedAt: dbOrder.box_boxed_at ? parseDate(dbOrder.box_boxed_at) : null,
    boxLabelPrintedAt: dbOrder.box_label_printed_at ? parseDate(dbOrder.box_label_printed_at) : null,
    boxCollectedBy3pAt: dbOrder.box_collected_by_3p_at ? parseDate(dbOrder.box_collected_by_3p_at) : null,
    boxDeliveredBy3pAt: dbOrder.box_delivered_by_3p_at ? parseDate(dbOrder.box_delivered_by_3p_at) : null,
    destinationRegion: dbOrder.destination_region || null,
    isNorthernIreland: dbOrder.is_northern_ireland || false,
    niDirection: dbOrder.ni_direction || null,
    ferryRegion: dbOrder.ferry_region || null,
    isIsleOfMan: dbOrder.is_isle_of_man || false,
    iomRoute: dbOrder.iom_route || null,
    iomDirection: dbOrder.iom_direction || null,
    foamStatus: dbOrder.foam_status || null,
    foamPendingCollectionAt: dbOrder.foam_pending_collection_at ? parseDate(dbOrder.foam_pending_collection_at) : null,
    foamPendingFoamingAt: dbOrder.foam_pending_foaming_at ? parseDate(dbOrder.foam_pending_foaming_at) : null,
    foamFoamedAt: dbOrder.foam_foamed_at ? parseDate(dbOrder.foam_foamed_at) : null,
    foamDeliveredToFerryAt: dbOrder.foam_delivered_to_ferry_at ? parseDate(dbOrder.foam_delivered_to_ferry_at) : null,
    foamCrossedToNiAt: dbOrder.foam_crossed_to_ni_at ? parseDate(dbOrder.foam_crossed_to_ni_at) : null,
    foamDeliveredNiAt: dbOrder.foam_delivered_ni_at ? parseDate(dbOrder.foam_delivered_ni_at) : null,
    niInboundStatus: dbOrder.ni_inbound_status || null,
    niInboundCollectedAt: dbOrder.ni_inbound_collected_at || null,
    niInboundFerryCrossedAt: dbOrder.ni_inbound_ferry_crossed_at || null,
    niInboundReceivedAt: dbOrder.ni_inbound_received_at || null,
    niBfsNumber: dbOrder.ni_bfs_number || null,
    niBfsUpdatedAt: dbOrder.ni_bfs_updated_at || null,
    niPartnerLabelUrl: dbOrder.ni_partner_label_url || null,
    niPartnerLabelUploadedAt: dbOrder.ni_partner_label_uploaded_at || null,
    foamDeliveryPhotos: dbOrder.foam_delivery_photos || null,
    // Public tracking payload flags that photos exist even when the paths are
    // withheld until the receiver verifies their postcode.
    foamHasPhotos:
      dbOrder.has_foam_photos ??
      ((dbOrder.foam_delivery_photos?.length || 0) > 0),
    guaranteedDelivery: dbOrder.guaranteed_delivery || false,
    guaranteedDeliveryPayer: dbOrder.guaranteed_delivery_payer || null,
    guaranteedDeliveryAmount:
      dbOrder.guaranteed_delivery_amount != null ? Number(dbOrder.guaranteed_delivery_amount) : null,
    guaranteedDeliveryDate: dbOrder.guaranteed_delivery_date || null,
    guaranteedDeliveryNote: dbOrder.guaranteed_delivery_note || null,
    guaranteedDeliveryMarkedAt: dbOrder.guaranteed_delivery_marked_at || null,
    guaranteedDeliveryMarkedByName: dbOrder.guaranteed_delivery_marked_by_name || null,
    guaranteedDeliveryInvoiceNumber: dbOrder.guaranteed_delivery_invoice_number || null,
    guaranteedDeliveryInvoiceId: dbOrder.guaranteed_delivery_invoice_id || null,
    guaranteedDeliveryInvoiceUrl: dbOrder.guaranteed_delivery_invoice_url || null,
    guaranteedDeliveryInvoicedAt: dbOrder.guaranteed_delivery_invoiced_at || null,
  };

  // Preserve raw snake_case guarantee fields for components reading them directly.
  Object.assign(result as any, {
    guaranteed_delivery: dbOrder.guaranteed_delivery || false,
    guaranteed_delivery_payer: dbOrder.guaranteed_delivery_payer || null,
    guaranteed_delivery_amount:
      dbOrder.guaranteed_delivery_amount != null ? Number(dbOrder.guaranteed_delivery_amount) : null,
    guaranteed_delivery_date: dbOrder.guaranteed_delivery_date || null,
    guaranteed_delivery_note: dbOrder.guaranteed_delivery_note || null,
    guaranteed_delivery_marked_at: dbOrder.guaranteed_delivery_marked_at || null,
    guaranteed_delivery_marked_by_name: dbOrder.guaranteed_delivery_marked_by_name || null,
    guaranteed_delivery_invoice_number: dbOrder.guaranteed_delivery_invoice_number || null,
    guaranteed_delivery_invoice_id: dbOrder.guaranteed_delivery_invoice_id || null,
    guaranteed_delivery_invoice_url: dbOrder.guaranteed_delivery_invoice_url || null,
    guaranteed_delivery_invoiced_at: dbOrder.guaranteed_delivery_invoiced_at || null,
    ferry_partner_notified_at: dbOrder.ferry_partner_notified_at || null,
    ferryPartnerNotifiedAt: dbOrder.ferry_partner_notified_at || null,
  });



  // Add optional date fields only if they exist in the DB record
  if (dbOrder.pickup_date) {
    result.pickupDate = dbOrder.pickup_date;
  }

  if (dbOrder.delivery_date) {
    result.deliveryDate = dbOrder.delivery_date;
  }

  if (dbOrder.scheduled_pickup_date) {
    result.scheduledPickupDate = parseDate(dbOrder.scheduled_pickup_date);
  }

  if (dbOrder.scheduled_delivery_date) {
    result.scheduledDeliveryDate = parseDate(dbOrder.scheduled_delivery_date);
  }

  if (dbOrder.sender_confirmed_at) {
    result.senderConfirmedAt = parseDate(dbOrder.sender_confirmed_at);
  }

  result.orderCollected = dbOrder.order_collected === true;
  result.orderDelivered = dbOrder.order_delivered === true;

  // Links between a job that was sent back and the return job created for it
  result.returnedFromOrderId = dbOrder.returned_from_order_id || null;
  if (dbOrder.returned_to_seller_at) {
    result.returnedToSellerAt = parseDate(dbOrder.returned_to_seller_at);
  }

  if (dbOrder.receiver_confirmed_at) {
    result.receiverConfirmedAt = parseDate(dbOrder.receiver_confirmed_at);
  }

  if (dbOrder.scheduled_at) {
    result.scheduledAt = parseDate(dbOrder.scheduled_at);
  }

  if (dbOrder.collection_confirmation_sent_at) {
    result.collectionConfirmationSentAt = parseDate(dbOrder.collection_confirmation_sent_at);
  }

  if (dbOrder.delivery_confirmation_sent_at) {
    result.deliveryConfirmationSentAt = parseDate(dbOrder.delivery_confirmation_sent_at);
  }

  return result;
};

export const doesOrderNeedDrivers = (order: Order): boolean => {
  return order.status === 'scheduled' && !order.trackingEvents?.shipday;
};
