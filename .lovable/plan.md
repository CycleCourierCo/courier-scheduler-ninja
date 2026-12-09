# Fix the GitHub alert on driver photo PIN generation

## What the alert means
The **Generate** button in User Management → Photo PIN makes a random 6-digit PIN. The way it turns a random number into six digits makes some PINs very slightly more likely than others (roughly 0.02% more for the lower PINs). GitHub rates the pattern "High" by rule, but in practice the risk here is tiny: PINs are still unpredictable, each driver has their own, and five wrong tries pauses the page for 15 minutes. It is still worth fixing so the alert closes and every PIN is equally likely.

## What will change
1. Replace the PIN generator with one that throws away the few random values that cause the imbalance and draws again, so all 1,000,000 PINs are equally likely. The PIN stays 6 digits with leading zeros; nothing changes for admins or drivers, and existing PINs keep working.
2. Add a small test confirming generated PINs are always 6 digits and that out-of-range random values are redrawn rather than used.
3. After the change reaches GitHub, the alert (#49) should close by itself on the next scan.

## Checked
- This is the only place in the app (screens and server functions) where a random value is reduced this way; no other code needs the same fix.

## Technical details
- `src/components/users/DriverPhotoPinDialog.tsx` line 15: `getRandomValues(Uint32Array)[0] % 1_000_000` → rejection sampling with `limit = Math.floor(2**32 / 1_000_000) * 1_000_000`, loop while `value >= limit`. Same approach as Copilot Autofix proposes.
- Move the generator to `src/lib/driverPhotos.ts` (or a small `randomPin.ts` beside it) so it can be unit-tested with a stubbed `crypto.getRandomValues`; the dialog imports it.
- Do not accept the Copilot Autofix commit on GitHub as well, to avoid the two changes conflicting.
