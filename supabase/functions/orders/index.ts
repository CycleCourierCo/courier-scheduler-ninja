import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1'
import { corsHeaders } from '../_shared/cors.ts'
import { initSentry, captureException, startSpan } from '../_shared/sentry.ts'
import { resolveNiDirection, resolveFerryRegion } from '../_shared/northernIreland.ts'
import { isIomRoute } from '../_shared/iomRoutes.ts'
import { buildFerryPartnerEmail } from '../_shared/ferryPartnerEmail.ts'
import { trackedFetch } from "../_shared/integrationLog.ts";
import { resolveApiCaller, apiAuthErrorResponse } from "../_shared/apiAuth.ts";
import { readPartExchange, buildReturnLeg, returnOrderNumber } from "../_shared/partExchange.ts";


// Bike type numeric ID mapping
const BIKE_TYPE_BY_ID: Record<number, string> = {
  1: 'Non-Electric - Mountain Bike',
  2: 'Non-Electric - Road Bike',
  3: 'Non-Electric - Hybrid',
  4: 'Electric Bike - Under 25kg',
  5: 'Electric Bike - Over 25kg',
  6: 'Cargo Bike',
  7: 'Longtail Cargo Bike',
  8: 'Stationary Bike',
  9: 'Kids Bikes',
  10: 'BMX Bikes',
  11: 'Boxed Kids Bikes',
  12: 'Folding Bikes',
  13: 'Tandem',
  14: 'Travel Bike Box',
  15: 'Wheelset/Frameset',
  16: 'Bike Rack',
  17: 'Turbo Trainer',
}

const BOXED_OR_NON_BIKE_TYPE_IDS = new Set([11, 14, 15, 16, 17])
const BOXED_OR_NON_BIKE_TYPES = new Set(
  [...BOXED_OR_NON_BIKE_TYPE_IDS].map((id) => BIKE_TYPE_BY_ID[id].toLowerCase()),
)

function includesUnboxedBike(bikes: unknown, fallbackType: string | null): boolean {
  if (Array.isArray(bikes) && bikes.length > 0) {
    return bikes.some((bike) => {
      if (!bike || typeof bike !== 'object') return false
      const item = bike as Record<string, unknown>
      const quantity = Number(item.quantity ?? 1)
      if (!Number.isFinite(quantity) || quantity <= 0) return false
      const typeId = Number(item.type_id)
      if (Number.isInteger(typeId)) return !BOXED_OR_NON_BIKE_TYPE_IDS.has(typeId)
      const type = typeof item.type === 'string' ? item.type.trim().toLowerCase() : ''
      return type !== '' && !BOXED_OR_NON_BIKE_TYPES.has(type)
    })
  }

  return Boolean(fallbackType && !BOXED_OR_NON_BIKE_TYPES.has(fallbackType.trim().toLowerCase()))
}

function escapeEmailHtml(value: unknown): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function resolveBikeTypeId(typeId: number | undefined | null): string | null {
  if (typeId === undefined || typeId === null) return null
  const resolved = BIKE_TYPE_BY_ID[typeId]
  if (!resolved) throw new Error(`Invalid bike_type_id: ${typeId}. Must be 1-17.`)
  return resolved
}

// Get ONLY lat/lon coordinates from an address string - does NOT modify any other fields
async function getCoordinates(addressString: string): Promise<{ lat: number; lon: number } | null> {
  const found = await getCoordinatesRaw(addressString)
  // Street lookups can pick the wrong town with the same name; trust the postcode if >2 km apart.
  const m = (addressString || '').match(/\b([A-Z]{1,2}\d[A-Z\d]?)\s*(\d[A-Z]{2})\b/i)
  if (!m) return found
  try {
    const r = await fetch(`https://api.postcodes.io/postcodes/${m[1]}${m[2]}`)
    if (!r.ok) return found
    const d = await r.json()
    const pc = typeof d?.result?.latitude === 'number' ? { lat: d.result.latitude, lon: d.result.longitude } : null
    if (!pc) return found
    if (!found) return pc
    const toRad = (x: number) => (x * Math.PI) / 180
    const h = Math.sin(toRad(pc.lat - found.lat) / 2) ** 2 + Math.cos(toRad(found.lat)) * Math.cos(toRad(pc.lat)) * Math.sin(toRad(pc.lon - found.lon) / 2) ** 2
    return 2 * 6371 * Math.asin(Math.sqrt(h)) > 2 ? pc : found
  } catch {
    return found
  }
}

async function getCoordinatesRaw(addressString: string): Promise<{ lat: number; lon: number } | null> {
  const geoapifyKey = Deno.env.get('GEOAPIFY_API_KEY');
  if (!geoapifyKey) {
    console.log('No Geoapify API key, skipping geocoding');
    return null;
  }
  
  try {
    const url = `https://api.geoapify.com/v1/geocode/search?text=${encodeURIComponent(addressString)}&filter=countrycode:gb&apiKey=${geoapifyKey}`;
    const response = await trackedFetch("geoapify", "geocode address", url);
    const data = await response.json();
    
    if (data.features && data.features.length > 0) {
      const coords = data.features[0].geometry.coordinates;
      console.log(`Geocoded "${addressString}" -> lat: ${coords[1]}, lon: ${coords[0]}`);
      return { lat: coords[1], lon: coords[0] };
    }
    console.log(`No geocoding results for: ${addressString}`);
  } catch (error) {
    console.error('Geocoding failed:', error);
  }
  return null;
}

// Resolves the address we collect from / deliver to for the customer behind a partner app.
// Preference: the address the customer saved against that connected app, otherwise their profile.
async function resolveCustomerContact(
  supabase: any,
  userId: string,
  grantId: string | null,
): Promise<any | null> {
  let saved: any = null
  if (grantId) {
    const { data } = await supabase
      .from('oauth_grant_addresses')
      .select('contact_name, contact_phone, address_line_1, address_line_2, city, county, postcode, country, lat, lon')
      .eq('grant_id', grantId)
      .maybeSingle()
    saved = data || null
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('name, company_name, email, phone, address_line_1, address_line_2, city, county, postal_code, country')
    .eq('id', userId)
    .maybeSingle()

  const street = [saved?.address_line_1 ?? profile?.address_line_1, saved?.address_line_2 ?? profile?.address_line_2]
    .filter((part: string | null | undefined) => part && String(part).trim().length > 0)
    .join(', ')
  const city = saved?.city ?? profile?.city ?? ''
  const postcode = saved?.postcode ?? profile?.postal_code ?? ''

  if (!street || !city || !postcode) return null

  return {
    name: saved?.contact_name || profile?.company_name || profile?.name || 'Customer',
    email: profile?.email || '',
    phone: saved?.contact_phone || profile?.phone || '',
    address: {
      street,
      city,
      state: saved?.county ?? profile?.county ?? '',
      zipCode: postcode,
      country: saved?.country ?? profile?.country ?? 'United Kingdom',
      ...(saved?.lat != null && saved?.lon != null ? { lat: Number(saved.lat), lon: Number(saved.lon) } : {}),
    },
  }
}

const handleRequest = async (req: Request, ctx: { userId: string | null }) => {
  // Initialize Sentry for this request
  initSentry("orders");

  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }


  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    
    const supabase = createClient(supabaseUrl, supabaseServiceKey)

    if (req.method === 'POST') {
      // API key or partner OAuth access token
      const caller = await resolveApiCaller(req, supabase)
      if (!caller.userId) {
        console.error('API authentication failed', { code: caller.error })
        return apiAuthErrorResponse(caller, corsHeaders)
      }

      ctx.userId = caller.userId
      const userId = caller.userId

      const body = await req.json()

      // Partner apps tell us which side of the job their customer is on; we fill that side
      // from the address saved against the connected app, falling back to the profile address.
      const rawCustomerSide = body.customerSide || body.customer_side || null
      const customerSide = rawCustomerSide === 'sender' || rawCustomerSide === 'receiver'
        ? rawCustomerSide
        : null
      if (customerSide) {
        const customerContact = await resolveCustomerContact(supabase, userId, caller.grantId ?? null)
        if (!customerContact) {
          return new Response(
            JSON.stringify({
              error: 'No collection/delivery address is set for this account. Add one in your profile under Connected apps.',
              code: 'CUSTOMER_ADDRESS_MISSING',
            }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          )
        }
        const provided = body[customerSide] && typeof body[customerSide] === 'object' ? body[customerSide] : {}
        body[customerSide] = {
          ...provided,
          name: customerContact.name,
          email: provided.email || customerContact.email,
          phone: customerContact.phone || provided.phone,
          address: customerContact.address,
        }
      }




      // Box My Bike: auto-fill depot as receiver so caller doesn't need to provide it.
      // The end buyer (who the boxed bike is going to) is captured separately so we
      // can keep them updated by email.
      const isBoxMyBike = body.isBoxMyBike || body.is_box_my_bike || false
      const rawBuyer = body.boxBuyer || body.box_buyer || null
      let boxBuyer: { name: string; email: string; phone: string } | null = null
      if (isBoxMyBike && rawBuyer && typeof rawBuyer === 'object') {
        const name = typeof rawBuyer.name === 'string' ? rawBuyer.name.trim() : ''
        const email = typeof rawBuyer.email === 'string' ? rawBuyer.email.trim() : ''
        const phone = typeof rawBuyer.phone === 'string' ? rawBuyer.phone.trim() : ''
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          return new Response(
            JSON.stringify({ error: 'boxBuyer.email must be a valid email address' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          )
        }
        if (name.length > 255 || email.length > 255 || phone.length > 50) {
          return new Response(
            JSON.stringify({ error: 'boxBuyer fields are too long' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          )
        }
        if (email) boxBuyer = { name, email, phone }
      }
      if (isBoxMyBike) {
        body.receiver = {
          name: "Cycle Courier Depot",
          email: "depot@cyclecourierco.com",
          phone: "01215050598",
          address: {
            street: "Lawden Road",
            city: "Birmingham",
            zipCode: "B10 0AD",
            country: "GB",
            lat: 52.4690197,
            lon: -1.8757663,
          },
        }
      }

      // Validate required fields
      const requiredFields = ['sender', 'receiver']
      for (const field of requiredFields) {
        if (!body[field]) {
          return new Response(
            JSON.stringify({ 
              error: `Missing required field: ${field}`, 
              code: 'VALIDATION_ERROR' 
            }),
            { 
              status: 400, 
              headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
            }
          )
        }
      }


      // Validate bikes array or individual bike fields
      let bikeBrand = ''
      let bikeModel = ''
      let bikeType: string | null = null
      let bikeValue: number | null = null
      let bikesArray: any[] | null = null
      
      try {
        if (body.bikes && Array.isArray(body.bikes) && body.bikes.length > 0) {
          bikesArray = body.bikes
          bikeBrand = body.bikes[0].brand || ''
          bikeModel = body.bikes[0].model || ''
          // Resolve type_id to string type (type_id takes precedence over type)
          if (body.bikes[0].type_id !== undefined) {
            bikeType = resolveBikeTypeId(body.bikes[0].type_id)
          } else {
            bikeType = body.bikes[0].type || null
          }
          bikeValue = body.bikes[0].value !== undefined ? Number(body.bikes[0].value) : null
          
          // Resolve type_id in each bike in the array
          bikesArray = body.bikes.map((bike: any) => {
            const resolved = { ...bike }
            if (bike.type_id !== undefined) {
              resolved.type = resolveBikeTypeId(bike.type_id)
            }
            return resolved
          })
        } else if (body.bike_brand) {
          bikeBrand = body.bike_brand
          bikeModel = body.bike_model || ''
        } else {
          return new Response(
            JSON.stringify({ 
              error: 'Missing bike information. Provide either bikes array or bike_brand field', 
              code: 'VALIDATION_ERROR' 
            }),
            { 
              status: 400, 
              headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
            }
          )
        }
        
        // Top-level bike_type_id / bike_type / bike_value override
        if (body.bike_type_id !== undefined) {
          bikeType = resolveBikeTypeId(body.bike_type_id)
        } else if (body.bike_type && !bikeType) {
          bikeType = body.bike_type
        }
        if (body.bike_value !== undefined && bikeValue === null) {
          bikeValue = Number(body.bike_value)
        }
      } catch (typeError) {
        return new Response(
          JSON.stringify({ 
            error: typeError instanceof Error ? typeError.message : 'Invalid bike type ID', 
            code: 'VALIDATION_ERROR' 
          }),
          { 
            status: 400, 
            headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
          }
        )
      }

      // Validate sender and receiver have required fields
      const validateContact = (contact: any, type: string) => {
        const required = ['name', 'phone', 'address']
        for (const field of required) {
          if (!contact[field]) {
            throw new Error(`Missing ${type}.${field}`)
          }
        }
      }

      try {
        validateContact(body.sender, 'sender')
        validateContact(body.receiver, 'receiver')
      } catch (error) {
        return new Response(
          JSON.stringify({ 
            error: error instanceof Error ? error.message : 'Validation error', 
            code: 'VALIDATION_ERROR' 
          }),
          { 
            status: 400, 
            headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
          }
        )
      }

      // Part exchange: a traded-in bike in `part_exchange` books the return leg as well.
      const partExchange = readPartExchange(body, BIKE_TYPE_BY_ID)
      if (partExchange.error || (partExchange.bike && isBoxMyBike)) {
        return new Response(
          JSON.stringify({
            error: partExchange.error || 'part_exchange cannot be combined with isBoxMyBike',
            code: 'VALIDATION_ERROR',
          }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
      const partExchangeBike = partExchange.bike ?? null
      const returnOrderFields = 'id, tracking_number, status, created_at, customer_order_number, sender, receiver, bike_brand, bike_model, bike_type, bike_value, bikes, bike_quantity, delivery_instructions'

      // Idempotency: if customer_order_number provided, return existing order on retry
      const customerOrderNumber = body.customerOrderNumber || body.customer_order_number || null
      if (customerOrderNumber) {
        const { data: existing } = await supabase
          .from('orders')
          .select('id, tracking_number, status, created_at, sender, receiver, bike_brand, bike_model, bike_type, bike_value, bikes, bike_quantity, is_bike_swap, is_ebay_order, collection_code, needs_payment_on_collection, needs_inspection, delivery_instructions')
          .eq('user_id', userId)
          .eq('customer_order_number', customerOrderNumber)
          .maybeSingle()
        if (existing) {
          console.log('Idempotent hit for customer_order_number:', customerOrderNumber, '-> order', existing.id)
          // A part exchange made earlier is returned with its return leg, never booked twice.
          let existingReturn: unknown = null
          if (existing.is_bike_swap) {
            const { data: returnLeg } = await supabase
              .from('orders')
              .select(returnOrderFields)
              .eq('user_id', userId)
              .eq('customer_order_number', returnOrderNumber(customerOrderNumber))
              .order('created_at', { ascending: true })
              .limit(1)
              .maybeSingle()
            existingReturn = returnLeg || null
          }
          return new Response(
            JSON.stringify({ ...existing, return_order: existingReturn, idempotent: true }),
            { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          )
        }
      }

      // Generate tracking number using the existing function
      const { data: trackingData, error: trackingError } = await supabase.functions.invoke('generate-tracking-numbers', {
        body: {
          generateSingle: true,
          senderName: body.sender.name || 'Unknown',
          receiverZipCode: body.receiver.address?.zipCode || body.receiver.address?.postal_code || body.receiver.address?.postcode || body.receiver.postcode || body.receiver.postal_code || '00'
        }
      })
      
      if (trackingError || !trackingData?.trackingNumber) {
        console.error('Failed to generate tracking number:', trackingError)
        return new Response(
          JSON.stringify({ 
            error: 'Failed to generate tracking number', 
            code: 'TRACKING_GENERATION_FAILED' 
          }),
          { 
            status: 500, 
            headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
          }
        )
      }

      const trackingNumber = trackingData.trackingNumber

      // The return leg runs receiver -> sender, so it gets its own tracking number before anything is saved.
      let returnTrackingNumber: string | null = null
      if (partExchangeBike) {
        const { data: returnTracking, error: returnTrackingError } = await supabase.functions.invoke('generate-tracking-numbers', {
          body: {
            generateSingle: true,
            senderName: body.receiver.name || 'Unknown',
            receiverZipCode: body.sender.address?.zipCode || body.sender.address?.postal_code || body.sender.address?.postcode || body.sender.postcode || body.sender.postal_code || '00'
          }
        })
        if (returnTrackingError || !returnTracking?.trackingNumber || returnTracking.trackingNumber === trackingNumber) {
          console.error('Failed to generate return tracking number:', returnTrackingError)
          return new Response(
            JSON.stringify({ error: 'Failed to generate tracking number', code: 'TRACKING_GENERATION_FAILED' }),
            { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          )
        }
        returnTrackingNumber = returnTracking.trackingNumber
      }

      // Northern Ireland is detected automatically from BOTH ends so that
      // API/Shopify orders behave exactly like web orders:
      //  - outbound (receiver in NI): enters the Foam My Bike pipeline
      //  - inbound (sender in NI): ferry partner collects in NI, we collect in Manchester
      const niDirection = resolveNiDirection(body.sender, body.receiver)
      const isNorthernIreland = niDirection !== null
      const ferryRegion = resolveFerryRegion(body.sender, body.receiver)
      const niTimestamp = new Date().toISOString()

      // Create order WITHOUT waiting for geocoding/emails/Shipday — those run in the background.
      const orderData = {
        user_id: userId,
        sender: body.sender,
        receiver: body.receiver,
        bike_brand: bikeBrand,
        bike_model: bikeModel,
        bike_type: bikeType,
        bike_value: bikeValue,
        bikes: bikesArray,
        bike_quantity: body.bikeQuantity || body.bike_quantity || 1,
        is_bike_swap: Boolean(partExchangeBike) || body.isBikeSwap || body.is_bike_swap || false,
        is_ebay_order: body.isEbayOrder || body.is_ebay_order || false,
        collection_code: body.collectionCode || body.collection_code || null,
        needs_payment_on_collection: body.needsPaymentOnCollection || body.needs_payment_on_collection || false,
        payment_collection_phone: body.paymentCollectionPhone || body.payment_collection_phone || null,
        delivery_instructions: body.deliveryInstructions || body.delivery_instructions || '',
        sender_notes: body.senderNotes || body.sender_notes || '',
        receiver_notes: body.receiverNotes || body.receiver_notes || '',
        customer_order_number: customerOrderNumber,
        shopify_order_id: body.shopifyOrderId || body.shopify_order_id || null,
        needs_inspection: body.needsInspection || body.needs_inspection || false,
        is_box_my_bike: body.isBoxMyBike || body.is_box_my_bike || false,
        box_my_bike_status: (body.isBoxMyBike || body.is_box_my_bike) ? 'awaiting_depot' : null,
        box_buyer: boxBuyer,
        is_northern_ireland: isNorthernIreland,
        ferry_region: ferryRegion,
        ni_direction: niDirection,
        // Which Isle of Man product was bought; the database works out the flag and direction from postcodes.
        iom_route: isIomRoute(body.iomRoute ?? body.iom_route) ? (body.iomRoute ?? body.iom_route) : null,
        foam_status: niDirection === 'outbound' ? 'pending_collection' : null,
        foam_pending_collection_at: niDirection === 'outbound' ? niTimestamp : null,
        status: 'created',
        tracking_number: trackingNumber,
        pickup_date: body.pickup_date || null,
        delivery_date: body.delivery_date || null,
        scheduled_pickup_date: body.scheduled_pickup_date || null,
        scheduled_delivery_date: body.scheduled_delivery_date || null,
        created_via_api: true
      }

      // Return leg of a part exchange: same account, contacts swapped, traded-in bike.
      const returnNiDirection = partExchangeBike ? resolveNiDirection(body.receiver, body.sender) : null
      const returnFerryRegion = partExchangeBike ? resolveFerryRegion(body.receiver, body.sender) : null
      const returnData = partExchangeBike && returnTrackingNumber
        ? {
            ...orderData,
            ...buildReturnLeg({
              sender: body.sender,
              receiver: body.receiver,
              bike: partExchangeBike,
              customerOrderNumber,
              outboundTrackingNumber: trackingNumber,
              senderNotes: orderData.sender_notes,
              receiverNotes: orderData.receiver_notes,
            }),
            is_box_my_bike: false,
            box_my_bike_status: null,
            box_buyer: null,
            is_northern_ireland: returnNiDirection !== null,
            ferry_region: returnFerryRegion,
            ni_direction: returnNiDirection,
            iom_route: null,
            foam_status: returnNiDirection === 'outbound' ? 'pending_collection' : null,
            foam_pending_collection_at: returnNiDirection === 'outbound' ? niTimestamp : null,
            tracking_number: returnTrackingNumber,
          }
        : null

      // Both legs go in as one insert, so a part exchange is never left with only one of them.
      const { data: insertedOrders, error: insertError } = await supabase
        .from('orders')
        .insert(returnData ? [orderData, returnData] : [orderData])
        .select()

      const order = (insertedOrders || []).find((o: any) => o.tracking_number === trackingNumber)
      const returnOrder = returnData
        ? (insertedOrders || []).find((o: any) => o.tracking_number === returnTrackingNumber) || null
        : null
      const orderError = insertError
        || (!order || (returnData && !returnOrder) ? { message: 'Order was not saved' } : null)

      // Link the return leg to its outbound booking so drivers see the two as one swap stop.
      // The swap itself is already saved; a failed link only means the driver sees two ordinary jobs.
      if (!orderError && order && returnOrder) {
        const { error: linkError } = await supabase.from('orders').update({ swap_partner_order_id: order.id }).eq('id', returnOrder.id)
        if (linkError) console.error('Part exchange link failed')
      }

      if (orderError) {
        console.error('Order creation failed:', orderError)
        return new Response(
          JSON.stringify({ 
            error: 'Failed to create order', 
            code: 'ORDER_CREATION_FAILED',
            details: orderError.message 
          }),
          { 
            status: 500, 
            headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
          }
        )
      }

      // ===== Background: geocoding, contacts, emails, Shipday =====
      const backgroundWork = (async () => {
        // Geocode addresses and update the order row
        try {
          const senderAddress = body.sender.address
          const receiverAddress = body.receiver.address
          const senderAddressString = [
            senderAddress?.street,
            senderAddress?.city,
            senderAddress?.zipCode || senderAddress?.postal_code || senderAddress?.postcode,
            'UK'
          ].filter(Boolean).join(', ')
          const receiverAddressString = [
            receiverAddress?.street,
            receiverAddress?.city,
            receiverAddress?.zipCode || receiverAddress?.postal_code || receiverAddress?.postcode,
            'UK'
          ].filter(Boolean).join(', ')

          const [senderCoords, receiverCoords] = await Promise.all([
            getCoordinates(senderAddressString),
            getCoordinates(receiverAddressString)
          ])

          const updatedSender = senderCoords
            ? { ...body.sender, address: { ...body.sender.address, lat: senderCoords.lat, lon: senderCoords.lon } }
            : body.sender
          const updatedReceiver = receiverCoords
            ? { ...body.receiver, address: { ...body.receiver.address, lat: receiverCoords.lat, lon: receiverCoords.lon } }
            : body.receiver

          if (senderCoords || receiverCoords) {
            await supabase
              .from('orders')
              .update({ sender: updatedSender, receiver: updatedReceiver })
              .eq('id', order.id)
            if (returnOrder) {
              await supabase
                .from('orders')
                .update({ sender: updatedReceiver, receiver: updatedSender })
                .eq('id', returnOrder.id)
            }
            // keep local body in sync for downstream contact upserts
            body.sender = updatedSender
            body.receiver = updatedReceiver
          }
        } catch (geoErr) {
          console.error('Background geocoding failed:', geoErr)
          captureException(geoErr)
        }

        // Upsert sender and receiver contacts, then link to order
        try {
          let senderContactId: string | null = null
          let receiverContactId: string | null = null

          if (body.sender?.email?.trim()) {
            const senderEmail = body.sender.email.trim().toLowerCase()
            const { data: senderContact, error: senderUpsertError } = await supabase
              .from('contacts')
              .upsert({
                user_id: userId,
                name: body.sender.name,
                email: senderEmail,
                phone: body.sender.phone || null,
                street: body.sender.address?.street || null,
                city: body.sender.address?.city || null,
                state: body.sender.address?.state || null,
                postal_code: body.sender.address?.zipCode || body.sender.address?.postal_code || body.sender.address?.postcode || null,
                country: body.sender.address?.country || null,
                lat: body.sender.address?.lat || null,
                lon: body.sender.address?.lon || null,
                updated_at: new Date().toISOString(),
              }, { onConflict: 'user_id,email', ignoreDuplicates: false })
              .select('id')
              .single()
            if (senderUpsertError) console.error('Failed to upsert sender contact:', senderUpsertError)
            else senderContactId = senderContact?.id || null
          }

          if (body.receiver?.email?.trim()) {
            const receiverEmail = body.receiver.email.trim().toLowerCase()
            const { data: receiverContact, error: receiverUpsertError } = await supabase
              .from('contacts')
              .upsert({
                user_id: userId,
                name: body.receiver.name,
                email: receiverEmail,
                phone: body.receiver.phone || null,
                street: body.receiver.address?.street || null,
                city: body.receiver.address?.city || null,
                state: body.receiver.address?.state || null,
                postal_code: body.receiver.address?.zipCode || body.receiver.address?.postal_code || body.receiver.address?.postcode || null,
                country: body.receiver.address?.country || null,
                lat: body.receiver.address?.lat || null,
                lon: body.receiver.address?.lon || null,
                updated_at: new Date().toISOString(),
              }, { onConflict: 'user_id,email', ignoreDuplicates: false })
              .select('id')
              .single()
            if (receiverUpsertError) console.error('Failed to upsert receiver contact:', receiverUpsertError)
            else receiverContactId = receiverContact?.id || null
          }

          if (senderContactId || receiverContactId) {
            await supabase
              .from('orders')
              .update({ sender_contact_id: senderContactId, receiver_contact_id: receiverContactId })
              .eq('id', order.id)
            if (returnOrder) {
              await supabase
                .from('orders')
                .update({ sender_contact_id: receiverContactId, receiver_contact_id: senderContactId })
                .eq('id', returnOrder.id)
            }
          }
        } catch (contactError) {
          console.error('Error upserting contacts:', contactError)
          captureException(contactError)
        }

        // Emails
        try {
          const { data: userProfile } = await supabase
            .from('profiles')
            .select('name, email')
            .eq('id', userId)
            .single()
          const userName = userProfile?.name || userProfile?.email || 'Customer'
          const userEmail = userProfile?.email

          if (userEmail) {
            await supabase.functions.invoke('send-email', {
              body: {
                to: userEmail,
                templateKey: "order.created",
                subject: 'Your Order Has Been Created - The Cycle Courier Co.',
                html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
              <h2>Hello ${userName},</h2>
              <p>Thank you for creating your order with The Cycle Courier Co.</p>
              <p>Your order has been successfully created. Here are the details:</p>
              <div style="background-color: #f7f7f7; padding: 15px; border-radius: 5px; margin: 20px 0;">
                <p><strong>Bicycle:</strong> ${`${bikeBrand} ${bikeModel}`.trim()}</p>
                <p><strong>Tracking Number:</strong> ${order.tracking_number}</p>${returnOrder ? `
                <p><strong>Part exchange return:</strong> ${escapeEmailHtml(`${returnOrder.bike_brand} ${returnOrder.bike_model}`.trim())} — ${returnOrder.tracking_number}</p>` : ''}
              </div>
              <p>We will send further emails to arrange a collection date and delivery with the sender and receiver.</p>
              <div style="text-align: center; margin: 30px 0;">
                <a href="https://booking.cyclecourierco.com/tracking/${order.tracking_number}" style="background-color: #4D6863; color: white; padding: 12px 20px; text-decoration: none; border-radius: 5px; font-weight: bold;">Track Your Order</a>
              </div>
              <p style="word-break: break-all; color: #4D6863;">https://booking.cyclecourierco.com/tracking/${order.tracking_number}</p>
              <p>The Cycle Courier Co. Team</p>
            </div>
          `,
                from: "CCC - Cycle Courier Co. <Ccc@notification.cyclecourierco.com>"
              }
            })
          }

          const shouldSendPreparationEmail = Boolean(body.sender?.email)
            && includesUnboxedBike(order.bikes, order.bike_type)

          if (shouldSendPreparationEmail) {
            const claimedAt = new Date().toISOString()
            const { data: claimedOrder, error: claimError } = await supabase
              .from('orders')
              .update({ bike_preparation_email_sent_at: claimedAt })
              .eq('id', order.id)
              .is('bike_preparation_email_sent_at', null)
              .select('id')
              .maybeSingle()

            if (claimError) {
              console.error('Could not claim bike preparation email:', claimError.message)
            } else if (claimedOrder) {
              const senderName = escapeEmailHtml(body.sender.name || 'there')
              const preparationText = `Hello ${body.sender.name || 'there'},

Preparing Your Bike for Collection

Your bike does not need to be boxed or professionally packaged — that's the whole point of our unboxed bike collection service.

We use custom bike racks, secure strapping and thick protective blankets to keep bikes protected during transport. However, if you have a few minutes before collection, there are a few simple things you can do to provide some extra protection.

Ideally, but not essential:

- 🚲 Remove the pedals where possible. (Not necessary for folding bikes.)
- 🛡️ Add foam lagging, pipe insulation or bubble wrap around the frame and other vulnerable tubes. We provide protective blankets, but every bit of extra protection helps.
- 🔌 Put chargers and accessories in a bag and securely attach it to the bike. Loose items can become separated or lost during transport.
- 🧰 Remove or secure any loose items such as bottles, pumps, lights, computers or removable accessories.
- 🔒 Make sure anything fitted to the bike is securely fastened and won't come loose during transport.

Don't worry if you can't do any of the above.

You do not need to box, dismantle or professionally package your bike. Our drivers are trained to handle bikes carefully, and we use dedicated racking, straps and protective blankets throughout the journey.

Simply have the bike ready and accessible at the agreed collection time, and we'll take care of the rest.

The Cycle Courier Co. Team`
              const { error: preparationError } = await supabase.functions.invoke('send-email', {
                body: {
                  to: body.sender.email,
                  templateKey: "order.unboxed_preparation",
                  subject: 'How to prepare your bike for your unboxed bike collection',
                  html: `
                    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #1f2937; line-height: 1.6;">
                      <p>Hello ${senderName},</p>
                      <h2>Preparing Your Bike for Collection</h2>
                      <p>Your bike does not need to be boxed or professionally packaged — that's the whole point of our unboxed bike collection service.</p>
                      <p>We use custom bike racks, secure strapping and thick protective blankets to keep bikes protected during transport. However, if you have a few minutes before collection, there are a few simple things you can do to provide some extra protection.</p>
                      <p><strong>Ideally, but not essential:</strong></p>
                      <ul>
                        <li>🚲 Remove the pedals where possible. (Not necessary for folding bikes.)</li>
                        <li>🛡️ Add foam lagging, pipe insulation or bubble wrap around the frame and other vulnerable tubes. We provide protective blankets, but every bit of extra protection helps.</li>
                        <li>🔌 Put chargers and accessories in a bag and securely attach it to the bike. Loose items can become separated or lost during transport.</li>
                        <li>🧰 Remove or secure any loose items such as bottles, pumps, lights, computers or removable accessories.</li>
                        <li>🔒 Make sure anything fitted to the bike is securely fastened and won't come loose during transport.</li>
                      </ul>
                      <p><strong>Don't worry if you can't do any of the above.</strong></p>
                      <p>You do not need to box, dismantle or professionally package your bike. Our drivers are trained to handle bikes carefully, and we use dedicated racking, straps and protective blankets throughout the journey.</p>
                      <p>Simply have the bike ready and accessible at the agreed collection time, and we'll take care of the rest.</p>
                      <p>The Cycle Courier Co. Team</p>
                    </div>
                  `,
                  text: preparationText,
                  from: 'CCC - Cycle Courier Co. <Ccc@notification.cyclecourierco.com>',
                },
              })

              if (preparationError) {
                console.error('Bike preparation email failed:', preparationError.message)
                await supabase
                  .from('orders')
                  .update({ bike_preparation_email_sent_at: null })
                  .eq('id', order.id)
                  .eq('bike_preparation_email_sent_at', claimedAt)
              }
            }
          }

          if (body.sender?.email) {
            await supabase.functions.invoke('send-email', {
              body: {
                to: body.sender.email,
                emailType: 'sender',
                orderId: order.id,
                name: body.sender.name,
                item: { name: `${bikeBrand} ${bikeModel}`.trim(), quantity: body.bikeQuantity || body.bike_quantity || 1 },
                baseUrl: 'https://booking.cyclecourierco.com'
              }
            })
          }

          if (body.receiver?.email) {
            await supabase.functions.invoke('send-email', {
              body: {
                to: body.receiver.email,
                templateKey: "order.delivery_notification",
                subject: 'Your Bicycle Delivery - The Cycle Courier Co.',
                html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
              <h2>Hello ${body.receiver.name},</h2>
              <p>A bicycle is being sent to you via The Cycle Courier Co.</p>
              <div style="background-color: #f7f7f7; padding: 15px; border-radius: 5px; margin: 20px 0;">
                <p><strong>Bicycle:</strong> ${`${bikeBrand} ${bikeModel}`.trim()}</p>
                <p><strong>Tracking Number:</strong> ${order.tracking_number}</p>
              </div>
              <p><strong>Next Steps:</strong></p>
              <ol>
                <li>We have contacted the sender to arrange a collection date.</li>
                <li>Once the sender confirms their availability, <strong>you will receive an email with a link to confirm your availability for delivery</strong>.</li>
                <li>After both confirmations, we will schedule the pickup and delivery.</li>
              </ol>
              <div style="text-align: center; margin: 30px 0;">
                <a href="https://booking.cyclecourierco.com/tracking/${order.tracking_number}" style="background-color: #4D6863; color: white; padding: 12px 20px; text-decoration: none; border-radius: 5px; font-weight: bold;">Track This Order</a>
              </div>
              <p style="word-break: break-all; color: #4D6863;">https://booking.cyclecourierco.com/tracking/${order.tracking_number}</p>
              <p>The Cycle Courier Co. Team</p>
            </div>
          `,
                from: "CCC - Cycle Courier Co. <Ccc@notification.cyclecourierco.com>"
              }
            })
          }

          // Outbound Northern Ireland: the ferry partner needs the NI-side details to
          // book their leg. Inbound jobs are booked in once the NI customer has chosen
          // their collection day (sent from the availability flow instead).
          // A part-exchange return leg heading to Northern Ireland / Isle of Man is booked in the same way.
          const ferryLegs = [
            { o: order, sender: body.sender, receiver: body.receiver, brand: bikeBrand, model: bikeModel,
              quantity: body.bikeQuantity || body.bike_quantity || 1, direction: niDirection, region: ferryRegion },
            ...(returnOrder && partExchangeBike
              ? [{ o: returnOrder, sender: body.receiver, receiver: body.sender, brand: partExchangeBike.brand,
                   model: partExchangeBike.model, quantity: 1, direction: returnNiDirection, region: returnFerryRegion }]
              : []),
          ]
          for (const leg of ferryLegs) {
            if (leg.direction !== 'outbound') continue
            const ferryEmail = buildFerryPartnerEmail({
              orderId: leg.o.id,
              ni_partner_token: leg.o.ni_partner_token,
              sender: leg.sender,
              receiver: leg.receiver,
              tracking_number: leg.o.tracking_number,
              bike_brand: leg.brand,
              bike_model: leg.model,
              bike_quantity: leg.quantity,
              ni_direction: leg.direction,
              is_northern_ireland: true,
              ferry_region: leg.region,
            })
            const { error: ferryError } = await supabase.functions.invoke('send-email', {
              body: {
                to: ferryEmail.to,
                templateKey: "ni.ferry_partner_booking",
                subject: ferryEmail.subject,
                html: ferryEmail.html,
                from: "CCC - Cycle Courier Co. <Ccc@notification.cyclecourierco.com>",
                reply_to: 'Info@cyclecourierco.com',
              }
            })
            if (ferryError) {
              console.error('Ferry partner notification failed:', ferryError.message)
            } else {
              await supabase
                .from('orders')
                .update({ ferry_partner_notified_at: new Date().toISOString() })
                .eq('id', leg.o.id)
            }
          }
        } catch (emailError) {
          console.error('Background email sending failed:', emailError)
          captureException(emailError)
        }

        // Automatic Shipday creation on booking is switched off (insert trigger disabled); staff push jobs manually.
      })()

      // @ts-ignore EdgeRuntime is provided by Supabase Edge Runtime
      if (typeof EdgeRuntime !== 'undefined' && (EdgeRuntime as any).waitUntil) {
        // @ts-ignore
        EdgeRuntime.waitUntil(backgroundWork)
      } else {
        // Fallback: don't block response but log
        backgroundWork.catch((e) => console.error('Background work error:', e))
      }

      return new Response(
        JSON.stringify({
          id: order.id,
          tracking_number: order.tracking_number,
          status: order.status,
          created_at: order.created_at,
          sender: order.sender,
          receiver: order.receiver,
          bike_brand: order.bike_brand,
          bike_model: order.bike_model,
          bike_type: order.bike_type,
          bike_value: order.bike_value,
          bikes: order.bikes,
          bike_quantity: order.bike_quantity,
          is_bike_swap: order.is_bike_swap,
          is_ebay_order: order.is_ebay_order,
          collection_code: order.collection_code,
          needs_payment_on_collection: order.needs_payment_on_collection,
          needs_inspection: order.needs_inspection,
          delivery_instructions: order.delivery_instructions,
          // The part-exchange return leg (receiver back to sender), or null when none was booked.
          return_order: returnOrder
            ? {
                id: returnOrder.id,
                tracking_number: returnOrder.tracking_number,
                status: returnOrder.status,
                created_at: returnOrder.created_at,
                customer_order_number: returnOrder.customer_order_number,
                sender: returnOrder.sender,
                receiver: returnOrder.receiver,
                bike_brand: returnOrder.bike_brand,
                bike_model: returnOrder.bike_model,
                bike_type: returnOrder.bike_type,
                bike_value: returnOrder.bike_value,
                bikes: returnOrder.bikes,
                bike_quantity: returnOrder.bike_quantity,
                delivery_instructions: returnOrder.delivery_instructions,
              }
            : null
        }),
        { 
          status: 201, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }


    if (req.method === 'GET') {
      // Require API key or partner OAuth token for GET, same as POST
      const caller = await resolveApiCaller(req, supabase)
      if (!caller.userId) {
        return apiAuthErrorResponse(caller, corsHeaders)
      }

      ctx.userId = caller.userId
      const userId = caller.userId


      const url = new URL(req.url)
      const orderId = url.pathname.split('/').pop()

      if (!orderId) {
        return new Response(
          JSON.stringify({ error: 'Order ID is required', code: 'MISSING_ORDER_ID' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      // Scope to caller's own orders and return only API-safe fields
      const { data: order, error } = await supabase
        .from('orders')
        .select('id, tracking_number, customer_order_number, status, created_at, updated_at, bike_brand, bike_model, bike_type, bike_quantity, bikes, is_bike_swap, is_ebay_order, needs_inspection, needs_payment_on_collection, delivery_instructions, pickup_date, delivery_date, scheduled_pickup_date, scheduled_delivery_date, pickup_timeslot, delivery_timeslot, order_collected, order_delivered, sender, receiver')
        .eq('id', orderId)
        .eq('user_id', userId)
        .maybeSingle()

      if (error || !order) {
        return new Response(
          JSON.stringify({ error: 'Order not found', code: 'ORDER_NOT_FOUND' }),
          { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      return new Response(
        JSON.stringify(order),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    return new Response(
      JSON.stringify({ error: 'Method not allowed', code: 'METHOD_NOT_ALLOWED' }),
      { 
        status: 405, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    )

  } catch (error) {
    console.error('Unexpected error:', error)
    return new Response(
      JSON.stringify({ 
        error: 'Internal server error', 
        code: 'INTERNAL_ERROR' 
      }),
      { 
        status: 500, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    )
  }
}

// Records one row per API call (no bodies, no PII) for API analytics.
const logApiRequest = async (
  req: Request,
  res: Response,
  startedAt: number,
  userId: string | null,
) => {
  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    )

    let endpoint = 'orders'
    try {
      const path = new URL(req.url).pathname.replace(/^\/functions\/v1\//, '')
      endpoint = req.method === 'GET' && path.split('/').length > 1 ? 'orders/:id' : path || 'orders'
    } catch (_e) {
      // keep default
    }

    let errorCode: string | null = null
    if (!res.ok) {
      try {
        const parsed = await res.clone().json()
        errorCode = typeof parsed?.code === 'string' ? parsed.code : null
      } catch (_e) {
        errorCode = null
      }
    }

    await supabase.from('api_request_logs').insert({
      user_id: userId,
      endpoint,
      method: req.method,
      status_code: res.status,
      duration_ms: Date.now() - startedAt,
      success: res.ok,
      error_code: errorCode,
    })
  } catch (e) {
    console.error('Failed to log API request:', (e as Error).message)
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const startedAt = Date.now()
  const ctx: { userId: string | null } = { userId: null }
  const res = await handleRequest(req, ctx)

  try {
    // @ts-ignore EdgeRuntime is available in Supabase Edge Functions
    EdgeRuntime.waitUntil(logApiRequest(req, res, startedAt, ctx.userId))
  } catch (_e) {
    void logApiRequest(req, res, startedAt, ctx.userId)
  }

  return res
})
