import { describe, expect, it } from "vitest";
import { columnMapFits, customerPrice, guessColumns, looksTruncated, nearest99p, parseCsv, priceProblem, readPriceList, supplierPricePatch } from "./supplierPricing";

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
