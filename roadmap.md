# Roadmap

## Supplementary inspection invoices
- [x] Per-repair invoice history and supplementary invoice buttons for approved extras; original invoices unchanged.
- [x] Billing reservations, original / extra totals and permissions verified in a rollback-only trial; 29 rule tests and desktop / phone screens passed with mocked data, no real invoices raised.
- [ ] A real signed-in admin invoice trial — waits on external Supabase sign-in.
- [ ] Fresh-database migration replay: the generated rollback-only trial migration depends on the current production battery-holder fixture; managed migration history cannot be edited here. Current connected database trial passed.

- [x] Driver app phase 3 (at the stop): paid check, eBay code, collection and delivery capture (six photos, damage marks, e-bike items, signature), wrong-bike scan, part-exchange steps, pay-on-delivery tick on bookings, driver's record on the order page. 96 test files pass; phone-size screen check with sample stops passed. Not yet tried by a signed-in driver.
- [ ] Driver app phase 3 real-driver trial: one switched-on driver finishes one real collection and one real delivery — needs the user (external sign-in).
- [x] Driver app phase 4: tracking page live section (arrival window, stops away, live map, four steps, condition photos, tips, notes for the driver), Driver App Switch-over page, shared-Shipday-number rule, Yaser moved to 354448, Shipday "failed" no longer undoes a stop finished in the app. 687 tests pass; phone-size check passed on a real test booking and with sample data.
- [ ] Driver app switch-over page signed-in check, and one real customer opening their live map — needs the user (external sign-in).

- [x] Today's route: jobs at the same address grouped into one stop; contact name beside a tracking number that opens the booking in a new tab (staff who can open bookings). 12 made-up bookings under the Test account on TEST Midlands / TEST South routes for 14–17 Dec.
- [ ] Delete the TEST routes and the 12 Test-account bookings once testing is done — waits on the user.

- [x] Failed collections: proof-of-attempt photos no longer count as depot possession; date-based Loading lists reject unresolved pickups. 21 tests and simulated Bike Search checks pass; real staff screen check unavailable on the external backend.

- [x] Driver photo page (/driver-photos): own PIN per driver, scan label, collection or delivery photos in four sections; Photo PIN in User Management; Driver photos on the order page.

- [x] Damage check before allocation: loaders photograph scratches/damage or tick No damage before a bike goes into a bay (Loading page, Scan to bay, scan card); Damage photos button on stored bikes and scan card.
- [ ] Damage check signed-in photo upload readback — external unmanaged authentication prevents a staff session.

- [x] Workshop stage times: show completed and pending estimates separately across all bikes currently in each stage; collected inspections remain pending at 15 minutes per bike, and declined work is excluded from both figures.

- [x] Collected bikes: 15 minutes each for inspection; mechanic timeslip and clock work estimates minus 20% from 9 December 2026, keeping earlier work and pay unchanged; 12 tests and preview build pass. Signed-in display remains blocked by external authentication.

- [x] Workshop board: repair times minus 20%, bike totals and stage totals; six calculation tests pass and preview build passes; prices and schedule unchanged.
- [ ] Workshop repair-time signed-in display check — external unmanaged authentication prevents a staff session.

- [x] Rename training marks to Driver Training across timeslips, payroll and new QuickBooks bills; normal driver slips and existing bills unchanged. Payroll deployed; 14 tests and build pass. Signed-in timeslip/payroll display cannot be verified on the external backend.

- [x] Training slips: copy stops, jobs, locations and Google Maps links on creation/refresh; backfill existing slips without changing vehicle, saved route, pay or bill. Database readback verified; signed-in UI check unavailable on the external backend.

- [x] Ferry hand-offs: clear van-loaded state automatically for outbound NI/IoM orders; corrected CCC754270837833RICBT4 and verified database readback, trigger assertions, 10 depot tests and build. Final delivery flag and loading timestamp preserved; signed-in Loading screen check unavailable on external authentication.

- [x] Knowledge Base: driver-only staff see only Published SOPs in the Drivers section, read-only (database + screen); rule test passes.

- [x] Bikes in Storage: sort filter Bay / A-Z / Z-A / Newest / Oldest; 8 sort tests pass and the buttons were checked in the live preview at 360px with no sideways scrolling.

- [x] Timeslips: backfill Tahir's 26–28 Oct drafts; generator uses each driver's assigned van; Generate popup can target one driver

- [x] Lost and Found: order-linked items, private photos, collection/delivery van and depot checks, admin/customer-service access; five tests pass and access rules verified.
- [ ] Lost and Found signed-in creation/photo/check readback — external unmanaged authentication prevents an authenticated browser test.

- [x] Apply the ten Supabase pentest concerns: report/photo authorization, fleet completion integrity, proof storage/retry/account binding, custom repair permission, webhook signatures, explicit staff roles and credential-safe logs; verify without changing production bookings.
- [ ] Retire existing long-lived inspection PDF links from public pages/emails — needs a decision because old links would stop working.
- [ ] Signed-in driver, fleet manager and admin checks — needs isolated test accounts on the external backend.

- [x] Supabase pentest partial review (28 October, post-grant sweep): anonymous probes, hosted catalog/storage checks, independent source reviews and local signature fixture; report delivered without application fixes.
- [ ] Supabase pentest authenticated completion: cross-account and operational/concurrency tests require isolated fixtures and test sessions (external unmanaged Supabase); no production user or booking writes performed.

- [x] Security Audit partial source pass: independent retained-record verification, coverage ledger and reports delivered; no live probes or application changes.
- [ ] Security Audit completion: critic-identified subsystem coverage and one disputed manifest trace remain incomplete; runtime confirmation waits on an approved isolated fixture and owner-observed deployment metadata.

- [x] Label scan role toggle: show each assigned action view for multi-role staff; retain existing permissions and default view.

- [x] Per-mile profitability: recorded driver pay is all-inclusive in route and daily totals; flat/actual regression tests pass (£324, not £518.40). Signed-in UI check unavailable with external unmanaged authentication.

- [x] Add thermal-label section dividers and tracking QR; sample PDF visually checked and QR decoded at 203 dpi (signed-in destinations deferred by request)

- [x] Move the tracking QR to the bottom of the label (bottom-right, "SCAN TO TRACK" beside it); five sample PDFs checked at 203 dpi — QR decodes, no overlap, and every label that fitted before still fits

- [x] Retain company name, service wording, website and phone with the new thermal-label mark; two PDFs visually checked with no overlap or clipping

- [x] Replace label branding and layout with supplied thermal artwork
- [x] Verify sample single, multi-bike, long-address, compact-header and driver-separated PDFs; one-bit 203 dpi confirmed
- [x] Restore inspection, Box My Bike and Northern Ireland indicators on thermal labels
- [ ] Verify physical thermal print quality — requires user to print a sample at 100% on their printer

- [x] Include expired-date jobs in Generate Routes by default (toggle starts on)
- [x] Fix "Include expired jobs (n)" count — now counts only actually-expired jobs
- [x] Expiring Dates page: expired jobs now land in the Expired column
- [x] Expiring Dates page: Northern Ireland jobs excluded (either end in NI)

- [x] Expired-jobs button counts only genuinely expired open legs (21, not 71); optimiser decides expiry from actual dates; stale notes cleared; runs report "X of Y expired jobs planned"
- [x] Planner ticks reflect saved van days off; optimiser uses exactly the ticked vans
- [x] Use route no longer locks; locked-day notice with Unlock; locked vans not reused; weak loss-making vans dropped unless carrying must-go work; Sunday 4 Oct accidental locks released
- [x] Timeslot stop addresses: selectable/copyable + copy icon next to each address
- [x] Route Profitability: bike-type pricing on by default; special flat rates override; Matthew Coulthard £65 flat, £150 for big-bike jobs (use_large_bike_rate)
- [x] Route Profitability costs now use real fuel (net, from fuel invoices) + van maintenance, spread by each van's miles per month; flat 45p rate kept as an "estimate" toggle (off by default)
- [x] Revenue check table relabelled: "Invoiced (jobs on this page)" / "All transport invoiced in QuickBooks" + note explaining the gap
- [x] Analytics: predicted end-of-period dashed lines on Inspections Booked vs Completed, Orders Created, and Orders Completed charts
- [x] Workshop chasing: overdue limits, parts ordered/arrived, overdue filter, chase button, daily digest + mechanic lists (Mon–Fri)
- [x] Dashboard task list: scrolls, sized to four whole tasks (phone and desktop)
- [x] Bay assign/move/clear on Loading page update in place — no full page reload or scroll jump (2026-10-11)
- [x] Mechanic Clock: each day's timeslip lists work done (inspections, repairs, Box/Foam My Bike) with standard minutes per item, totals vs clocked hours, and a required clock-out explanation when the gap exceeds 30 min; admins see the explanation and work summary on the timeslips tab
- [x] Ireland page added to the admin menu (Operations, after Trunk Runs) — it was only reachable by mechanics, loaders and dealers before (2026-10-11)
- [x] Timeslips page: renamed from "Driver Timeslips" to "Timeslips" (menu, route label, page title); mechanic timeslips merged into the Draft/Approved/All lists (open+closed count as draft) with a Mechanic badge, photos, GPS, work summary and approve/reject/edit/delete — the separate Mechanic tab is removed; person filter now lists drivers and mechanics
- [x] Edit bike: allow editing eBay collection code and related eBay fields

## Production readiness (plan 2026-10-23)
- [x] Automated test setup + bike price tests (7 passing)
- [x] Fuel cards / fuel card settings limited to staff
- [ ] Phase 1: review ~135 background actions, signed incoming messages, profiles.role removal, Geoapify proxy + key rotation, upload checks, rescan
- [ ] Phase 2: tests for inspection invoicing, chaser rules, repairs-declined, Clean Air Zone charges
- [ ] Phase 3: real-use checklist (needs staff to try each change signed in)
- [ ] Phase 4: scheduled-job failure alerts, privacy policy fixes; SMS waits on Divergent approval
- [x] TRACKING_SPEC.md for Shopify tracking page + extend public-track

## Retheme (sage/cream)
- [x] Batch 1 core: tokens light+dark, fonts, badges, buttons, amber, logo/icons, map pins, emails, label mark
- [ ] Batch 2 scheduling: RouteBuilder, GuaranteedDatePanel, CSV dialogs, RouteComparison, TrunkRuns
- [ ] Batch 3 customer-facing: TrackingPage, OrderDetail, TrackingTimeline, tokenised pages (+ Shopify CSS version)
- [ ] Batch 4 workshop/warehouse
- [ ] Batch 5 admin/money
- [ ] Batch 6 long tail
- [ ] Held-bike / failed-attempt flag in order list, order detail, Route Builder cards, Loading & Storage
- [ ] Waiting on Abdullah: Shopify theme owner, final sign-off, go-live date

- [x] Availability follow-up emails moved to server (availability-followups)
- [x] Review other browser loops: announcements + Create All Invoices moved to server; WhatsApp sender locked to staff; bulk upload warns before closing; user mgmt, fuel upload, route generation already fine
- [x] Shopify website orders: auto-fulfil with tracking link (client-credentials token)

- [x] Email Centre: page, versions, preview/test send, on/off + copies + wording for order-journey and availability emails, custom emails on status triggers
- [x] Email Centre: workshop, NI/ferry, account, billing, partner and internal emails connected

- [x] Enable Lovable Shopify integration (existing store connected)
- [x] Email Centre: current content + live preview in editor (fills as each email next sends)
- [x] Fleet phase 1: dashboard (/fleet), vehicle profile, new fleet fields, status audit log
- [x] Fleet phase 2: inspections + defect register (awaiting user review of phase 1)
- [x] Fleet phase 3: maintenance planner, tyres, repairs, providers, costs
- [x] Fleet phase 4: route-assignment warnings, compliance page, reminder emails
- [x] Fleet phase 5: end-to-end and access testing
- [x] Fleet Phase 2: inspections (5 checklists, editable), defects (Red/Amber/Green, 8 statuses, evidence to close Red, photos)
- [x] Fleet Phase 3: mileage source/lower-reading reason, tyres, repair jobs (10 steps), garages, costs + CSV, fleet settings
- [x] Fleet Phase 4: van warnings on pickers (red ack recorded), compliance page, fleet alert emails + 7am digest
- [x] Fleet Phase 5: tested warnings (fleet manager), red-defect close rule, access blocks, real daily list sent; route planners removed from fleet warnings
- [x] Old Vehicles page folded into Fleet (Add van, DVLA refresh, edit, insurance tab + chart); dashboard redesigned for phones

## Driver app (plan 2026-10-26)
- [x] Capacitor setup, Today's Route page, proof of delivery with offline queue, shift location sharing + Live Map pins, store checklist (docs/DRIVER_APP.md)
- [ ] Build and run on a real phone — needs the user's Mac/Android Studio and store accounts
- [ ] Add privacy-policy wording for location/photos — needs the user's approval of the text
- [x] Live Map: road-snapped driven line; tracking link button in stop pop-ups

- [x] Label QR: role-aware tracking page (loader bay/van actions, driver route check, mechanic/admin shortcuts), Scan page with camera + van-loading batch, scan history
- [ ] Driver collect/deliver straight from a scan — links to Today's Route proof screen; marking orders collected/delivered from the app still awaits user approval (customer messages)
- [ ] Signed-in check on a real phone as loader/driver — preview sign-in not available

- [x] Tasks on phones: assignee picker works in New/Edit task and the list filter; task list fits the screen and shows who created each task.
- [x] Route planner: ship-as-is bikes count as inspection done; Repairs Declined / Awaiting Buyer Approval badges
- [x] Show Box My Bike buyer contact details on the order page

- [x] Fleet mileage plan (3 Dec): purchase/current/with-us mileage, vehicles filter, miles since service, services on Repairs tab, due-by-miles from day-of-service mileage, fleet-wide Repairs & servicing page, reading drift check, cost per mile, miles per month + forecast, miles per gallon. 261 tests and build pass.
- [ ] Fleet mileage plan signed-in screen check — sign-in for testing is not available on this project.

- [x] Isle of Man Shopify products (iom_ew / iom_ni): categorisation, tags, orders filter, per-leg ferry partners, tracking feed fields; 24 rule tests pass.
- [ ] IoM ↔ NI: second ferry partner is not emailed automatically and the NI-side crossing steps are not tracked — needs a decision on what each partner should receive.

- [x] Customer Profitability page (Insight menu, admin only): profit per account after stop costs, failed visits and settled claims; real average cost per stop, every failed visit costed; 8 rule tests pass.
- [ ] Customer Profitability signed-in screen check — needs an admin login on the external backend.

- [x] Table and loading standards: both guides saved as skills and memory; shared table states built; User Management and Damage Claims rebuilt (merged cells, to-do chips, row menu, phone cards); steady placeholders on 31 table screens and "didn't load — Retry" on 24. Build passes; signed-in screens unchecked.
- [x] Table standards, second pass (7 Dec): merged cells, exception-only flags, row menus and phone cards on Account Approvals, Storage Bays, Fleet Repairs, Warehouse Stock, Equipment, Clean Air Zones, API keys, Webhooks, Notices, Insurance, Labour Times, scheduled emails, Shipday carriers, van service history, Tasks, both invoice panels, unlinked jobs, Customer and Mechanic profitability; placeholders and Retry on Trunk Runs, Fuel, Invoice vs Cost, Integrations, weekly bike exports and 37 other lists. Phone-card layout checked in a browser at 390px and 1280px; 331 tests and build pass.
- [ ] Table standards, left as they are: comparison tables that people read across (Route Profitability, Mechanic Hours, fuel and driver analytics, leaderboards, revenue check) stay as tables that scroll inside their own box; the bulk-upload preview keeps its 14 spreadsheet columns. Signed-in screen check not available on this project — needs the owner to look through the pages.

- [x] Parts stock: Bike Parts Stock and Van Parts Stock pages, stock picker on bike issues (held, then taken off when repaired), parts used on van services/repairs/bulk servicing with cost added, oil barrel gauge, low-stock badge + email + WhatsApp, add stock from a supplier invoice. Rules trialled in the database (rolled back), 8 tests and build pass, invoice reading tried on a sample photo and PDF.
- [ ] Parts stock WhatsApp alerts: needs the `parts_low_stock` template (stock_room, part_name, stock_left) approved in the WhatsApp Centre; until then only people who messaged in the last 24 hours get it.
- [ ] Parts stock signed-in screen check — external unmanaged authentication prevents a staff session.

## Supplier price lists
- [x] Manual CSV/Excel upload, remembered columns, staged summary and atomic replacement, supplier search and halfway trade/retail pricing.
- [x] Order from supplier search on all three bike issue forms; private snapshot of trade price separate from customer-visible issues; no stock movement.
- [x] Every column of the supplier file saved and searchable; pictures on the parts list, supplier search and details pop-up (MDI picture address saved). Chicken, MDI and Zyro files need uploading once more to bring the extra columns in.
- [ ] Automatic SFTP collection — waits on external SFTP space and its connection details; no FTP server, credentials or daily job created yet.
- [x] Local mocked-screen check: real 19,221-row CSV read into the upload summary, halfway price, search and phone layout without sideways scrolling; 18 tests passed and build OK. No real data changed.
- [ ] Real signed-in supplier upload / issue selection — external unmanaged Supabase does not allow a test session; local mocked-screen checks are separate.

## Guaranteed dates by customer service
- [x] Customer service can set, change and remove a guaranteed date on a booking; saved through role-checked database actions and logged. Rollback-only trial passed for CS and refused for a driver; 5 rule tests and build pass.
- [ ] Signed-in screen check and a real sender/receiver invoice raised by a customer service user — no staff session available here.

## Delivery dates wait for repair payment
- [x] Buyer can't choose delivery dates while their repair invoice is unpaid (page message + refused at save; staff exempt); date email for inspected bikes waits for the workshop. Save trial (rolled back), 9 rule tests, page check and build pass. Alun Taylor's existing dates kept at the owner's choice.

## Bicycle Inspections rebuild (plan approved 15 Dec)
- [ ] Stage 1 — signed-in screen check on real bikes (no staff session here; owner to check).
- [x] Stage 1 — new list for staff: needs-attention strip, five stage cards, List/Board/Schedule, quick views, filter chips, search across statuses, tick-box bar (assign, labels, export), phone queue with bottom bar and filter sheet. Sample-data screen check on desktop and phone, 12 rule tests.
- [x] Stage 1 — assign mechanic: saved field, staff-only mechanic list with who is clocked in, customers refused (trial as admin and customer, rolled back).
- [x] Automatic mechanic assignment (15 Dec) — new inspections default to Sami Top Tech unless another mechanic is explicitly chosen; 32 current unfinished unassigned bikes backfilled, completed/settled records untouched. Live insert tests confirmed Sami default and Jabir explicit assignment; test records removed.
- [ ] Stage 1 — "Save view" in the phone filter sheet not built (only the three fixed quick views).
- [x] Stages 2–4 (15 Dec) — bike page (/bicycle-inspections/:id) with stage bar, main button, repairs table, cleaning, notes and activity; phone quick-actions sheet; next-step buttons run directly when there is one clear target; checklist one section at a time with Save & exit; new issue form (also "Add issue" on the bike page); message customer as a conversation with quick replies. Sample-data screen check on desktop and phone, 8 rule tests.
- [ ] Bike page — prices, approvals, parts ticks, photos and invoices still sit in the older layout under "All details and actions"; not yet redrawn into the new repairs table.
- [ ] Message customer — "+ Photo" not built (messages are text only today); "Approval link sent" markers in the conversation not built.
- [ ] Checklist — photos taken on an issue are not kept by Save & exit (they upload only when the inspection is submitted).
- [ ] Stages 2–4 — signed-in screen check on real bikes (no staff session here; owner to check).
- [x] Billing and customer view (15 Dec) — Ready to invoice status in the Billing stage; invoice list (/bicycle-inspections/invoices) with totals and an Invoiced tab; one invoice page per bike (lines without/with VAT, receiver-billed work, create / no invoice needed, payment status); customers' view rebuilt (needs-your-answer banner, step filters, bike page with Approve / Decline). Sample-data screen check on desktop and phone, 9 new rule tests.
- [ ] Billing and customer view — signed-in check on real bikes and a real invoice (no staff or customer session here; owner to check).

## In-house driver app (plan approved 15 Dec; replaces the Shipday driver app in four phases)
- [x] Phase 1, in the yard — per-driver switch (admin only, on the user's Edit popup), start shift only inside the Birmingham Depot yard, loading list with label scan / tick by hand, e-bike items, rack spaces A–C × 4 (suggested, movable), damage on receipt with outline marks and photos, loader's Van Check page with van plan and sign-off, route start locked until sign-off. Database trial (rolled back) passed for driver, loader and a refused customer; 24 rule tests.
- [ ] Phase 1 — signed-in check by one real driver and one real loader (no staff session here; owner to check). Nobody is switched to the new app yet.
- [ ] Phase 1 — not built: marking loading attendance from Start shift (the on-time mark decides Loading pay, so it stays the loader's own action); bikes collected the same day are left off the yard list; no untick once a bike is ticked.
- [x] Phase 2, on the road (15 Dec) — stop list in route order (tags, 3-hour slot, planned arrival, rack space, call; finished stops collapse), route map (numbered pins, own position, next-stop card), job page (seller and buyer with Call and WhatsApp, separate note blocks, payment banner), Van load and Office tabs; Navigate marks the stop on the way and sends the customer a text and email with the live link, once per stop. On-the-way rule shared with the Shipday update code. Database trials (rolled back), 21 rule tests, phone-size screen check with sample stops.
- [ ] Phase 2 — signed-in check by one real driver, and one real on-the-way message to a real customer (no driver session here; test accounts are never messaged). Texts depend on the Divergent account being live.
- [ ] Phase 2 — not built: live ETA and "On time" badge on the driver's own screens (planned arrival times are shown instead); miles and back-at-yard time; the eBay code itself (phase 3). Stops are still finished in Shipday until phase 3, so a driver who also taps Start in Shipday can cause Shipday's own text as well. Only the on-the-way rule was moved into the shared code; collected/delivered/failed move in phase 3 with the screens that use them.
- [x] Phase 3, at the stop (15 Dec) — driver-marked paid check, eBay code, collection and delivery capture, wrong-bike guard, part-exchange stop, pay-on-delivery tick and phone on the booking form. Phone-size screen check with sample stops; rule tests.
- [x] Phase 4 (15 Dec) — customer tracking page (arrival window, stops away, live map and photos behind the postcode check, notes for the driver) and the admin Driver App Switch-over page; Yaser 354448, Sulayman 404754.
- [ ] Phases 3 and 4 — signed-in check by one real driver finishing a real stop, and an admin opening the Switch-over page (no staff session here; owner to check).
- [x] Failed visits (15 Dec) — "Can't collect / Can't deliver? Report a problem" on the job page and "Not paid" on the payment check open three screens: reason (with a neighbour or safe-place note offered first), evidence (stamped camera photo, position and distance, calls logged from the app, wait timer, card left, note) and confirm. Works with no signal. The booking is put back by one database function shared with the failed Shipday update; customer told by text and email with a link to pick new dates; office emailed; evidence on the booking page; missed-visit card and door photo (behind the postcode check) on the tracking page; office "change to failed" picks from the same reasons. Database trial (rolled back), 21 rule tests, phone-size screen check with sample stops.
- [ ] Failed visits — signed-in check by one real driver failing a real stop, with a real photo upload and a real customer message (no driver session here; test accounts are never messaged).
- [ ] Failed visits — not built: WhatsApp message (needs a "sorry we missed you" template approved in SendZen); a Live ops screen (there isn't one: the office gets an email and the booking page instead); a settings screen to change the evidence each reason needs (the list is saved and changeable, but only by me for now); the small map on the evidence screen; the Shipday catch-up job still resets a failed job with its own copy of the rule.
- [ ] Failed visits — waiting on the owner: is there a failed-visit fee; is 10 minutes right for business addresses; who may approve "running out of time"; does "refused the bike" start a return to the seller straight away.
- [x] Driver app blockers (15 Dec, plan approved) — today's route kept on the phone and shown with "No signal · showing your route as of HH:MM" (per driver and date, wiped on sign-out); driver pages reopen with no signal on the live site; "No route for you today" screen for a switched-on driver with no van, re-checking every 30 s; screen kept awake on shift, sharing restarts on return to the app, "Location paused" notice, End shift asks while stops remain; phone app setting points at the booking site. Paid check left as it is (owner's decision). Checked at phone size on a production build with a stand-in server: no-route screen, reload with no signal, End shift question. 11 new rule tests.
- [ ] Driver app blockers — waiting on the owner: one real run-through with a driver, a loader and TEST bookings (checklist in Files). Not checked here: a real phone's screen-awake and lock/unlock behaviour, and signing back in after more than an hour without signal.
- [ ] Driver app — installed Android/iPhone app: owner will set up later (browser for now).

- [x] Driver app "next six" + three bugs (15 Dec, checked at phone size with sample stops; not yet by a real driver): Can't find it, out-of-order question, wrong-van scans logged, every call/WhatsApp logged, arrival time for every stop, yard damage marks and e-bike ticks kept through a reload; paid tag on deliveries, scan-then-damage tick, automatic lines out of office notes.
- [ ] Driver app live run on a TEST route — waits on the user's test driver and test loader sign-in details, then publish (user said yes, 15 Dec).
- [x] Driver app design items (15 Dec, all except the office Live ops screen): compare with collection photos (yard damage report and delivery), part-exchange stop as two steps with the main button pointing at the next half, on time / late tag, miles left and time back at the yard, drive to the next stop, time on site, van plan with side door and floor spots F1/F2, loader banner, what's-with-the-bike ticks at collection and handed-over ticks at delivery, optional Manual / paperwork tick. Phone-size check with sample stops (12 checks), 10 new rule tests.
- [ ] Driver app design items — not checked by a real driver; timings are estimates (straight line × 1.3 at 28 mph), not road times; collection photos need signal.
- [ ] Office Live ops screen — left out at the owner's request.

