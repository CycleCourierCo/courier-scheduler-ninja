# Scan barcodes into parts stock

## What you'll be able to do

On either stock room (Bike parts or Van parts) a new **Scan stock** button opens the camera.

1. Scan the barcode on the packet.
2. The matching product appears: picture, name, part code, supplier, and how many are in stock now.
3. Pick **Receive stock** (adds to what's there) or **Stock count** (replaces it with what you counted).
4. Enter the number and confirm. The screen shows "12 in stock → 17" before you save.
5. The scanner reopens straight away for the next packet, with a running list of what you've done this session.

## How matching works

```text
scan barcode
   |
   +-- already in this stock room      -> that stock part
   +-- one supplier product            -> that product (added to stock on first receive)
   +-- several supplier products       -> you pick the right one
   +-- nothing found                   -> search by name/code, or add as a new part;
                                          the barcode is remembered for next time
```

- The app remembers each stock part's barcode, so the second scan of the same packet goes straight to it.
- A product added from a supplier list brings its name, part code, brand, category, supplier, trade cost and the usual customer price (halfway between trade and retail, rounded to 99p). You can change them later as now.
- Barcodes printed with or without leading zeros match the same product.

## Other details

- **No camera or poor light:** type the number, or use a plug-in handheld scanner; both go in the same box.
- **Stock count** is saved as a correction with the note "Stock count by scan", so it shows in the part's history like any other correction. It never goes below what is held for bikes awaiting repair; the app says so instead.
- **Barrels and litres** are left to the existing Receive screen, since a barrel needs its size.
- **Who can use it:** the same people who can add stock today (bike parts: admin and mechanic; van parts: admin and fleet manager). Nothing else about access changes.
- Works at phone size with large buttons, since it will mostly be used standing at the shelves.

## What I found

- The supplier lists hold 35,068 products; 23,702 have a barcode, so about a third will need the name search the first time.
- 547 barcodes appear on more than one product (same item from two suppliers, or colour variants), which is why the app asks you to pick rather than guess.
- Stock parts have nowhere to keep a barcode today, and the current camera scanner reads only the square codes on bike labels, not packet barcodes.
- Both stock rooms are empty at the moment, so this can be the way stock is first loaded.

## Not changing

Invoice upload, holding parts for bike issues, van service usage, low-stock alerts, supplier price rules, parts analytics.

## Technical details

- Migration: `parts_inventory_items.barcode text` plus a generated `barcode_key` (digits only, leading zeros trimmed) with an index, unique per kind among non-archived rows; the same `barcode_key` on `parts_supplier_prices` with a btree index.
- `parts_barcode_lookup(p_kind, p_code)` SECURITY DEFINER, one `parts_can_view` check, returns stock matches then supplier matches (capped at 20); `REVOKE EXECUTE FROM PUBLIC, anon`.
- `parts_stock_receive` lines accept `barcode` and `supplier_price_id`; a line with a supplier id creates the stock item from that row server-side (price worked out by the existing supplier price rule) or tops up the existing item with the same barcode. Counts go through the existing `parts_stock_adjust` with a fixed reason.
- Scanner: new `BarcodeScanView` beside `QrScanView`, using `BarcodeDetector` (EAN-13/8, UPC-A/E, Code 128, Code 39) with a ZXing fallback for iPhone Safari, loaded only when the sheet opens; same camera controls as the label scanner.
- `ScanStockSheet` in `src/components/parts`, wired into `PartsInventoryPage`; pure helpers (`barcodeKey`, receive-vs-count result, floor at reserved) in `src/lib/partsInventory.ts` with Vitest tests; a SQL test for the lookup and duplicate handling.
- Checks: tests, build log, and a phone-size browser run using typed barcodes (a headless browser has no camera, so the camera read itself needs a try on a real phone).
