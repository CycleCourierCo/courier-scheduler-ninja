# Weekly fuel card prices with reminders

## What you get

Your three cards (Esso WEX, Radius, Fuel Store) stay where they are on Fuel Finder. Each card gains a pricing week and a price per week, and the app chases you until the new week's price is in.

### 1. Pricing week per card
- Each card gets a "needs weekly price" switch, a week start day and a week end day (for example Saturday to Friday, or Monday to Friday).
- Cards can still be added, edited, switched off and removed at any time, exactly as now. A card switched off or removed stops being chased.
- Existing cards start as Monday to Sunday with weekly pricing on; you set the real days for each.

### 2. Entering the weekly price
- Each card shows "This week" and "Next week" with their dates worked out from the card's own start and end days, and a box to enter the price in pence per litre.
- A price can be entered ahead of time (Friday, for a week starting Saturday or Monday) and it takes over automatically on the first day of that week.
- On days outside a card's week (for example the weekend on a Monday to Friday card) the most recent price carries on.
- A history list per card shows every week's price, who entered it and when.

### 3. Which card to use
- A "Use this week" summary at the top of the Fuel Cards section ranks the active cards by this week's price, shows the cheapest and the pence-per-litre gap to the others.
- A card with no price for the current week is shown as "No price yet" and left out of the ranking, so an old price is never recommended by mistake.
- Drivers keep seeing the current prices on Fuel Finder, and the existing "Use [card]" hints on stations follow the current week's price.

### 4. Reminders
- Banner: admins see a banner on every page naming the cards still missing a price for the coming week, with a link straight to the entry box. It appears on the reminder day and stays until every card is done. It cannot be dismissed.
- Email: on the reminder day, an email lists the cards missing next week's price and the dates of the week each one covers.
- WhatsApp: the same reminder goes to the phone numbers you choose.
- If a card's new week starts and its price is still missing, a second email and WhatsApp go out that morning.
- A small settings panel (admin only) holds: reminder day (Friday to start), who gets the email (all admins to start, plus any extra addresses), and the WhatsApp numbers.
- The reminder email appears in the Email Centre so its wording can be adjusted there.

## What I need from you after approval
- The WhatsApp numbers to remind (entered in the settings panel).
- WhatsApp needs a new approved message template; I will submit it, and WhatsApp reminders start once Meta approves it. Banner and email work straight away.

## Technical details

Database (one migration, with grants, RLS and anon/PUBLIC execute revoked on new functions):
- `fuel_cards`: add `needs_weekly_price boolean default true`, `week_start_dow smallint default 1`, `week_end_dow smallint default 0` (0 = Sunday, validated 0 to 6 by trigger).
- New `fuel_card_weekly_prices` (`card_id` FK cascade, `week_start date`, `week_end date`, `price_per_litre`, `entered_by`, timestamps), unique on (`card_id`, `week_start`). Staff read, admin write, matching the existing `fuel_cards` policies.
- New single-row `fuel_price_reminder_settings` (`reminder_dow`, `extra_emails text[]`, `whatsapp_numbers text[]`), admin-only.
- New `fuel_price_reminder_log` (card, week_start, kind) with a unique key so each reminder is sent once; service-role only.
- `fuel_cards.price_per_litre` stays as the live price: a trigger on weekly-price insert/update copies the price when its week covers today, and the daily job rolls it forward on the week's first day. Existing Fuel Finder comparisons keep reading the same column.

Shared rule:
- Week maths in `supabase/functions/_shared/fuelCardWeek.ts` (no imports), mirrored for the browser in `src/lib/fuelCardWeek.ts`: given a date and a card's start/end days, return current and next week ranges in Europe/London, as `YYYY-MM-DD` strings. Vitest covers Saturday to Friday, Monday to Friday, weekend gap days and the BST change.

Server:
- New Edge Function `fuel-price-reminder`, callable only with `X-Cron-Secret` (via `identifyCaller`). It rolls live prices forward, finds active weekly cards missing the upcoming week's price, sends the email through Resend with template key `internal.fuel_price_reminder`, sends WhatsApp through the existing SendZen helper with a new `fuel_price_reminder` utility template (named parameters, seeded through `whatsapp-templates`), and writes the log.
- One scheduled run a day at 09:00 UK time (two cron entries at 08:00 and 09:00 UTC with a London-hour check, as the fleet digest does). It only sends on the reminder day and on a week's first day when the price is still missing.

App:
- `FuelFinderPage.tsx`: card form gains the weekly switch and day pickers; new weekly price entry, history and "Use this week" summary, split into `src/components/fuel/` components.
- New `FuelPriceReminderBanner` in `Layout.tsx` for admins, computed from the cards and weekly prices at view time (no stored state), using semantic colour tokens.
- `AGENTS.md`: one line recording the shared week rule and the single live-price column.

## Optional ideas
- Show the saving in pounds per week from using the cheapest card, based on last week's litres.
- Let fleet managers enter prices as well as admins.
