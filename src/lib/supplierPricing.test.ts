import { describe, expect, it } from "vitest";
import { catalogueFirst, columnMapFits, customerPrice, guessColumns, isPriceOnlyFile, joinPriceFiles, priceListFields, priceOnlyMap, looksTruncated, nearest99p, parseCsv, priceProblem, readPriceList, supplierPricePatch, highlightParts, stockedFirst, detailEntries, detailPictures, pictureUrl, plainText, stockLabel, withShownExtras } from "./supplierPricing";

const VAT = { trade_includes_vat: false, srp_includes_vat: true };
const HEADERS = ["ProductCode", "Name", "CurrencyCode", "BarCode", "SRP", "BoxQuantity", "VATNotes", "QuantityBreak1", "Price1", "QuantityBreak2", "Price2", "QuantityBreak3", "Price3", "QuantityBreak4", "Price4"];

describe("nearest price ending in 99p", () => {
  it.each([[12.30, 11.99], [12.60, 12.99], [12.99, 12.99], [12.49, 12.99], [0.20, 0.99]])("rounds £%s to £%s", (amount, expected) => {
    expect(nearest99p(amount)).toBe(expected);
  });
});

describe("customer price for a supplier part", () => {
  it("is halfway between trade (with VAT added) and retail", () => {
    // Zipp front hub from the BR89 list: trade £76.53 (£91.84 with VAT), retail £142.00
    expect(customerPrice({ trade_price: 76.53, srp: 142, vat_exempt: false }, VAT)).toBe(116.99);
  });
  it("adds no VAT to a part marked No Vat", () => {
    expect(customerPrice({ trade_price: 10, srp: 20, vat_exempt: true }, VAT)).toBe(14.99);
  });
  it("multiplies by the quantity", () => {
    expect(customerPrice({ trade_price: 10, srp: 20, vat_exempt: true }, VAT, 3)).toBe(44.97);
  });
  it("leaves the price to the mechanic when there is no retail price", () => {
    expect(customerPrice({ trade_price: 10, srp: null, vat_exempt: false }, VAT)).toBeNull();
    expect(priceProblem({ trade_price: 10, srp: 0, vat_exempt: false }, VAT)).toBe("no_retail");
  });
  it("leaves the price to the mechanic when retail is below trade", () => {
    expect(customerPrice({ trade_price: 10, srp: 11, vat_exempt: false }, VAT)).toBeNull();
    expect(priceProblem({ trade_price: 10, srp: 11, vat_exempt: false }, VAT)).toBe("retail_below_trade");
  });
  it("does not add VAT twice when the supplier's trade prices already include it", () => {
    expect(customerPrice({ trade_price: 12, srp: 20, vat_exempt: false }, { trade_includes_vat: true, srp_includes_vat: true })).toBe(15.99);
  });
});

describe("the price field on a bike issue", () => {
  it("clears the previous part's price when a new supplier part needs a hand-entered price", () => {
    expect(supplierPricePatch({ unitPrice: null, qty: 1, manualPriceRequired: true })).toEqual({ partsCost: "" });
  });
  it("keeps a saved hand-entered price when only its saved supplier link is loaded", () => {
    expect(supplierPricePatch({ unitPrice: null, qty: 1 })).toEqual({});
  });
});

describe("reading a supplier price list", () => {
  const csv = "\uFEFF" + [
    HEADERS.map((h) => `"${h}"`).join(","),
    '"00.2018.022.002","Zipp Road Hub ZR1 Front, 20 Holes A1:  ","GBP","","142.00","","","1","76.53","","","","","",""',
    '"5095","Clarks ""Universal"" Brake Cable:  ","GBP","5021646001003","3.99","","","1","1.00","30","0.92","","","",""',
    '"BK1","Book","GBP","","10.00","","No Vat","1","6.00","","","","","",""',
    '"NOPRICE","Thing","GBP","","10.00","","","1","","","","","","",""',
    '"","Nameless code","GBP","","10.00","","","1","5.00","","","","","",""',
  ].join("\r\n");
  const table = parseCsv(csv);
  const map = guessColumns(table[0]);

  it("recognises the BR89 file's columns", () => {
    expect(map).toEqual({ product_code: "ProductCode", name: "Name", barcode: "BarCode", srp: "SRP", trade_price: "Price1", vat_notes: "VATNotes" });
    expect(columnMapFits(map, table[0])).toBe(true);
    expect(columnMapFits(map, ["Code", "Description"])).toBe(false);
  });
  it("keeps codes exactly, reads commas and quotes inside names, and bulk-buy prices", () => {
    const { rows } = readPriceList(table, map);
    expect(rows.map((r) => r.product_code)).toEqual(["00.2018.022.002", "5095", "BK1"]);
    expect(rows[0]).toMatchObject({ name: "Zipp Road Hub ZR1 Front, 20 Holes A1:", srp: 142, trade_price: 76.53, barcode: null, vat_exempt: false });
    expect(rows[1]).toMatchObject({ name: 'Clarks "Universal" Brake Cable:', barcode: "5021646001003", price_breaks: [{ qty: 30, price: 0.92 }] });
    expect(rows[2].vat_exempt).toBe(true);
  });
  it("lists rows it cannot read instead of guessing", () => {
    const { skipped } = readPriceList(table, map);
    expect(skipped).toEqual([{ line: 5, reason: "NOPRICE: no trade price" }, { line: 6, reason: "No part code" }]);
  });
  it("flags a file with under half the current parts", () => {
    expect(looksTruncated(9000, 19221)).toBe(true);
    expect(looksTruncated(19000, 19221)).toBe(false);
    expect(looksTruncated(10, 0)).toBe(false);
  });
});

describe("a supplier who sends the catalogue and our prices as two files", () => {
  const catalogue = parseCsv([
    'Code,"Master Product Name","Variant Name",Barcode,RRP,"VAT Status"',
    '10-CG-RD700,"Maximum Smoothness Gear Cable set","2100mm Rear Max Smoothness Cables 10pcs",5055000000017,399.00,Y',
    'VT50C,"Valve Tool","Valve Tool",,40.00,Y',
    'BOOK1,"Repair Manual","Paperback",,20.00,N',
    'NOPRICE,"Catalogue only","Red",,10.00,Y',
  ].join("\n"));
  const prices = parseCsv('Code,RRP,Trade,"Your Price"\nVT50C,40.00,24.99,22.49\n10-CG-RD700,399.00,230.00,230.00\nBOOK1,20.00,12.00,12.00\nGHOST,5.00,2.00,2.00\n');

  it("tells the catalogue from the price file whichever order they are chosen in", () => {
    const a = { table: prices }, b = { table: catalogue };
    expect(catalogueFirst(a, b)).toEqual([b, a]);
    expect(catalogueFirst(b, a)).toEqual([b, a]);
  });
  it("matches by part code and leaves out parts missing from either file", () => {
    const j = joinPriceFiles(catalogue, prices);
    expect(j).toMatchObject({ matched: 3, noPrice: 1, noCatalogue: 1 });
    expect(j.table[0]).toEqual(["Code", "Master Product Name", "Variant Name", "Barcode", "RRP", "VAT Status", "RRP (price file)", "Trade", "Your Price"]);
  });
  it("uses our own price as trade, joins name and variant, and reads VAT status N as no VAT", () => {
    const { table } = joinPriceFiles(catalogue, prices);
    const map = guessColumns(table[0]);
    expect(map).toEqual({ product_code: "Code", name: "Master Product Name", name_extra: "Variant Name", barcode: "Barcode", srp: "RRP", trade_price: "Your Price", vat_notes: "VAT Status" });
    const { rows, skipped } = readPriceList(table, map);
    expect(skipped).toEqual([]);
    expect(rows[0]).toMatchObject({ product_code: "10-CG-RD700", name: "Maximum Smoothness Gear Cable set — 2100mm Rear Max Smoothness Cables 10pcs", trade_price: 230, srp: 399, vat_exempt: false });
    expect(rows[1]).toMatchObject({ name: "Valve Tool", trade_price: 22.49 });
    expect(rows[2].vat_exempt).toBe(true);
  });
  it("refuses two files with no codes in common", () => {
    expect(() => joinPriceFiles(catalogue, parseCsv("Code,Trade\nZZZ,1.00\n"))).toThrow(/No part codes match/);
  });
});

describe("prices-only file (codes and prices, no part names)", () => {
  const file = parseCsv('Code,RRP,Trade,"Your Price"\n10-CG-RD700,399.00,250.00,230.00\nTL-VALVE,34.99,22.49,\n,5.00,2.00,1.00\n');
  it("is recognised by having codes and trade prices but no names", () => {
    expect(isPriceOnlyFile(file[0])).toBe(true);
    expect(isPriceOnlyFile(HEADERS)).toBe(false);
    expect(isPriceOnlyFile(["Code", "RRP"])).toBe(false);
  });
  it("asks only for part code, trade price and retail price", () => {
    expect(priceListFields(true).map((f) => f.field)).toEqual(["product_code", "trade_price", "srp"]);
    expect(priceOnlyMap({ product_code: "Code", name: "Oops", trade_price: "Your Price", vat_notes: "V" })).toEqual({ product_code: "Code", trade_price: "Your Price" });
  });
  it("reads prices without names, taking trade from Your Price", () => {
    const map = priceOnlyMap(guessColumns(file[0]));
    expect(map).toEqual({ product_code: "Code", trade_price: "Your Price", srp: "RRP" });
    expect(columnMapFits(map, file[0], true)).toBe(true);
    expect(columnMapFits(map, file[0])).toBe(false);
    const { rows, skipped } = readPriceList(file, map, true);
    expect(rows).toEqual([expect.objectContaining({ product_code: "10-CG-RD700", name: "", trade_price: 230, srp: 399 })]);
    expect(skipped.map((s) => s.reason)).toEqual(["TL-VALVE: no trade price", "No part code"]);
  });
  it("still refuses a nameless row in a full price list", () => {
    expect(readPriceList(file, guessColumns(file[0])).rows).toEqual([]);
  });
});

describe("every column of a supplier file is kept", () => {
  const file = parseCsv([
    'Code,"Master Product Name","Variant Name","TXT Product Description","HTML Product Description",ImageThumbURL01,ImageURL01,Manufacturer,Category,Barcode,Colour,"Size 1",RRP,Trade,Stock,"Country of Origin"',
    `T1,"Race Tube","700x25 Presta","${"<p>Light &amp;amp; tough butyl tube.</p><ul><li>60mm valve</li></ul>".repeat(5)}","${"<p>Light &amp;amp; tough butyl tube.</p><ul><li>60mm valve</li></ul>".repeat(5)}",https://pics.example/thumbs/t1.jpg,https://pics.example/t1.jpg,Continental,"Tyres, Tubes, ",4019238000000," Black ",700c,6.99,3.20,49,DE`,
    'T2,"Plain Part","One size",,,,,Acme,,,,,5.00,2.00,0,',
  ].join("\n"));
  const map = guessColumns(file[0]);
  const { rows } = readPriceList(file, map);

  it("picks out the picture, brand, category and stock columns", () => {
    expect(map).toMatchObject({ image: "ImageThumbURL01", brand: "Manufacturer", category: "Category", stock: "Stock" });
    expect(rows[0]).toMatchObject({ image_url: "https://pics.example/thumbs/t1.jpg", brand: "Continental", category: "Tyres, Tubes", stock: "49" });
  });
  it("keeps the other columns under their own headings, as plain words, with a repeated description kept once", () => {
    const d = rows[0].details as Record<string, string>;
    expect(Object.keys(d)).toEqual(["TXT Product Description", "ImageThumbURL01", "ImageURL01", "Manufacturer", "Category", "Colour", "Size 1", "Stock", "Country of Origin"]);
    expect(d["TXT Product Description"].startsWith("Light & tough butyl tube. 60mm valve")).toBe(true);
    expect(d.Colour).toBe("Black");
    expect(d).not.toHaveProperty("Trade");
    expect(d).not.toHaveProperty("RRP");
  });
  it("leaves empty cells out rather than saving blanks", () => {
    expect(rows[1]).toMatchObject({ image_url: null, category: null, details: { Manufacturer: "Acme", Stock: "0" } });
  });
  it("shows the full-size pictures and lists the rest as details", () => {
    expect(detailPictures(rows[0].details)).toEqual(["https://pics.example/t1.jpg"]);
    expect(detailEntries(rows[0].details).map(([k]) => k)).not.toContain("ImageURL01");
  });
  it("turns a picture file name into a link only when the supplier's picture address is known", () => {
    expect(pictureUrl("3011_fc_1.jpg")).toBeNull();
    expect(pictureUrl("3011 fc.jpg", "https://img.example/products/")).toBeNull();
    expect(pictureUrl("3011_fc_1.jpg", "https://img.example/products/")).toBe("https://img.example/products/3011_fc_1.jpg");
    expect(pictureUrl("http://img.example/a.jpg")).toBe("https://img.example/a.jpg");
    expect(pictureUrl("javascript:alert(1)", "https://img.example")).toBeNull();
  });
  it("adds the new columns to a column choice remembered before they existed", () => {
    const old = { product_code: "Code", name: "Master Product Name", trade_price: "Trade", srp: "RRP" };
    expect(withShownExtras(old, file[0])).toEqual({ ...old, image: "ImageThumbURL01", brand: "Manufacturer", category: "Category", stock: "Stock" });
  });
  it("undoes markup that was encoded twice", () => {
    expect(plainText("&amp;lt;li&amp;gt;Lightweight&amp;lt;/li&amp;gt;&amp;lt;li&amp;gt;Stiff&amp;lt;/li&amp;gt;")).toBe("Lightweight Stiff");
  });
  it("words supplier stock as a count or yes/no", () => {
    expect(stockLabel("49")).toEqual({ text: "49 at supplier", out: false });
    expect(stockLabel("0")).toEqual({ text: "Out of stock at supplier", out: true });
    expect(stockLabel("Y")).toEqual({ text: "In stock at supplier", out: false });
    expect(stockLabel("N")).toEqual({ text: "Out of stock at supplier", out: true });
    expect(stockLabel("IS")).toEqual({ text: "In stock at supplier", out: false });
    expect(stockLabel("OOS")).toEqual({ text: "Out of stock at supplier", out: true });
    expect(stockLabel("")).toBeNull();
  });
});

describe("supplier part search results", () => {
  it("marks every typed word in a result, whatever the capitals", () => {
    expect(highlightParts("Shimano 105 Cassette", "cass shim")).toEqual([
      { text: "Shim", hit: true }, { text: "ano 105 ", hit: false }, { text: "Cass", hit: true }, { text: "ette", hit: false },
    ]);
  });
  it("leaves the text alone when nothing useful was typed", () => {
    expect(highlightParts("KMC X11 Chain", "x")).toEqual([{ text: "KMC X11 Chain", hit: false }]);
    expect(highlightParts("11-28 (road)", "(road")).toEqual([{ text: "11-28 ", hit: false }, { text: "(road", hit: true }, { text: ")", hit: false }]);
  });
  it("lists parts already held in stock first and keeps the search order otherwise", () => {
    const rows = ["A", "B", "C", "D"].map((product_code) => ({ product_code }));
    expect(stockedFirst(rows, (c) => c === "C" || c === "D").map((r) => r.product_code)).toEqual(["C", "D", "A", "B"]);
  });
});
