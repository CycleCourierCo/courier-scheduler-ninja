import type { AltLocation } from "@/lib/altLocation";

export type ContactInfo = {
  name: string;
  email: string;
  phone: string;
};

export type Address = {
  street: string;
  city: string;
  state: string;
  zipCode: string;
  country: string;
  /** UK constituent country from geocoding: England | Scotland | Wales | Northern Ireland */
  region?: string;
  lat?: number;
  lon?: number;
};


// Update OrderStatus to include delivery statuses
export type OrderStatus = 
  | 'created' 
  | 'sender_availability_pending'
  | 'sender_availability_confirmed'
  | 'receiver_availability_pending'
  | 'receiver_availability_confirmed'
  | 'scheduled_dates_pending'
  | 'pending_approval' // Keep for backward compatibility
  | 'scheduled'
  | 'driver_to_collection' // New status
  | 'collected' // New status
  | 'driver_to_delivery' // New status
  | 'shipped' // Existing status, keep for compatibility
  | 'delivered'
  | 'cancelled'
  | 'collection_scheduled'  // New status
  | 'delivery_scheduled'    // New status
  | 'awaiting_depot'
  | 'in_depot_awaiting_boxing'
  | 'boxed_awaiting_label'
  | 'awaiting_3p_collection'
  | 'collected_by_3p'
  | 'delivered_by_3p'
  | 'delivered_to_ferry'
  // Scotland trunk-run milestones
  | 'awaiting_trunk_to_scotland'
  | 'in_transit_to_scotland'
  | 'at_scotland_depot'
  | 'awaiting_trunk_to_depot'
  | 'in_transit_to_depot';

export type BoxMyBikeStatus =
  | 'awaiting_depot'
  | 'in_depot_awaiting_boxing'
  | 'boxed_awaiting_label'
  | 'awaiting_3p_collection'
  | 'collected_by_3p'
  | 'delivered_by_3p';

export const BOX_MY_BIKE_STATUS_ORDER: BoxMyBikeStatus[] = [
  'awaiting_depot',
  'in_depot_awaiting_boxing',
  'boxed_awaiting_label',
  'awaiting_3p_collection',
  'collected_by_3p',
  'delivered_by_3p',
];

export const BOX_MY_BIKE_STATUS_LABELS: Record<BoxMyBikeStatus, string> = {
  awaiting_depot: 'Awaiting delivery to depot',
  in_depot_awaiting_boxing: 'In depot, awaiting boxing',
  boxed_awaiting_label: 'Boxed, awaiting label',
  awaiting_3p_collection: 'Awaiting 3rd-party collection',
  collected_by_3p: 'Collected by 3rd-party courier',
  delivered_by_3p: 'Delivered by 3rd-party courier',
};

// ---- Foam My Bike (Northern Ireland) ----
export type FoamStatus =
  | 'pending_collection'
  | 'pending_foaming'
  | 'foamed_ready'
  | 'delivered_to_ferry'
  | 'crossed_to_ni'
  | 'delivered_ni';

export const FOAM_STATUS_ORDER: FoamStatus[] = [
  'pending_collection',
  'pending_foaming',
  'foamed_ready',
  'delivered_to_ferry',
  'crossed_to_ni',
  'delivered_ni',
];

export const FOAM_STATUS_LABELS: Record<FoamStatus, string> = {
  pending_collection: 'Pending collection',
  pending_foaming: 'Pending foaming',
  foamed_ready: 'Foamed, ready for delivery',
  delivered_to_ferry: 'Delivered to ferry',
  crossed_to_ni: 'Crossed the ferry, in Northern Ireland',
  delivered_ni: 'Delivered in Northern Ireland',
};

export type NiInboundStatus =
  | 'awaiting_ni_collection'
  | 'collected_in_ni'
  | 'crossed_ferry'
  | 'collected_from_partner';

export const NI_INBOUND_STATUS_ORDER: NiInboundStatus[] = [
  'awaiting_ni_collection',
  'collected_in_ni',
  'crossed_ferry',
  'collected_from_partner',
];

export const NI_INBOUND_STATUS_LABELS: Record<NiInboundStatus, string> = {
  awaiting_ni_collection: 'Awaiting NI collection',
  collected_in_ni: 'Collected in Northern Ireland',
  crossed_ferry: 'Crossed the ferry',
  collected_from_partner: 'Collected from partner',
};





export type ShipdayUpdate = {
  status: string;
  timestamp: string;
  orderId: string;
  leg?: 'pickup' | 'delivery';
  description?: string;
  event?: string;
  podUrls?: string[];
  signatureUrl?: string;
  driverName?: string;
  // Server-sanitised public tracking flags — set even when podUrls/signatureUrl
  // are withheld behind postcode verification.
  has_pod?: boolean;
  has_signature?: boolean;
};

export type Order = {
  id: string;
  user_id: string;  // This property is needed for user filtering
  sender: ContactInfo & { address: Address };
  needsInspection?: boolean;
  inspectionType?: 'inspection_only' | 'inspection_and_service' | null;
  receiver: ContactInfo & { address: Address };
  pickupDate?: Date | Date[];
  deliveryDate?: Date | Date[];
  scheduledPickupDate?: Date;
  scheduledDeliveryDate?: Date;
  pickupTimeslot?: string;
  deliveryTimeslot?: string;
  senderConfirmedAt?: Date;
  receiverConfirmedAt?: Date;
  orderCollected?: boolean;
  orderDelivered?: boolean;
  /** Set on the original job when the customer sent the bike back to the seller */
  returnedToSellerAt?: Date;
  /** Set on a return job: the job it was created from */
  returnedFromOrderId?: string | null;
  scheduledAt?: Date;
  status: OrderStatus;
  createdAt: Date;
  updatedAt: Date;
  trackingNumber?: string;
  bikeBrand?: string;
  bikeModel?: string;
  bikeType?: string;
  bikeValue?: number;
  bikeQuantity?: number;
  bikes?: Array<{brand: string; model: string; type: string; value?: string}>;
  customerOrderNumber?: string;
  needsPaymentOnCollection?: boolean;
  paymentCollectionPhone?: string;
  /** Pay on delivery: the driver calls this number before handing the bike over. We never take money. */
  needsPaymentOnDelivery?: boolean;
  paymentDeliveryPhone?: string;
  /** Invoice this job at the account's agreed big-bike rate instead of their normal rate */
  useLargeBikeRate?: boolean;
  isBikeSwap?: boolean;
  isEbayOrder?: boolean;
  isBoxMyBike?: boolean;
  isWarehouseStorage?: boolean;
  boxMyBikeStatus?: BoxMyBikeStatus | null;
  /** Box My Bike: the end buyer the boxed bike is ultimately going to. */
  boxBuyer?: ContactInfo | null;
  boxBuyerBoxingEmailSentAt?: string | null;
  boxBuyerCollectedEmailSentAt?: string | null;
  boxLabelUrl?: string | null;
  boxTrackingUrl?: string | null;
  boxLabelUploadedAt?: Date | null;
  boxLabelUploadedBy?: string | null;
  boxMyBikeInvoiceId?: string | null;
  boxMyBikeInvoiceNumber?: string | null;
  boxMyBikeInvoiceUrl?: string | null;
  boxInDepotAt?: Date | null;
  boxBoxedAt?: Date | null;
  boxLabelPrintedAt?: Date | null;
  boxCollectedBy3pAt?: Date | null;
  boxDeliveredBy3pAt?: Date | null;
  destinationRegion?: string | null;
  isNorthernIreland?: boolean;
  /** 'outbound' = mainland -> NI, 'inbound' = NI -> mainland */
  niDirection?: 'outbound' | 'inbound' | null;
  ferryRegion?: 'northern_ireland' | 'isle_of_man' | null;
  /** Isle of Man categorisation (set by the database from the product and postcodes). */
  isIsleOfMan?: boolean;
  iomRoute?: 'iom_ew' | 'iom_ni' | null;
  iomDirection?: 'outbound' | 'inbound' | null;
  foamStatus?: FoamStatus | null;
  foamPendingCollectionAt?: Date | null;
  foamPendingFoamingAt?: Date | null;
  foamFoamedAt?: Date | null;
  foamDeliveredToFerryAt?: Date | null;
  foamCrossedToNiAt?: Date | null;
  foamDeliveredNiAt?: Date | null;
  foamDeliveryPhotos?: string[] | null;
  foamHasPhotos?: boolean;
  /** Northern Ireland partner details: City Air Express label + BFS consignment number. */
  niPartnerLabelUrl?: string | null;
  niPartnerLabelUploadedAt?: string | null;
  niBfsNumber?: string | null;
  niBfsUpdatedAt?: string | null;
  /** Inbound Northern Ireland stages. */
  niInboundStatus?: NiInboundStatus | string | null;
  niInboundCollectedAt?: string | null;
  niInboundFerryCrossedAt?: string | null;
  niInboundReceivedAt?: string | null;


  collectionCode?: string;
  deliveryInstructions?: string;
  senderNotes?: string;
  receiverNotes?: string;
  /** Customer-chosen work address / neighbour details from the availability pages */
  senderAltLocation?: AltLocation | null;
  receiverAltLocation?: AltLocation | null;
  /** Set by the public order payload when that side belongs to a business account */
  senderIsBusiness?: boolean;
  receiverIsBusiness?: boolean;
  senderOpeningHours?: any | null;
  receiverOpeningHours?: any | null;
  senderPolygonSegment?: number;  // Changed from polygonSegment to senderPolygonSegment
  receiverPolygonSegment?: number; // Added receiverPolygonSegment for delivery addresses
  misallocated_at?: string | null;
  misallocated_from?: string | null;
  misallocated_by_name?: string | null;
  misallocated_original_by_name?: string | null;
  misallocated_original_at?: string | null;
  storage_locations?: any; // Add storage_locations field for database storage
  loaded_from_locations?: any; // Bays the bike was in before being loaded onto the van
  loaded_onto_van?: boolean; // Track if bikes have been loaded onto van
  loaded_onto_van_at?: Date; // Track when bikes were loaded onto van
  held_by_driver_name?: string | null; // Driver physically holding the bike (e.g. after a failed delivery)
  held_by_driver_at?: Date; // When that driver took possession
  collection_driver_name?: string | null; // Driver assigned for collection/pickup
  delivery_driver_name?: string | null; // Driver assigned for delivery
  trackingEvents?: {
    shipday?: {
      pickup_id?: string;
      delivery_id?: string;
      last_status?: string;
      last_updated?: string;
      updates?: ShipdayUpdate[];
    };
  };
  inspection_status?: 'pending' | 'inspected' | 'issues_found' | 'in_repair' | 'repaired' | null;
  inspectionSummary?: InspectionSummary | null;
  /** Set on the public booking while a repair invoice billed to the buyer is unpaid. */
  repairPaymentHold?: { invoice_numbers: string[]; amount_due: number | null } | null;
  createdViaApi?: boolean;
  guaranteedDelivery?: boolean;
  guaranteedDeliveryPayer?: 'account' | 'sender' | 'receiver' | string | null;
  guaranteedDeliveryAmount?: number | null;
  guaranteedDeliveryDate?: string | null;
  guaranteedDeliveryNote?: string | null;
  guaranteedDeliveryMarkedAt?: string | null;
  guaranteedDeliveryMarkedByName?: string | null;
  guaranteedDeliveryInvoiceNumber?: string | null;
  guaranteedDeliveryInvoiceId?: string | null;
  guaranteedDeliveryInvoiceUrl?: string | null;
  guaranteedDeliveryInvoicedAt?: string | null;
  collectionConfirmationSentAt?: Date | null;
  deliveryConfirmationSentAt?: Date | null;
};

export type InspectionSummary = {
  inspection_exists: boolean;
  inspected_at: string | null;
  has_issues: boolean;
  total_issues: number;
  pending_count: number;
  approved_count: number;
  declined_count: number;
  resolved_count: number;
  repairs_approved_at: string | null;
  repairs_declined_at: string | null;
  repairs_completed_at: string | null;
  report_url?: string | null;
};

export type CreateOrderFormData = {
  sender: {
    name: string;
    email: string;
    phone: string;
    address: {
      street: string;
      city: string;
      state: string;
      zipCode: string;
      country: string;
      lat?: number;
      lon?: number;
    };
  };
  receiver: {
    name: string;
    email: string;
    phone: string;
    address: {
      street: string;
      city: string;
      state: string;
      zipCode: string;
      country: string;
      lat?: number;
      lon?: number;
    };
  };
  bikeQuantity: number;
  bikes: Array<{
    brand: string;
    model: string;
    type: string;
    value?: string;
  }>;
  customerOrderNumber?: string;
  needsPaymentOnCollection: boolean;
  paymentCollectionPhone?: string;
  needsPaymentOnDelivery?: boolean;
  paymentDeliveryPhone?: string;
  isBikeSwap: boolean;
  partExchangeBikeBrand?: string;
  partExchangeBikeModel?: string;
  partExchangeBikeType?: string;
  partExchangeBikeValue?: string;
  isEbayOrder: boolean;
  collectionCode?: string;
  deliveryInstructions?: string;
  needsInspection: boolean;
  inspectionType?: 'inspection_only' | 'inspection_and_service';
  isBoxMyBike?: boolean;
  isWarehouseStorage?: boolean;
  boxBuyer?: { name: string; email: string; phone: string };
  // Legacy fields for backward compatibility
  bikeBrand?: string;
  bikeModel?: string;
  bikeType?: string;
};
