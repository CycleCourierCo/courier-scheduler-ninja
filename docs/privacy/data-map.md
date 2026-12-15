# Data map

App: Cycle Courier Co. booking and operations platform. Live at https://booking.cyclecourierco.com and https://courier-scheduler-ninja.lovable.app. The driver app wraps the same site.
Controller: Cycorco Ltd trading as Cycle Courier Co., 30 Wake Green Road, Birmingham, B13 9PB. Company no. 16220087.
ICO registration number: TO CONFIRM (user to fill in)
Privacy contact: privacy@cyclecourierco.com (named on the current privacy page; check that someone reads this mailbox)
Privacy notice version: none. The /privacy page says "Last updated: April 4, 2025" and has no version number.
Last reviewed: 2026-11-08 by /gdpr-audit (first audit, so this map is a first draft)

"TO CONFIRM" means the business has to decide. The suggested periods follow the UK defaults in the audit skill and are not legal advice.

## Personal data held

### Customers, senders and receivers

| Table / bucket | Fields | Whose data | Purpose | Lawful basis | Retention | Erasure action | Notes |
|---|---|---|---|---|---|---|---|
| orders | sender / receiver JSONB (name, email, phone, address, lat/lon), sender_notes, receiver_notes, alt locations (work address and hours, neighbour number; given by the customer or corrected by admin / customer service, each staff change noted in order_comments), payment_collection_phone, booked_by_name, driver names, guaranteed_delivery_note, ni_partner_token | Customers, senders, receivers, staff | Collect, store and deliver bikes; invoicing | Contract (legal obligation for the invoice fields) | TO CONFIRM. Suggest 6 years after completion, then anonymise. | Anonymise the sender/receiver snapshots and keep the financial fields | 8,982 rows, oldest 2025-03-19. No anonymise job yet. |
| contacts | name, email, phone, street, city, postcode, lat/lon, notes | Address-book contacts kept by business customers | Repeat bookings | Contract with the business customer; legitimate interests for the contact people | TO CONFIRM. Suggest deleting with the account, or after 2 years unused. | Delete | 10,889 rows |
| profiles | name, email, phone, address, company, accounts_email, lat/lon, special rates | Business and private account holders (staff fields listed separately below) | Accounts, pricing, invoicing | Contract | TO CONFIRM. Suggest account closure + 6 years for billing fields. | Anonymise | 254 rows. delete-user removes only the sign-in, not this row. |
| auth.users | email, phone, sign-in metadata, last sign-in | All account holders | Sign-in | Contract | Life of the account | Delete | 300 users. 0 dormant for 2+ years. |
| oauth_grant_addresses | contact_name, contact_phone, address, lat/lon | Customers of partner apps | Partner-app bookings | Contract | TO CONFIRM | Delete with the grant | |
| order_leg_availability, date_chase_log | Chosen dates, chase history | Senders, receivers | Scheduling | Contract | Same as orders | Delete with the order | |
| order_comments | admin_name, comment (free text) | Customers, staff | Internal order notes | Legitimate interests | Same as orders | Delete or anonymise | Free text, can pick up unnecessary details |
| bicycle_inspections, inspection_issues, inspection_comments, inspection_chases, inspection_stage_history (stage moves: staff name + time, staff-only), inspection_issue_photos (fault photos + staff name, private bucket; embedded in the customer report) | customer_name/email/phone/address, identity_notes, staff names, approval timestamps | Customers, receivers, mechanics | Workshop inspections, repair approvals and invoices | Contract | TO CONFIRM. Suggest 6 years. | Anonymise | identity_notes: check whether these record ID checks or theft checks (see Special category) |
| invoice_reminder_contacts | customer name, QuickBooks customer id, phone number chosen by staff for payment reminders | Invoiced customers (businesses and private payers) | WhatsApp payment reminders for unpaid invoices | Legitimate interests (collecting money owed) / contract | TO CONFIRM. Suggest delete once the customer has had no unpaid invoice for 12 months. | Delete | Service role only; set and read by the invoice reminder function (admin / customer service). Sent to SendZen when a reminder goes out. |
| inspection_upsell_offers | order link, private link code, when each offer email was sent, accepted time, invoice number | Buyers (receivers) of website orders | "Inspect and Service" offer emails and one-tap acceptance | Marketing: soft opt-in / legitimate interests — TO CONFIRM that buyers who did not place the booking themselves can be emailed offers; contract once accepted | Deleted with the order | Delete with the order | Service role only. Every email carries an opt-out link. Accepting creates a QuickBooks customer and invoice for the buyer (name, email). |
| delivery_ratings | order link, private link code, delivery time, delivering driver's name, hash of the receiver's email or phone (to avoid asking twice in 30 days), when the request was sent, 1–5 rating, optional free-text comment | Receivers of delivered bikes; delivery drivers (their name sits beside the rating) | Asking for a delivery rating, routing low ratings to customer service, per-driver service quality | Legitimate interests (service quality). The request is treated as marketing-like: opt-out link on every email, marketing_email_optouts honoured — TO CONFIRM soft opt-in covers receivers who did not book | Deleted with the order. TO CONFIRM a shorter period for comments (suggest 24 months) | Delete with the order | Service role only; admins read through delivery_ratings_data. Sent via Resend (email) and SendZen (WhatsApp). Low ratings and comments are copied into the Customer Service Inbox (cs_messages). Driver ratings are staff performance data — cover in the staff privacy notice. |
| bike_category_exports + bike-category-exports bucket | weekly CSV: tracking number, order date, booking account name, customer reference, bike brand/model/category, status. No sender or receiver details | Booking accounts (mostly businesses; a sole trader's name is personal data) | Checking bikes are booked under the right category | Legitimate interests (accurate pricing and billing) | 12 months, purged by the weekly run | Files expire; names in old files are not rewritten | Admin only, private bucket, 60-second download links. Emailed weekly to Info@cyclecourierco.com via Resend as an attachment. |
| marketing_email_optouts | SHA-256 of the email address only | Anyone who opted out of offer emails | Honour the opt-out | Legal obligation (PECR) | Kept indefinitely so the opt-out holds | Keep (no readable address stored) | Service role only |
| inspection-reports (bucket) | Inspection PDFs with customer and bike details | Customers | Reports | Contract | Same as inspections | Delete files | 148 files. Private bucket. Older PDFs kept public URLs for compatibility. |
| claims, claim_notes, claim_status_log, claim_evidence_files, claim-evidence (bucket) | Assessor and author names, notes, settlement and payment reference, photos | Claimants, staff | Damage claims | Legitimate interests (defending claims); contract | Claim closed + 6 years | Keep while open | 13 claims, 2 files |
| bike_damage_checks, bike-damage-photos (bucket) | Order link, photos of scratches and damage on the bike, or a no-damage confirmation; staff name and time | Customers (via order), staff | Record condition on arrival at the depot | Legitimate interests (damage-claim defence) | TO CONFIRM. Suggest same as claims. | Delete with order; anonymise staff name | Private bucket, signed links; staff-only. Insert-only except admin delete. |
| driver_bike_photos, driver-bike-photos (bucket) | Order link, driver photos of the bike at collection and delivery (drive side and non-drive side each as rear, middle and front; accessories; damage); driver name and time | Customers (via order), drivers | Record condition at collection and delivery | Legitimate interests (damage-claim defence) | TO CONFIRM. Suggest same as claims. | Delete with order; anonymise driver name | Private bucket, signed links; staff-only view. Added only through the PIN-checked driver-photos function; a driver can delete only their own photo while that stage is still open, otherwise admin delete only. The public page shows bike name and tracking number only. |
| workshop_messages | Order / inspection link, recipient name, message text, channel (WhatsApp or email), staff name and time; the customer's WhatsApp replies to a workshop message (text only, no photos), when staff first saw them, and a link to the support chat they arrived on. No phone number or email address is copied in. | Customers, senders, receivers, walk-in customers, workshop staff | Workshop asks or tells a customer something about their bike (service message, not marketing) | Contract | TO CONFIRM. Suggest same as inspections (6 years). | Delete with order/inspection; delete on request | Staff-only view (admin, mechanic, customer service, project manager). Sent only by the workshop-message function, which reads contact details from the booking; sent through SendZen (WhatsApp) or Resend (email), both existing processors. WhatsApp copies also appear in the support inbox. |
| driver_loading_attendance | Driver, date, on time for loading (yes/no), who marked it and when | Drivers, loaders | Decide the Loading pay on the driver's timeslip for that day | Contract (pay) | Same as timeslips (pay records) | Retain with pay records; removed with the driver's profile | Admins, loaders, route planners and timeslip admins can read; a driver can read their own. Written only through the role-checked set_driver_loading_attendance action (admins and loaders). |
| parts_inventory_items / _movements / _invoices / _alert_settings | Bike and van parts stock, who received/used/corrected it, supplier invoice files, and the staff emails and mobile numbers that get low-stock alerts | Staff, suppliers | Run the workshop and fleet parts stock and warn when parts run low; invoice photos are read automatically (Lovable AI, no retention) to suggest stock lines | Legitimate interests (running the business) | Invoices 6 years (purchase records); alert contacts until removed | Alert contacts deleted from the Alerts popup; staff names on movements anonymised on request | Bike parts: admins, mechanics, project managers (customer service read-only). Van parts: admins and fleet managers. Invoice files private to those who manage that stock room |
| driver_photo_pins, driver_photo_pin_attempts | Keyed hash of each driver's six-digit photo PIN; IP address and time of wrong-PIN tries | Drivers; anyone trying a PIN | Let drivers upload photos without signing in; block PIN guessing | Legitimate interests (security) | PIN until removed or driver deleted; attempts 24 hours | Delete | Service-role only; PIN never stored or returned in readable form. |
| lost_found_items, lost-found-photos (bucket) | Item name, photo, order link | Customers | Return lost items | Legitimate interests | TO CONFIRM. Suggest 12 months after closed. | Delete | |
| tracking-photos (bucket), orders.tracking_events | Replacement proof pictures uploaded by customer service when a driver's picture was wrong; links sit on the booking's tracking step | Customers, receivers (a picture can show a doorstep) | Correct proof of collection or delivery | Contract; legitimate interests (disputes) | Same as the booking's proof pictures: TO CONFIRM | Delete file; removed from tracking when taken off a step | Private bucket; only admin and customer service add, read or delete. Shown to customers only after the postcode check, through a long-lived signed link. Every edit is logged in order_comments (admin-only) with the step as it was before. |
| delivery_proofs, delivery_proof_uploads, delivery-proofs (bucket) | recipient_name, signature, photos, lat/lng, note | Receivers, drivers | Proof of delivery | Contract; legitimate interests (disputes) | TO CONFIRM. Suggest 2 years, longer if there is a claim. | Delete files and rows | 0 rows at the moment |
| foam-delivery-photos, foam-my-bike-labels, box-my-bike-labels (buckets) | Photos, labels showing names and addresses | Customers, receivers | Ferry and boxing services | Contract | TO CONFIRM | Delete files | |
| warehouse_stock | item_notes | Business customers | Stock storage | Contract | TO CONFIRM | | |
| tracking_postcode_attempts | ip, order_id, time | Anyone using public tracking | Rate limiting / abuse prevention | Legitimate interests (security) | Suggest 30 days | Delete | 12,604 rows since 2026-06-15. No purge job. |
| fleet_eta_links | sent_to_phone, sent_to_email, registration | Customers sent an ETA link | ETA sharing | Contract | Suggest expiry + 30 days | Remove the contact columns | Links expire after 12 hours, but the rows stay |

### Customer service and messaging

| Table / bucket | Fields | Whose data | Purpose | Lawful basis | Retention | Erasure action | Notes |
|---|---|---|---|---|---|---|---|
| cs_contacts, cs_channel_endpoints | display_name, email or phone handle | Anyone who contacts support | Support inbox | Legitimate interests; contract | Suggest 24 months after last message | Delete | 618 contacts |
| cs_conversations, cs_messages | Message bodies (HTML/text), previews | As above | Support | As above | Suggest 24 months unless linked to a claim | Delete | 5,013 messages since 2026-09-20 |
| cs-attachments (bucket) | Inbound email and WhatsApp attachments | As above | Support | As above | Same as messages | Delete files | 396 files |
| sms_messages, divergent_webhook_events | recipient_masked, status | Customers | SMS delivery records | Contract | Suggest 12 months | Delete | Number stored masked (good) |
| email_delivery_events | recipient, payload (JSONB), order link | Customers | Email delivery tracking | Legitimate interests | Suggest 12 months | Delete | 195,752 rows since 2026-06-23. No purge job. |
| custom_email_sends, scheduled_announcements | recipients, html_body | Customers | One-off and bulk messages | TO CONFIRM: contract for service notices; consent or soft opt-in if promotional | TO CONFIRM | | No opt-out or suppression list |
| webhook_delivery_logs | payload (full order, including addresses), response_body | Customers of partner/API accounts | Debugging partner webhooks | Legitimate interests | Suggest 90 days | Delete | 21,355 rows since 2025-11-17. No purge job. |
| customer_shopify_order_log | message, raw_payload | Customers of partner Shopify stores | Duplicate-safe booking | Contract | Suggest 90 days | Delete | 0 rows at the moment |
| api_request_logs | user_id, endpoint, status | API customers | Security and support | Legitimate interests | Suggest 90 days | Delete | 80,663 rows since 2026-08-10. No purge job. |
| integration_call_logs | provider, status (no personal data) | none | Monitoring | n/a | 30 days | Purged daily | Active cron job |
| invoice_history, quickbooks_unmatched_invoices | customer_name, customer_email | Customers | Invoicing | Legal obligation | 6 years after the financial year | Keep | |

### Staff, drivers and mechanics

| Table / bucket | Fields | Whose data | Purpose | Lawful basis | Retention | Erasure action | Notes |
|---|---|---|---|---|---|---|---|
| profiles (staff fields) | hourly_rate, per_mile_rate, pay_type, workshop_hourly_rate, licence_number, licence_expiry, licence file paths | Drivers, mechanics, staff | Employment, pay, right to drive | Contract (employment); legal obligation | TO CONFIRM. Suggest leaving + 6 years for pay, and leaving + 6 months for licence copies. | Delete licence files | |
| driver-licences (bucket) | Licence front/back images, DVLA check code | Drivers | Licence checks | Legal obligation / legitimate interests | As above | Delete files | 58 files. Check codes can reveal driving endorsements, which count as criminal offence data. |
| timeslips, mechanic_timeslips | Hours, pay, job locations, clock-in/out GPS, clock-in/out photos, admin_notes | Drivers, mechanics | Pay and time records | Contract; legal obligation (pay records) | Suggest 6 years for pay; 12 months for photos and GPS | Delete photos and GPS early | 95 mechanic timeslips |
| payroll_runs, payroll_vendor_links, payroll_settings | Weekly pay total per staff member (name, hours, miles, pay); link to their QuickBooks supplier; the WhatsApp number that receives the weekly summary | Drivers, mechanics; the payroll contact | Paying staff; QuickBooks bills per approved timeslip; weekly pay summary by WhatsApp (via SendZen) to the payroll contact | Contract; legal obligation (pay records) | 6 years (pay records) | Admin-only; supplier links are server-only. QuickBooks receives staff name, email and pay; SendZen/WhatsApp receives names and weekly totals | New Dec 2026 |
| timeslips (training link) | For a training run: the trainer's extra timeslip records which driver was trained (trained_driver_id) and that driver's timeslip. The trainer's QuickBooks bill names the driver trained. QuickBooks suppliers are now created when a driver or mechanic is registered (name only, no email address sent) | Drivers | Paying the trainer for a training day (contract) | Trainer sees the trained driver's name on their own training timeslip; admins and timeslip admins see both; the trained driver sees nothing; QuickBooks (bill wording) | Same as timeslips and pay records (6 years) |
| mechanic-clock-photos (bucket) | Clock-in selfies | Mechanics | Proof of attendance | Legitimate interests | TO CONFIRM. Suggest 3 to 12 months. | Delete files | 196 files. No purge job. |
| driver_positions | Phone GPS while on shift | Drivers | Live tracking, ETAs | Legitimate interests | 90 days | Purged daily | Recorded only between Start shift and Stop shift |
| fleet_position_history, fleet_snapped_paths | Van GPS every 2 minutes, 04:00 to 22:00 | Drivers (linked through van assignment) | Live map, route deviation | Legitimate interests | 90 days (history). Snapped-path cache: TO CONFIRM | Purged daily (history only) | 61,792 rows |
| label_scans | user_id, role, action, lat/lon | Staff | Chain of custody | Legitimate interests | TO CONFIRM. Suggest 2 years. | | |
| van_load_items, van_load_signoffs, handover_checks | Which bike went on which van and rack space; who loaded it, who checked it, who had it before; e-bike items ticked; scan or tick by hand | Drivers, loaders; customers (via order) | Chain of custody and loading control for the in-house driver app | Legitimate interests (damage-claim defence, operations) | TO CONFIRM. Suggest same as claims. | Delete with order; anonymise staff names | Written only through role-checked database functions; office staff read-only. |
| bike_damage_marks, bike-damage-photos/<order>/handover (bucket) | Marks on the bike outline with a note and two photos; who had the bike before and who took it over | Drivers; customers (via order) | Record new damage when a bike changes hands | Legitimate interests (damage-claim defence) | TO CONFIRM. Suggest same as claims. | Delete with order; anonymise staff names | Insert-only. Private bucket; drivers may upload only for bikes on their own route. A new report emails the office and the previous holder (Resend). |
| leg_events | Which booking leg a driver set off for, when, the live link sent and which channels reached the customer (text, WhatsApp, email). No message content, phone number or position is stored | Drivers; customers (via order) | Tell the customer once that the driver is on the way; evidence for "nobody told me" complaints | Contract (delivery); legitimate interests (operations) | TO CONFIRM. Suggest same as claims. | Delete with order; anonymise driver name | Written only by the leg-event function (driver of today's started route); office staff read-only. The customer is sent a service message by text (Divergent Connect), WhatsApp (SendZen) if the text fails, and email (Resend). The live link shows the van tracker or the driver's phone position, whichever is newer, and closes when the stop is finished or at the end of the day. |
| saved_route_assignments.shift_started_at; profiles.uses_inhouse_app | When the driver started their shift in the yard; whether the driver uses the in-house app | Drivers | Yard check before a route starts | Legitimate interests | With the route record | | The phone's position is checked against the yard at that moment and not stored. |
| driver_absence_requests, driver_availability_overrides, driver_weekly_availability, van_unavailability | Leave dates, notes, decision reason | Drivers | Rota | Contract | TO CONFIRM | | Notes are free text and could pick up health reasons |
| review_cycles, review_ratings, review_responses, review_actions | Scores, meeting notes, employee comments | Staff | Performance reviews | Contract (employment); legitimate interests | TO CONFIRM. Suggest leaving + 6 years. | | |
| tasks, task_comments, kb_* | Assignee, comments | Staff | Internal work | Legitimate interests | TO CONFIRM | | |
| fleet_inspections, vehicle_issues, fleet_repair_jobs, fleet_audit_log, fuel_transactions, fuel_cards, caz_charges | Inspector and verifier names, notes, card names | Drivers, fleet staff | Vehicle safety and costs | Legal obligation (roadworthiness); legitimate interests | TO CONFIRM. Suggest 15 months minimum for safety inspections (DVSA guidance), up to 6 years for costs. | Keep | |
| fleet_repair_providers | Name, email, phone, address | Garage contacts | Repairs | Legitimate interests | While in use | Delete | Mostly business contacts |
| user_roles | Role assignments | Staff | Access control | Contract | Life of the account | Delete | |

## Processors and recipients

| Service | What it receives | Hosting region | DPA in place | Transfer mechanism | In privacy notice |
|---|---|---|---|---|---|
| Supabase (Lovable Cloud) | All app data and files | TO CONFIRM project region | TO CONFIRM | TO CONFIRM | No |
| Lovable | Code; data during development; hosting | TO CONFIRM | TO CONFIRM | TO CONFIRM | No |
| Shipday | Driver names, sender/receiver names, phones, addresses, proof of delivery | US | TO CONFIRM | TO CONFIRM (UK–US data bridge or IDTA) | No |
| QuickBooks (Intuit) | Customer names, emails, billing addresses, invoices | US/UK | TO CONFIRM | TO CONFIRM | No |
| Shopify (own store and customers' stores) | Orders, customer details, fulfilment tracking | Canada/US | TO CONFIRM | TO CONFIRM | No |
| Resend | Email addresses, email content, inbound support email | US | TO CONFIRM | TO CONFIRM | No |
| SendZen (WhatsApp Business / Meta) | Phone numbers, message content, inbound messages | TO CONFIRM | TO CONFIRM | TO CONFIRM | No |
| Divergent Connect (api.connect.ms) | Phone numbers, SMS content | TO CONFIRM | TO CONFIRM | TO CONFIRM | No |
| Google Maps Platform (Routes, Roads, Maps JS) | Stop coordinates, addresses, van GPS traces; visitors' IP addresses | US | TO CONFIRM | TO CONFIRM | No |
| Google Fonts | Visitors' IP addresses (fonts load from Google on every page) | US | n/a | TO CONFIRM | No |
| Geoapify | Addresses typed into search, geocoding | EU (Germany) | TO CONFIRM | n/a | No |
| postcodes.io | Postcodes | UK | n/a | n/a | No |
| OpenStreetMap tile servers | Visitors' IP addresses (map tiles on Live Map, ETA page and others) | UK/EU | n/a (usage policy) | n/a | No |
| Verso (route optimisation) | Stop addresses and coordinates, time windows | TO CONFIRM | TO CONFIRM | TO CONFIRM | No |
| Radius Velocity | Van positions (inbound) and vehicle data | UK | TO CONFIRM | n/a | No |
| DVLA Vehicle Enquiry Service | Vehicle registrations | UK | n/a | n/a | No |
| Inspectabike | Receiver/sender name, bike details, tracking number | TO CONFIRM | TO CONFIRM | TO CONFIRM | No |
| Partner apps (OAuth clients, e.g. VeloDealer) and customer webhooks | Order details including addresses for that customer's orders | Varies | TO CONFIRM (these are separate controllers or processors) | TO CONFIRM | No |
| Sentry | Errors, IP address, user id and email, masked session replays (10% of sessions, all sessions that hit an error) | TO CONFIRM (DSN host is ingest.de, so EU) | TO CONFIRM | n/a if EU | No |
| PostHog | Page views, clicks, user id and email (identify), cookies | EU (default region) | TO CONFIRM | n/a if EU | No |
| Trustpilot | Links in emails only; no data sent by the app | n/a | n/a | n/a | n/a |

Secrets with no current code use: OPTIMOROUTE_API_KEY, TWOCHAT_API_KEY, TWOCHAT_FROM_NUMBER. If these services are no longer used, delete the secrets and end any accounts.

## Cookies and tracking

Found by reading the code. Not yet checked in a fresh browser.

| Name / script | Purpose | Category | Duration |
|---|---|---|---|
| sb-<project>-auth-token (localStorage) | Login session | Necessary | Session / refresh |
| PostHog cookie + localStorage (ph_*) | Product analytics, autocapture, identify by email | Exempt only with clear information and an easy opt-out (DUAA); neither exists today | 1 year (PostHog default) |
| Sentry Session Replay + tracing | Error monitoring and replays (text and inputs masked by default) | Arguably security/exempt; needs explaining | Session |
| Google Fonts (fonts.googleapis.com) | Font files | Not a cookie, but sends visitors' IP addresses to Google | n/a |
| cdn.gpteng.co/gptengineer.js | Lovable platform script | TO CONFIRM purpose | n/a |
| Route-tab / UI localStorage keys (safeStorage, stashed route stops) | App functionality | Necessary | Short-lived |

## Legitimate interests notes

- Route deviation and van tracking: needed to run the routes, give customers ETAs and settle disputes. Drivers expect their van to be tracked on shift. Safeguards: kept for 90 days, phone tracking only between Start and Stop shift, only fleet staff can see it. TO CONFIRM: drivers have been told in writing.
- Rate-limit IP logs (tracking_postcode_attempts): needed to stop people guessing postcodes to see tracking details. Low impact. Safeguard to add: purge after 30 days.
- Damage claims evidence: needed to defend legal claims. Kept until the claim closes + 6 years.
- Support inbox: needed to answer questions and keep a record of what was agreed. Safeguard to add: a fixed retention period.

## Special category and criminal offence data (TO CONFIRM)

- DVLA licence check codes and licence images (driver-licences bucket, profiles.licence_*) can reveal driving endorsements. The ICO treats these as criminal offence data. You need a DPA 2018 Schedule 1 condition (normally para 1, employment) and an appropriate policy document.
- bicycle_inspections.identity_notes: confirm what staff write here, for example ID checks or stolen-bike checks.
- Free-text notes (driver_absence_requests.note, admin_notes, order_comments) could pick up health details. Tell staff not to record health reasons there.

## Change log

- 2026-11-08: First version, written by /gdpr-audit from the live database and the code.
- 2026-12-06: Added the weekly bike category export (table, private bucket, office email).
- 2026-12-07: Training timeslips copy stop/job counts, job locations and existing Google Maps links from the trained driver's slip, for training-day records (contract / legitimate interests). Existing timeslip permissions and retention apply; vehicle and saved-route assignment are not copied. Staff notice wording: "Training timeslips include the stops and map links for the training day, visible to the trainer and authorised timeslip staff."

## Supplier price lists (11 December 2026)

`parts_suppliers`, `parts_supplier_prices` and `parts_supplier_imports` keep commercial supplier codes and prices and the staff id/name who uploaded the list. `inspection_issue_supplier_parts` keeps a snapshot of the chosen part and trade cost per bike issue. Purpose/lawful basis: legitimate interests in workshop purchasing and an auditable repair cost. Price lists contain no customer contacts and are parsed locally, not sent to AI. Staff identities are anonymised on request; commercial import audit records are retained with purchase records (6 years); issue-part snapshots are removed with the issue. Trade costs live separately from customer-readable inspection issues, with parts-staff-only access. No FTP/SFTP credentials are collected or stored yet; automatic delivery waits on an external SFTP space and a connection trial.
- 2026-12-15: Driver app phase 1 (yard): van load, loader sign-off, e-bike checks and damage marks on handover added; yard check uses the phone position without storing it; new damage reports email the office and the previous holder.
- 2026-12-15: Driver app phase 2 (on the road): leg_events added; switched-on drivers see seller and buyer names and phone numbers, booking notes and the last five office comments for stops on their own started route; customers get an on-the-way text and email with a live link; live links can use the driver's phone position when the van has no fresh tracker position.
