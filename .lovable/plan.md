# Guided three-part photos for each side of the bike

## What the driver will see

On /driver-photos, **Drive side** and **Non-drive side** each become three labelled photo slots, matching the six example photos you sent:

```text
Drive side                     Non-drive side
[ Rear ] [ Middle ] [ Front ]  [ Front ] [ Middle ] [ Rear ]
 Needed    Needed     Needed    Needed    Needed     Needed
```

- **Rear** = back wheel, gears and rack. **Middle** = frame, saddle, pedals and chain. **Front** = front wheel, fork and handlebars.
- Each slot shows its label, a small outline of that part of the bike, and "Needed" until it has a photo. Once filled it shows the photo with the label on it.
- Tapping **Take photos** on a side opens the camera and walks through the three parts in order. The camera shows a see-through outline of the part to fit in the frame, with the label at the top ("Drive side · Rear, 1 of 3"), plus a small whole-bike diagram with the current third highlighted. After each shot it moves to the next part by itself; the driver can tap a part to retake it.
- The outline is flipped for the non-drive side so it matches what the driver is looking at.
- **From library** still works: the driver picks a photo for a specific slot, so every photo is labelled.
- **Save photos** stays greyed out until all six are there (three per side). The message names exactly what is missing, e.g. "Still needed: Drive side – Front, Non-drive side – Rear".
- Accessories and Damage sections stay as they are (optional, up to 6 each).
- Each part can hold up to 2 photos (so 6 per side, the same limit as now) in case one shot doesn't cover it.

## What staff will see

In **Driver photos** on the booking, each side's photos are grouped and labelled Rear / Middle / Front, and the full-size view shows the label in its title. Photos taken before this change have no part and show under the side as they do now.

## Rules

- All six part photos are needed before a save is accepted, checked on the server as well as on the phone, so it can't be skipped.
- A bike that already has older, unlabelled side photos still needs the six labelled ones the next time a driver adds photos to that stage; nothing already saved is removed.
- Removing a photo (driver's own, while the stage is open) works as now; if that leaves a part empty, the next save needs it again.

## Technical details

- `supabase/functions/_shared/driverPhotos.ts`: add `SIDE_PARTS = ["rear","middle","front"]`, `PART_LABELS`, `MAX_PHOTOS_PER_PART = 2`; `driverPhotoPath`/`parseDriverPhotoPath` take an optional part folder for the two side sections (`<order>/<stage>/<section>/<part>/<id>.jpg`; old paths still parse with part null); `photoSaveError` takes counts per section and part and returns the "Still needed" list. Tests updated and added in `src/lib/driverPhotos.test.ts`.
- Migration: nullable `part text` on `driver_bike_photos` with a check (`rear|middle|front`, only on the two side sections); the per-section cap trigger stays.
- `driver-photos` function: `reserve` accepts `part`; `save` reads the part from the reserved path (never from the request), stores it, and enforces the six-part rule; `lookup` returns `part` with each saved photo. Redeploy.
- `src/pages/DriverPhotos.tsx`: side sections render three slots; `LiveCamera` gains a guided mode with an SVG outline overlay per part (mirrored for non-drive side) and auto-advance; native-camera fallback opens per slot with the label shown.
- `DriverPhotosSection.tsx` + `driverPhotoService.ts`: carry and show `part`.
- Memory note and `supabase/functions/AGENTS.md` line updated; data map unchanged apart from the new label column.
- Check: Playwright at 390×844 with a fake camera — save blocked with five of six, allowed with six; curl the function to confirm the server refuses an incomplete save.
