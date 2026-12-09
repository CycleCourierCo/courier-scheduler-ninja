# Project architecture

- Lost and Found: order-linked, private item-scoped photos; admin/CS/loader only (RLS + routes); location checks save independently. Stages: LOST_FOUND_STAGES (lostFoundService.ts) + table check; Posted needs tracking

- Thermal-label QR codes use a stable public tracking URL, print at the bottom-right of the label with a four-module quiet zone, and take the largest whole number of 203-dpi dots (three to five) that still fits; future signed-in destinations should be resolved at the destination so existing labels remain usable.

- Below laptop width the inbox shows either tickets or the route-selected conversation, with details in a sheet and collapsible ticket controls; its height is measured below the site header so only message history scrolls and the reply box remains visible.

- Public inspection decisions go through the `public-inspection-approval` Edge Function; privileged database approval helpers remain service-role-only to prevent direct browser execution.
- Warehouse bike-storage anniversaries are calculated in Europe/London and billed through the weekly QuickBooks invoice path with a service-role-only bike-month ledger, so missed months can be caught up without duplicate charges.
- Unboxed-bike preparation emails are sent from the order-creation background workflow to the collection contact and use an atomic order timestamp claim to prevent duplicates.
- Order-invoice links: many-to-many table; payment state syncs to quickbooks_invoice_status, paid/overdue via _shared/invoicePaymentStatus.ts; admin/CS-only.
- All labels share labelUtils' renderer with original one-bit artwork embedded in labelArtworkData.ts (no fetch), so printing works on any domain; email images use the booking domain, never the password-protected published URL.
- Bookable product names come from one master list in the bike pricing constants; booking dropdowns, API and consistency report all read it so names cannot drift.
- Order cancellation time/user is stamped by a database trigger on orders.status; the cancelled-but-invoiced audit reads it with order_invoice_links, so every cancel path is covered.

- Bulk van loading uses one load_orders_onto_van call — per-bike saves lock the Loading page.
- Staff-visible pages must be added to the hardcoded ADMIN_MENU_SECTIONS list in Layout.tsx as well as the route/permissions config — the admin menu does not read the permissions matrix, so a page can be reachable yet absent from the menu.
- Order webhooks fan out to customer webhook configs and to partner apps (oauth_clients.webhook_url) the customer has an active OAuth grant with, deduped by URL — a sign-in connection alone must be enough for a partner to receive updates.
- Customer SMS goes through supabase/functions/_shared/divergentSms.ts (Divergent Connect), sent alongside WhatsApp and logged in sms_messages; delivery/replies arrive at divergent-webhook — one helper keeps sender, length limit and logging consistent.
- Tests: vitest (`npx vitest run`), *.test.ts beside the code, one per business rule.
- Colour comes only from the semantic tokens in src/index.css (status-*, segment-*, primary etc.); components never use raw palette utilities, and email hexes live once in _shared/emailLayout.ts mirrored by src/utils/emailBrand.ts — one source of colour keeps print, dark mode and email from drifting.
- 48px controls come from Layout's FLOOR_SCREEN_PATHS/doorstep shell; add floor routes there.
- Customer-facing follow-ups after a browser action (e.g. availability confirmation emails, NI ferry booking) are sent by an Edge Function in the background, not chained in the browser — closing the page must not lose them.
- Admin-editable email settings live in email_templates and are applied inside send-email by template key (update.<stage> / type.<emailType>); a missing or broken template always falls back to the built-in email so customers never get a blank message.
- Van mileage: lib/odometer.ts; baseline purchase_mileage + readings + timeslip miles.
- Fleet cost/mile, mpg, services: loadFleetOverview.
- Fleet module: vehicles is the only van record; every change to vehicles, vehicle_issues, odometer readings and service logs/schedules is written to fleet_audit_log by the fleet_audit_trigger (read-only to admin/fleet_manager via is_fleet_staff) — history can't be silently edited from the app.
- Fleet inspections copy checklist items into fleet_inspection_results when started and lock once final (database trigger); corrections are new linked inspections, and defect rules (Red needs evidence + verifier to close) are enforced by a vehicle_issues trigger — so past records can't be rewritten and closure rules hold on every path.
- Fleet costs come only from fleet_repair_jobs plus vehicle_maintenance_logs without repair_job_id (src/lib/fleet/repairs.ts) — a repair that also rolls a service schedule forward is counted once. Finalising an inspection updates tyre tread, mileage and next_inspection_due in a database trigger so dashboard figures follow real inspections.
- Route-side van warnings come only from fleet_vehicle_warnings (planners see warning text, never defect records) via FleetVehicleWarnings; they never block or change the van, and red acknowledgements go to fleet_route_warning_acks. Fleet alert emails are queued by database triggers/cron to the fleet-alerts function (X-Cron-Secret) so every save path notifies.
- Radius Velocity tokens live only server-side (radius-positions function + service-role fleet_integration_tokens); the browser only receives trimmed positions for fleet staff — keeps telematics credentials and driver phone data out of the client.
- Each timeslip links to one saved route (timeslips.saved_route_id); a trigger freezes the plan into planned_snapshot, and planned-vs-completed reports read that snapshot so later edits to the saved route never rewrite history.
- Driver app = this web app wrapped by Capacitor (capacitor.config.ts); native-only APIs live in src/lib/driverApp/native.ts with browser fallbacks, so the website keeps working without the native shell.
- Drivers read their day only via driver_today_stops, keyed on saved_route_assignments.driver_id (timeslips are post-shift, planned-vs-actual only); stops stay hidden until driver_start_route stamps started_at. Proofs queue on the phone before upload so poor signal never loses them.
- Saved routes are assigned to a van per date in saved_route_assignments; triggers copy the route onto that van's timeslip (before the planned-snapshot freeze), so van assignment is the single way a route reaches a driver.
- Stop ETAs (Radius position → remaining stops, +15 min per earlier stop) are computed only in eta-link using supabase/functions/_shared/stopEta.ts, which has no imports so Vitest tests the same rule.
- The Live Map's driven line is road-snapped by the snap-path function (Google Roads) and cached in service-role-only fleet_snapped_paths; deviation and mileage maths always use the raw tracker points, so snapping never changes what gets flagged.
- Label QR scans resolve by role at the destination: staff bike cards and scan actions go only through label_lookup / label_scan_action (security definer, role-checked) and every staff action is written to label_scans — printed labels never change and the chain of custody covers every scan path.
- Staff scan cards open only as a popup on staff pages (?scan=<ref>); signed-in staff opening a tracking link are redirected there, so the public tracking page never shows staff data.
- Label scan role tabs use the shared role-to-panel mapping and only expose assigned views; switching views never changes server permissions.
- Bay QR labels encode CCCBAY:<bay>[-<slot>] (parseBayCode in src/lib/labelScan.ts) and every scan-to-bay path saves through label_scan_action — bike and bay codes never mix; each scan is logged and moves, never copies, the bike.
- Service intervals resolve van override > fleet_service_interval_defaults > built-in DEFAULT_INTERVALS in computeNextDue; bulk servicing saves through fleet_bulk_log_service, and a mileage on any service record is also stored as an odometer reading — one rule for all vans, odometer stays in step.
- NI ferry-partner links carry orders.ni_partner_token (?k=); partner reads/writes check it and submit_ni_partner_details is service-role-only — the public tracking id must never authorise writes.
- Driver proofs of delivery reserve exact file paths in delivery_proof_uploads before insert-only uploads; the final proof must match that reservation, and unattributed phone-queue entries are quarantined — retries cannot replace evidence or upload under another login.
- Duplicate-safe writes claim first: customer Shopify lines insert their unique order-log row before booking, return-to-seller relies on one return per returned_from_order_id (unique index), and set_order_availability returns {error} for a wrong postcode instead of raising so failed attempts are kept.
- Sensitive columns are pinned by BEFORE UPDATE guard triggers (profiles pay/pricing, review_cycles parties, inspection_issues customer/mechanic limits) rather than column lists in RLS — every update path, including future ones, is covered.
- Edge functions that act for the business (webhook dispatch, credentialed proxies, unrestricted email) gate callers with _shared/staffAuth.ts identifyCaller (service role, X-Cron-Secret, or an explicitly allowlisted staff role); inbound webhooks fail closed when their secret is unset — one caller check keeps every path consistent.
- New public-schema functions must explicitly `REVOKE EXECUTE ... FROM PUBLIC, anon` in the same migration unless a signed-out website flow calls them; a 2026-10-28 sweep revoked anon/PUBLIC EXECUTE from all app functions (keep-list: availability, NI partner, public tracking/inspection/repair-offer, OAuth client lookup) and fully locked get_vault_secret to service_role — default PUBLIC grants otherwise leak internals.

- Fleet inspections finalise only from a draft with every expected check; the database derives the result so direct writes can't skip checks.
- Inspection reports: staff or booking owner only; public decisions refresh them server-side. Foam photos: service-only, rate-limited postcode check.
- Isle of Man reuses the Northern Ireland ferry flow: orders.is_northern_ireland means 'ferry order' and orders.ferry_region (northern_ireland|isle_of_man) picks partner, surcharge and wording via ferryPartnerFor/ferryRegionOf/localiseFerryText (client utils + _shared/northernIreland.ts) — one flow, no duplicated pipeline.
- Instant-response matching, confidence and auto-send rules live only in supabase/functions/_shared/cannedConfidence.ts (used by the inbox, cs-auto-reply and Vitest); staff outcomes go to cs_canned_usage and database triggers enforce the live-mode threshold and auto-switch-off — so the browser can't send what the server wouldn't, and every path is covered.
- Shipday leg eligibility lives only in _shared/shipdayLegRules.ts (never cancelled; failed only once re-dayed or sent from a route); route "Add all to Shipday" re-reads orders/days at click time (src/lib/shipdayRoutePush.ts) so failed jobs aren't auto-resent and late-added stops aren't skipped.
- New-tab route links: only src/lib/routeTabs.ts (date, start time, auto Get Timeslots; split stops via localStorage); open tabs before any awaited save.
- Sign-up rules: _shared/registrationRules.ts mirrored in src/lib (parity test).
- Generated timeslips take their van from the driver's saved_route_assignments for that date (_shared/timeslipVehicle.ts) before the profile default, and route-link triggers never reuse a route already on another timeslip — a default van must not grab another driver's route and block the slip.
- KB driver scoping: RLS kb_viewer_* helpers, mirrored in src/lib/knowledgeAccess.ts.
- Task scoping: RLS can_see_all_tasks(), mirrored in src/lib/taskAccess.ts.
- Receiver dates wait on paid buyer repairs: _shared/repairPaymentHold.ts.
- Business jobs = the business's stop: src/lib/businessJobs.ts.
- Planner ferry stops: pinFerryStop (niDelivery.ts).
- Fuel: driver shares lib/fuelAnalytics.ts; card weeks _shared/fuelCardWeek.ts; live price fuel_cards.price_per_litre.
- Every in-page camera (label/bay scanners via QrScanView, the multi-shot photo camera) opens through useRearCamera / src/lib/camera.ts, which picks the main rear lens, sets autofocus and remembers a switched lens — phones otherwise default to the ultra-wide, which cannot focus on a label.
