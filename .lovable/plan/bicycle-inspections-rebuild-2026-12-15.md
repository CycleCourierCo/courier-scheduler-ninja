# Bicycle Inspections rebuild

Based on your brief, the 10 wireframes and a read of the current page.

## What the page is today

- One very long screen with 12 equal tabs (Overdue, Awaiting, Collected, Pricing, Issues, Repairs declined, Pending receiver, Awaiting parts, Awaiting repair, Inspected & serviced, Invoiced, Schedule).
- Every bike is a tall card holding everything: issues, prices, parts, approvals, cleaning, notes, invoices. There is no separate page for one bike.
- The inspection checklist and "add issue" are popups; progress is lost if the popup is closed.
- Customers (trade accounts) also use this page to see their own bikes. That view stays as it is, restyled only.

## What changes, in four stages

Each stage ships on its own and is checked before the next starts. Nothing is removed; some things move.

### Stage 1 — The list (desktop and phone)

- Header: title, today's date, bikes in the workshop, mechanics clocked in, wide search (press `/` to jump to it), **New inspection**.
- **Needs attention** strip: overdue, issues reported, waiting on parts. Tap one to filter. Hidden when all are zero.
- Five stage cards replace the 12 tabs: **Intake → Quote → Workshop → Done → Billing**, each listing its statuses with a count. Invoiced becomes a quiet archive link.
- **List / Board / Schedule** switch. Schedule is today's schedule view, unchanged.
- Quick views: **My bench**, **Collected today**, **Older than 3 days**. Current filters stay, shown as removable chips with **+ Filter**.
- List columns: Bike (category, bay, tracking number underneath), Customer / order, Collected (amber from 2 days, red from 4), Estimated time, Mechanic, Next step. A row opens the bike.
- Tick boxes with a bottom bar: Assign mechanic, Print labels, Export.
- Board: one column per status, top 3 cards each with "+ N more".
- Phone: scrolling status chips, one-line attention banner, bike cards, filter sheet with a live "Show N bikes" button, and a bottom bar (Queue, Stages, Schedule, My bench) with a floating **+**.

### Stage 2 — One page per bike

- New page reached from the list, with a link back.
- Header: bike, service type, tracking number, sender → receiver, account, order link; Message customer, View order, Download report, Send to InspectaBike.
- Five-step stage bar, an overdue box when late, and **one main button** that is always the right next step for that bike. Manual status change moves into a **More** menu.
- One info row: Bay, Category, Frame size ("Not checked" in amber), Mechanic, Booked time, Collected.
- **Repairs & quote** as a compact table (repair, status, parts, labour, time, action) with totals; finished repairs fold away after three.
- Approval panel (who to ask, send, copy link, last sent) shown only when a quote is waiting.
- Cleaning as two tick buttons. Notes and a newest-first activity timeline at the side.
- Phone: tapping a card opens a quick sheet with the main button plus Assign mechanic, Report issue, Contact customer, Order parts, and "Open full record".

### Stage 3 — Message customer

- One switch for Receiver / Sender / Booking account (walk-in customer where there is one) that picks both who you write to and which conversation shows. "All messages" moves into a small menu.
- Chat-style thread with delivery status, quick-reply chips (Send approval link, Bike ready, Confirm frame size, Parts delayed), photo button, WhatsApp / Email choice, 900-character counter.
- Sending rules are untouched: WhatsApp first, email fallback, test accounts get nothing, and every message names the Cycle Courier Co. workshop.

### Stage 4 — Inspection checklist and add issue

- Full-screen on phone, centred narrow column on desktop. One section at a time with progress bar and section chips.
- Step 1 is Identity: frame size match and a **required** bike category, so the repair list is always filtered.
- Each item gets three large buttons: Pass, Advisory, Fail. Advisory or Fail opens the issue form for that item. **Pass the rest** fills only unrated items.
- Issue form: repair search first (this bike's category, link to search all), what you found + photo, Parts (None / In stock / Order), then Parts £, Labour £, Customer pays £. **Save + another** and **Save issue**.
- **Save & exit** keeps progress so the inspection can be finished later, on any device.
- Finish shows a summary and leads to the next step.

## Where I'd differ from the brief

1. **Assign mechanic needs a new saved field.** Today the app only records who *did* the inspection or repair, not who it's *given to*. "Assign", "My bench" and the mechanic column need one new field on each inspection. Your brief asks to be told before any database change — this is that notice.
2. **Save & exit needs a second new field** to hold half-finished checklist answers. Without it, resuming only works on the same phone.
3. **Board drag-and-drop is limited to real steps.** Statuses move by rules (customer approves → awaiting parts → awaiting repair). Free dragging would let a bike skip approval or payment. Dragging will run the proper action for that move (e.g. "mark parts arrived") and refuse moves that have no action, with a reason. Same for bulk "Move status", so I've left it out of the bulk bar in favour of Assign, Print labels, Export.
4. **Estimated times stay hidden from plain mechanics**, as you ruled on 9 December. Admin, customer service and project managers see them.
5. **Colours come from the app's existing sage/cream palette**, not the hex values in the brief, so print, dark mode and email stay in step. Missing tints (danger, warning, info) are added as named colours once.
6. **"Ready to invoice"** isn't a status today; it will be worked out as "finished, has approved work, not yet invoiced or skipped" — the same rule the Invoice button already uses.
7. **Workload capacity** uses mechanics currently clocked in × a fixed 8 hours until you want it adjustable.
8. **Overdue** keeps your existing working-day limits from workshop settings (the 2/4-day colouring on Collected is visual only).

## Technical details

- Split the 4,657-line `src/pages/BicycleInspections.tsx`: data loading and mutations move into `src/hooks/useInspections*.ts`; the page becomes a shell. Existing service functions in `inspectionService.ts` are reused, not rewritten.
- New `src/lib/inspectionStages.ts`: status → stage map (`pending` uncollected/collected → Intake; `awaiting_pricing`, `issues_found`, `pending_receiver_approval` → Quote; `awaiting_parts`, `awaiting_repair`/`in_repair`/`cleaning` → Workshop; `inspected`/`repaired`/`ship_as_is`, `repairs_declined` → Done; settled → Billing) and `getNextAction(inspection)` returning label, handler key and disabled reason. Vitest: one test per status and per next action; a parity test that the new buckets equal the current tab counts.
- New components under `src/components/inspections/`: `StageCards`, `AttentionStrip`, `InspectionTable`, `InspectionBoard`, `MobileQueue`, `FilterSheet`, `BulkBar`, `BikeHeader`, `RepairsTable`, `ActivityTimeline`, `QuickActionsSheet`, `ChecklistFlow`, `IssueSheet`. `MessageCustomerDialog` is restructured in place.
- Routes: `/bicycle-inspections` (list; view, status and filters in the URL so `?q=` links from orders and scans keep working) and `/bicycle-inspections/:id` (detail), same access rule; added to `FLOOR_SCREEN_PATHS` handling as today.
- Migration (stage 1): `bicycle_inspections.assigned_mechanic_id uuid` + `assigned_mechanic_name`, set through a role-checked function (admin, mechanic, project manager); EXECUTE revoked from PUBLIC/anon.
- Migration (stage 4): `bicycle_inspections.checklist_draft jsonb`, written only by staff who can run inspections.
- Saved views are stored in the browser for now; no table.
- Board drag uses `@dnd-kit/core` (new dependency) with a keyboard-accessible "Move to…" menu on each card.
- Table and loading standards apply: steady page frame, row skeletons, in-place Retry, quiet refresh, phone cards below 768px, 44px targets.
- Checks per stage: Vitest for the rules above; Playwright at 390, 768 and 1440 px; counts compared with the old tabs on live data.

## Order and size

1. Stage 1 — list, board, phone queue (largest; includes the page split and the assign field)
2. Stage 2 — bike page and quick sheet
3. Stage 3 — message dialog
4. Stage 4 — checklist and issue form

The old inline cards stay available behind each bike until Stage 2 lands, so nothing is unreachable in between.
