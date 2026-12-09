# Driver photo upload page

## What drivers get

A page at `/driver-photos` with no header, footer or menu, usable without signing in.

1. **PIN** – the first time, the driver types their own PIN. The phone remembers it; a "Not you?" link clears it. The page shows the driver's name so they know the right PIN is in use.
2. **Scan** – the camera opens and the driver scans the label on the bike (typing the tracking number also works).
3. **Photos** – the page shows the bike name and tracking number, and a clear heading:
   - **Collection photos** when the bike has not been collected yet
   - **Delivery photos** when it has been collected but not delivered
   - A "This bike has already been delivered" message when both are done
4. Four sections, each with its own **Take photo** button and thumbnails:
   - Drive side
   - Non-drive side
   - Accessories, chargers, keys etc.
   - Damage / scratches on bike
5. **Save photos**, then **Scan next bike**.

Details:
- Up to 6 photos per section. A photo can be removed before saving, not afterwards.
- Drive side and non-drive side need at least one photo each; the other two sections are optional.
- If a driver scans the same bike again at the same stage, the photos already saved are shown and more can be added.
- Because a driver may mark the job done in Shipday just before taking photos, the heading has a small "Wrong stage? Switch" link for jobs collected or delivered that same day.
- Photos are shrunk on the phone before sending so they upload on poor signal; a failed upload shows Retry in place and keeps the photos already taken.
- The page shows only the bike name and tracking number. No customer names, addresses or phone numbers.

## What the office gets

- **User Management**: on each driver, a **Photo PIN** action for admins – set, change or remove a 6-digit PIN. Every PIN is unique to one driver. The PIN is shown once when set and cannot be read back later.
- **Order page**: a **Driver photos** section showing collection and delivery photos grouped into the four sections, with the driver's name and the date and time. Visible to admin, customer service, route planners, loaders and mechanics. Customers do not see them.
- A deactivated driver's PIN stops working automatically.

## Safeguards

- Without a valid PIN nothing can be looked up or uploaded, so a customer with a tracking link cannot add photos.
- After 5 wrong PINs from the same connection in 15 minutes, further tries are blocked for a while.
- Photos are stored privately and can only be viewed by signed-in staff.
- Saved photos cannot be edited or replaced; only an admin can delete them.

## Technical details

Database (one migration):
- `driver_photo_pins` – `driver_id` (unique, references profiles), `pin_hash` (unique, HMAC of the PIN with a server secret), `set_by`, timestamps. Service-role only, no browser access.
- `driver_photo_pin_attempts` – `ip`, `attempted_at`; service-role only; used for the lockout.
- `driver_bike_photos` – `order_id`, `stage` (`collection` | `delivery`), `section` (`drive_side` | `non_drive_side` | `accessories` | `damage`), `path` (unique), `driver_id`, `driver_name`, `created_at`. Staff-only SELECT via RLS, admin-only DELETE, no INSERT/UPDATE from the browser. Trigger caps 6 photos per order + stage + section.
- Explicit GRANTs, and `REVOKE EXECUTE ... FROM PUBLIC, anon` on any new function.
- Private storage bucket `driver-bike-photos` (5 MB, image/jpeg); staff-only read policy; no public write policy.
- New secret `DRIVER_PHOTO_PIN_SECRET` (generated) for hashing PINs.

Edge functions:
- `driver-photos` (public, `verify_jwt = false`, zod-validated, CORS). Actions:
  - `check` – PIN → driver first name.
  - `lookup` – PIN + scanned reference → bike name, tracking number, stage, existing photo counts.
  - `reserve` – PIN + order + stage + section + count → signed upload URLs for exact paths (`<order_id>/<stage>/<section>/<uuid>.jpg`).
  - `save` – PIN + reserved paths → verifies files exist under the order, inserts rows.
  Every action re-checks the PIN, the driver is active, and the lockout.
- `driver-photo-pin` (admin only via `_shared/staffAuth.ts`) – set / clear a driver's PIN, rejecting a PIN already in use.

Shared rules:
- `supabase/functions/_shared/driverPhotos.ts` (no imports) – `photoStage(order)`, section list, limits, required sections, PIN format; mirrored for the browser in `src/lib/driverPhotos.ts` with a parity Vitest test, one test per rule.

Front end:
- `src/pages/DriverPhotos.tsx` routed outside `Layout`, reusing `useQrScanner`, `parseScannedRef` and the existing `toJpeg` resizer; 48px controls, semantic colour tokens only.
- `src/components/orders/DriverPhotosSection.tsx` on the order detail page with signed URLs, skeleton and in-place Retry.
- Photo PIN dialog in User Management.

Housekeeping:
- Add the new tables and bucket to `personal-data-registry.ts` and `docs/privacy/data-map.md`.
- Add an `AGENTS.md` rule and a project memory for the PIN-per-driver rule.

## Needs your decision later

- How long to keep these photos (suggest the same period as damage claims).
