# In-house driver app (replaces the Shipday driver app)

Built from the brief, the 15 screens, the journey map and the design pack, in the brief's four phases. Each phase is checked with you before the next starts, and Shipday keeps running untouched until you switch a driver over.

## What is there today (checked in the app and the live data)

- Today's Route page exists: a loading list and a stop list that stays hidden until the driver starts the route. It is barely used: one route has ever been started and no proofs have been saved through it.
- Nothing checks that the driver is in the yard.
- Collected, delivered, failed, the customer emails and the rating request are all decided inside the Shipday update code. Nothing else can produce them the same way yet.
- Label scans record an action only (into a bay, onto a van, off a van). There is no "wrong bike" result.
- The damage check is photos or a "no damage" tick, once per booking, and cannot be edited. It has no marks on a bike outline and no record of who had the bike before.
- The 88 part-exchange bookings are not linked to their return bookings; the return is only found by its order reference.
- No van has rack or space details saved. A spaces-per-bike-type list already exists (cargo bike 2, trike 3, boxes and wheelsets a half).
- There is no per-driver switch for the new app, and two drivers share one Shipday carrier number.
- 50 drivers and 12 loaders have logins.

## Your answers, built in

- Yard: Birmingham Depot, B10 0AD, using its saved map position.
- Look: the designs' font and darker sage, on the driver screens only. The rest of the app keeps today's look.
- Racks: A, B and C with 4 spaces each on every van, no floor spots. Boxes and similar items load without a rack space. Bigger bikes take more than one space.
- Pay on delivery: creating a booking gains a pay-on-delivery tick, and ticking it asks for the phone number to call. The driver calls that number and gets a confirmed YES before handing over. We still never take money.
- Heavy e-bikes take one rack space.

## Phase 1: in the yard (screens 01, 02, 02b, 02c, 03)

Can go live while Shipday still runs the stops.

1. A switch on each driver's profile, "Uses the new driver app". Only switched-on drivers see the new screens.
2. Start shift: route name, van, counts of deliveries, collections and part-exchanges, first slot, heads-up tags. The button only works inside the yard. Outside it, the driver sees how far away they are.
3. Loading list: "loaded by you" and "checked by loader" progress; All, Depot and Drivers filters; depot bikes show their bay; bikes from other drivers are grouped by driver and van. E-bikes need charger, two keys, battery fitted and locked, and display ticked before they can be loaded.
4. Scan label: camera scanner with torch and "Type code". A match ticks the bike and shows its rack space in large type. Ticking by hand still works and is flagged to the office.
5. Rack spaces: suggested automatically so the last delivery goes in first; the driver or loader can change one. Bikes use the existing spaces list, rounded up to whole rack spaces, except heavy e-bikes, which take one. Items under one space show as "No rack space".
6. Damage on receipt: tap the bike outline to add a mark. A new mark needs a close-up, a whole-bike photo and a note. Earlier marks show as "Noted at collection". A "who had this bike" timeline. A new mark notifies the office and the previous holder.
7. Loader check, on the loader's own login: top-down van plan with the three racks, each bike with the driver's tick and the loader's tick, scan to check, then "Sign off & release van". The driver's phone updates live.
8. The route cannot be started until every bike has both ticks and the loader has signed off.

## Phase 2: on the road (screens 04, 05, 06)

1. Stop list in route order: stop number, tags (Collect, Deliver, eBay code, Check paid, E-bike, Part-ex swap), name, town and postcode, bike, rack space, 3-hour slot, ETA and a call button. Finished stops collapse to one line. Jobs at one address stay grouped as today.
2. Route map: numbered pins, the driver's own position, next-stop card with Navigate and Open job.
3. Job page: seller and buyer with Call and WhatsApp; sender notes, receiver notes, delivery instructions and office comments as separate blocks; bike and rack space.
4. Navigate marks the stop "on the way" and sends the customer the live link, replacing Shipday's text for switched-on drivers.

## Phase 3: at the stop (screens 07, 08, 09, 10, 11, 11b)

1. Confirm paid: call the payment contact (the call is logged), send a WhatsApp YES/NO and save the reply, or "confirmed by phone". Collection, or handover on a pay-on-delivery job, stays locked until confirmed.
2. eBay: the code in large digits, and an "I've given the code" tick before Start collection.
3. Collection: the six photos, damage marks or "No damage to note", accessories checklist with the brief's wording (Pedals bagged, Accessories bag attached, Wheels/thru-axles fitted, Lights/computer removed), signature and name, then scan into the rack space.
4. Delivery: scan first, the payment check when needed, e-bike items ticked one by one, six photos, "same condition as at collection", signature and name.
5. Wrong bike: a wrong label blocks the handover, shows what was scanned beside what the stop needs, and is logged as a near-miss.
6. Part-exchange: one stop, deliver the first bike, then collect the second with the "valued at £X, subject to condition" warning.
7. Pay-on-delivery tick added to the create-booking form. Ticking it makes the pay-on-delivery phone number required. Staff can change both on the order page.

## Phase 4: customer tracking and cutover (screen 12)

1. Tracking page: arrival window, "N stops away", live map once the driver is heading there, timeline, tips and "Add delivery notes".
2. Condition photos stay behind the postcode check, as today.
3. Drivers switched over one at a time. The two drivers sharing a carrier number are separated first.

## Left out, as the brief asks

Failed or refused stops, end-of-shift summary, the driver's van walk-round and ferry legs. "Not paid, can't collect" will say "Call the office" until the failed-stop design exists.

## To settle before the phase that needs it

- Phase 3: the WhatsApp YES/NO message has to be created and approved in SendZen before it can send. Until it is approved, the driver confirms by phone only.

## How each phase is checked

- A test for each rule in the brief's "Done means" list, with expected results taken from the brief.
- Phone-size screen checks against the designs, using the TEST routes and made-up bookings.
- A stop finished through the new path compared field by field with the same stop finished through Shipday.
- I cannot sign in to this project, so each phase needs one real driver and one real loader to try it before the next phase starts.

## Technical details

- Every database change is submitted for your approval with its SQL before it runs. No existing column is dropped or renamed. New functions have EXECUTE revoked from PUBLIC and anon.
- `create-shipday-order` is untouched. The status, email and rating logic in `shipday-webhook` is moved, unchanged, into `supabase/functions/_shared/legEvents.ts` with a `leg-event` function for the app; tests replay recorded Shipday events and assert identical `orders.status`, `tracking_events`, flags and emails before and after. This happens in phase 2 and is the riskiest step.
- Phase 1 schema:
  - `profiles.uses_inhouse_app boolean default false`
  - `van_load_items` (route_date, vehicle_id, saved_route_assignment_id, order_id, bike_index, slot_codes text[], unallocated, source, from_holder_id/name, driver_checked_at/via, loader_checked_by/at/via, unloaded_at)
  - `van_load_signoffs` (route_date, vehicle_id, saved_route_assignment_id, loader_id, signed_at, bike_count)
  - `handover_checks` (order_id, stage, driver_id, items jsonb)
  - `bike_damage_marks` (order_id, context, from_holder, to_holder, marks jsonb, photo paths). A new insert-only table rather than columns on `bike_damage_checks`, whose once-per-booking and photos-or-none rules would otherwise have to be loosened.
  - `label_scans.result text` (`ok` | `wrong_stop` | `manual`)
  - Rack layout fixed in code as A1–A4, B1–B4, C1–C4, so there is no `van_rack_slots` table.
- Driver reads and writes go through role-checked functions: `driver_shift_summary`, `driver_load_list`, `driver_load_tick`, `loader_van_check`, `loader_sign_off`. `driver_start_route` gains the yard and sign-off checks for switched-on drivers only. The yard radius is a setting, 150 m to start.
- Existing `loaded_onto_van*` columns keep being written through `label_scan_action('load_van')`.
- Later phases: `leg_events`, `payment_confirmations`, `orders.needs_payment_on_delivery`, `payment_delivery_phone`, `collection_code_given_at/by`, `swap_partner_order_id` (existing swaps backfilled by order reference), and extra fields on `driver_today_stops`.
- Code: `src/pages/driver/` and `src/components/driverApp/`; rules in `src/lib/driverApp/` (yard, racks, e-bike checks, stop gates) with tests. The driver look is a scoped theme on the driver shell built from new semantic tokens, so no component uses raw colours. Photos and proofs keep the existing phone queue and reserved upload paths.
- New data holds signatures, phone numbers, call logs and positions, so the privacy-by-design checks are applied in each phase.
