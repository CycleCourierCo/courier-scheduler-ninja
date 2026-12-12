// Part exchange (bike swap) rules for the Orders API. No imports, so Vitest tests the same code.
// A part exchange is two bookings: the outbound delivery, and a return leg that brings the
// traded-in bike back from the receiver to the sender — the same shape the website creates.

export const RETURN_ORDER_SUFFIX = '-RETURN'
const MAX_TEXT = 255

export interface PartExchangeBike {
  brand: string
  model: string
  type: string
  value: number | null
}

export type PartExchangeResult =
  | { bike: PartExchangeBike | null; error?: undefined }
  | { bike?: undefined; error: string }

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

/** Reads the traded-in bike from the request. No `part_exchange` object means no return leg. */
export function readPartExchange(
  body: Record<string, unknown> | null | undefined,
  typeById: Record<number, string>,
): PartExchangeResult {
  const raw = body?.part_exchange ?? body?.partExchange
  if (raw === undefined || raw === null) return { bike: null }
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    return { error: 'part_exchange must be an object with brand, model and type' }
  }
  const pe = raw as Record<string, unknown>

  const brand = text(pe.brand)
  const model = text(pe.model)
  if (!brand) return { error: 'Missing part_exchange.brand' }
  if (!model) return { error: 'Missing part_exchange.model' }

  let type = ''
  const typeId = pe.type_id ?? pe.bike_type_id
  if (typeId !== undefined && typeId !== null) {
    const id = Number(typeId)
    if (!Number.isInteger(id) || !typeById[id]) {
      return { error: `Invalid part_exchange.type_id: ${String(typeId).slice(0, 20)}. Must be 1-17.` }
    }
    type = typeById[id]
  } else {
    type = text(pe.type)
  }
  if (!type) return { error: 'Missing part_exchange.type (or part_exchange.type_id)' }

  if (brand.length > MAX_TEXT || model.length > MAX_TEXT || type.length > MAX_TEXT) {
    return { error: 'part_exchange fields are too long' }
  }

  let value: number | null = null
  if (pe.value !== undefined && pe.value !== null && pe.value !== '') {
    value = Number(pe.value)
    if (!Number.isFinite(value) || value < 0) {
      return { error: 'part_exchange.value must be a number of 0 or more' }
    }
  }

  return { bike: { brand, model, type, value } }
}

/** The return leg's order reference, so both legs can be found from the customer's own number. */
export function returnOrderNumber(customerOrderNumber: string | null | undefined): string | null {
  return customerOrderNumber ? `${customerOrderNumber}${RETURN_ORDER_SUFFIX}` : null
}

/**
 * The fields that differ on the return leg: the two contacts swap places, the traded-in bike
 * replaces the delivered one, and nothing that belongs only to the outbound delivery carries over.
 */
export function buildReturnLeg(input: {
  sender: unknown
  receiver: unknown
  bike: PartExchangeBike
  customerOrderNumber: string | null | undefined
  outboundTrackingNumber: string
  senderNotes?: string
  receiverNotes?: string
}) {
  const { bike } = input
  return {
    sender: input.receiver,
    receiver: input.sender,
    bike_brand: bike.brand,
    bike_model: bike.model,
    bike_type: bike.type,
    bike_value: bike.value,
    bikes: [{ brand: bike.brand, model: bike.model, type: bike.type, ...(bike.value !== null ? { value: bike.value } : {}) }],
    bike_quantity: 1,
    is_bike_swap: false, // the return leg is not itself a swap
    is_ebay_order: false,
    collection_code: null,
    needs_payment_on_collection: false,
    payment_collection_phone: null,
    needs_inspection: false,
    shopify_order_id: null,
    sender_notes: input.receiverNotes ?? '',
    receiver_notes: input.senderNotes ?? '',
    delivery_instructions: `Part exchange return for order ${input.outboundTrackingNumber}`,
    customer_order_number: returnOrderNumber(input.customerOrderNumber),
    pickup_date: null,
    delivery_date: null,
    scheduled_pickup_date: null,
    scheduled_delivery_date: null,
  }
}
