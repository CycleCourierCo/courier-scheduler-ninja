// Supplier price lists (parts we do not stock). The price rule and the file-reading rules live
// here only, so the price list page, the bike issue forms and the tests share one calculation.

/** Nearest non-negative price ending in .99; halfway ties go to the higher price. */
export const nearest99p = (amount: number) => Math.max(99, Math.round((Math.round(amount * 100) - 99) / 100) * 100 + 99) / 100;

export const VAT_RATE = 0.2;
const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

export interface SupplierVat { trade_includes_vat: boolean; srp_includes_vat: boolean }
export interface SupplierPriceFigures { trade_price: number; srp: number | null; vat_exempt: boolean }
export interface SupplierPart extends SupplierPriceFigures, SupplierVat {
  id: string;
  supplier_id: string;
  supplier_name: string;
  product_code: string;
  name: string;
  barcode: string | null;
  price_breaks: { qty: number; price: number }[] | null;
  delisted_at: string | null;
  image_url?: string | null;
  brand?: string | null;
  category?: string | null;
  stock?: string | null;
  has_details?: boolean;
  /** True when nothing matched exactly and this is one of the closest names instead. */
  fuzzy?: boolean;
}

const withVat = (amount: number, alreadyIncluded: boolean, exempt: boolean) => (alreadyIncluded || exempt ? amount : amount * (1 + VAT_RATE));

/** Trade price as the workshop pays it, VAT included (repair prices in the app include VAT). */
export const tradeIncVat = (p: SupplierPriceFigures, s: SupplierVat) => round2(withVat(p.trade_price, s.trade_includes_vat, p.vat_exempt));
/** Supplier's retail price, VAT included. */
export const retailIncVat = (p: SupplierPriceFigures, s: SupplierVat) => (p.srp == null ? null : round2(withVat(p.srp, s.srp_includes_vat, p.vat_exempt)));

export type PriceProblem = "no_retail" | "retail_below_trade";
/** Why a part has no automatic customer price. */
export function priceProblem(p: SupplierPriceFigures, s: SupplierVat): PriceProblem | null {
  if (p.srp == null || !(p.srp > 0)) return "no_retail";
  return withVat(p.srp, s.srp_includes_vat, p.vat_exempt) < withVat(p.trade_price, s.trade_includes_vat, p.vat_exempt) ? "retail_below_trade" : null;
}
export const PRICE_PROBLEM_TEXT: Record<PriceProblem, string> = {
  no_retail: "Set price by hand — no retail price",
  retail_below_trade: "Set price by hand — retail is below trade",
};

/**
 * Owner's rule: the customer pays halfway between our trade price and the supplier's retail price,
 * both including VAT, rounded to the nearest .99 unit price. No retail price, or retail below trade, gives null: the mechanic sets it by hand.
 */
export function customerPrice(p: SupplierPriceFigures, s: SupplierVat, qty = 1): number | null {
  if (priceProblem(p, s)) return null;
  const each = nearest99p((withVat(p.trade_price, s.trade_includes_vat, p.vat_exempt) + withVat(p.srp as number, s.srp_includes_vat, p.vat_exempt)) / 2);
  return round2(each * qty);
}

// ---------- reading a supplier's file ----------

export type PriceListField = "product_code" | "name" | "name_extra" | "barcode" | "srp" | "trade_price" | "vat_notes" | "image" | "brand" | "category" | "stock";
export type ColumnMap = Partial<Record<PriceListField, string>>;
export const PRICE_LIST_FIELDS: { field: PriceListField; label: string; required: boolean }[] = [
  { field: "product_code", label: "Part code", required: true },
  { field: "name", label: "Part name", required: true },
  { field: "name_extra", label: "Size or variant (added to the name)", required: false },
  { field: "trade_price", label: "Trade price (what you pay)", required: true },
  { field: "srp", label: "Retail price", required: false },
  { field: "barcode", label: "Barcode", required: false },
  { field: "vat_notes", label: "VAT notes", required: false },
  { field: "image", label: "Picture", required: false },
  { field: "brand", label: "Brand", required: false },
  { field: "category", label: "Category", required: false },
  { field: "stock", label: "Supplier's stock", required: false },
];
/** Shown on the parts list; every other column in the file is kept as a detail and searched as well. */
const SHOWN_EXTRA_FIELDS: PriceListField[] = ["image", "brand", "category", "stock"];

const GUESSES: Record<PriceListField, RegExp[]> = {
  product_code: [/^product ?code$/, /^(part|item|stock) ?(code|number|no|#)$/, /^sku$/, /^code$/],
  name: [/^name$/, /^master product name$/, /^description$/, /^product ?(name|description)$/, /^title$/],
  name_extra: [/^variant( ?name)?$/],
  barcode: [/^bar ?code$/, /^ean$/, /^upc$/, /^gtin$/],
  srp: [/^s?rrp$/, /^srp$/, /^retail( ?price)?$/, /^msrp$/],
  trade_price: [/^your ?price$/, /^price ?1$/, /^trade( ?price)?$/, /^(net|cost|dealer|your) ?price$/, /^price$/, /^cost$/],
  vat_notes: [/^vat ?notes?$/, /^vat ?status$/, /^vat$/],
  image: [/^(image|img|picture|photo) ?thumb(nail)? ?(url)? ?0?1?$/, /^(image|img|picture|photo) ?(url)? ?0?1$/, /^(image|img|picture|photo|thumbnail)( ?url)?$/],
  brand: [/^manufacturer$/, /^brand$/, /^make$/],
  category: [/^(product )?category$/, /^(product )?group$/],
  stock: [/^stock( ?(level|qty|quantity))?$/, /^(qty|quantity) ?(available|in stock)$/, /^availability$/],
};
const normHeader = (h: string) => h.toLowerCase().replace(/[_\-.]+/g, " ").replace(/\s+/g, " ").trim();

/** Best guess at which column holds what; staff confirm it the first time. */
export function guessColumns(headers: string[]): ColumnMap {
  const map: ColumnMap = {};
  (Object.keys(GUESSES) as PriceListField[]).forEach((field) => {
    for (const re of GUESSES[field]) {
      const hit = headers.find((h) => re.test(normHeader(h)) && !Object.values(map).includes(h));
      if (hit) { map[field] = hit; break; }
    }
  });
  return map;
}

/** Columns remembered before pictures, brand, category and stock existed still pick those up from the file. */
export function withShownExtras(map: ColumnMap, headers: string[]): ColumnMap {
  const guess = guessColumns(headers), taken = new Set(Object.values(map));
  const out = { ...map };
  SHOWN_EXTRA_FIELDS.forEach((f) => { if (!out[f] && guess[f] && !taken.has(guess[f])) out[f] = guess[f]; });
  return out;
}

/** A prices-only update reads just these: the saved part keeps its name, barcode and VAT marker. */
const PRICE_ONLY_FIELDS: PriceListField[] = ["product_code", "trade_price", "srp"];
export const priceListFields = (priceOnly = false) => (priceOnly ? PRICE_LIST_FIELDS.filter((f) => PRICE_ONLY_FIELDS.includes(f.field)) : PRICE_LIST_FIELDS);
/** Only the columns a prices-only update reads, so a stray guess can never rename a part. */
export const priceOnlyMap = (map: ColumnMap): ColumnMap => Object.fromEntries(PRICE_ONLY_FIELDS.filter((f) => map[f]).map((f) => [f, map[f]]));
/** A file with part codes and trade prices but no part names can only update the prices of parts already saved. */
export function isPriceOnlyFile(headers: string[]): boolean {
  const g = guessColumns(headers);
  return !!g.product_code && !!g.trade_price && !g.name && !g.name_extra;
}

/** A remembered column choice only applies while the file still has those columns. */
export const columnMapFits = (map: ColumnMap | null | undefined, headers: string[], priceOnly = false) =>
  !!map && priceListFields(priceOnly).every(({ field, required }) => (map[field] ? headers.includes(map[field] as string) : !required));

/** Read CSV text into rows of cells: quoted cells, doubled quotes, commas and line breaks inside quotes. */
export function parseCsv(text: string): string[][] {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const n = src.length;
  const rows: string[][] = [];
  let row: string[] = [], i = 0;
  const endRow = () => { if (row.some((v) => v.trim() !== "")) rows.push(row); row = []; };
  // Works a cell at a time (not a character at a time): catalogue files run to tens of MB.
  for (;;) {
    let cell = "";
    if (src[i] === '"') {
      i++;
      for (;;) {
        const q = src.indexOf('"', i);
        if (q < 0) { cell += src.slice(i); i = n; break; }
        cell += src.slice(i, q);
        if (src[q + 1] === '"') { cell += '"'; i = q + 2; } else { i = q + 1; break; }
      }
    }
    let j = i;
    while (j < n) { const c = src.charCodeAt(j); if (c === 44 || c === 10 || c === 13) break; j++; }
    row.push(cell + src.slice(i, j));
    if (j >= n) { endRow(); break; }
    i = j + 1;
    if (src.charCodeAt(j) !== 44) {
      if (src.charCodeAt(j) === 13 && src.charCodeAt(i) === 10) i++;
      endRow();
      if (i >= n) break;
    }
  }
  return rows;
}

const money = (v: string | undefined): number | null => {
  const s = String(v ?? "").replace(/[£,\s]/g, "");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? round2(n) : NaN;
};

export interface PriceListRow {
  product_code: string; name: string; barcode: string | null; srp: number | null; trade_price: number;
  price_breaks: { qty: number; price: number }[] | null; vat_exempt: boolean;
  image_url: string | null; brand: string | null; category: string | null; stock: string | null;
  /** Every other column of the file, by its heading. */
  details: Record<string, string> | null;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", pound: "£", trade: "™", reg: "®", copy: "©", deg: "°", times: "×", frac12: "½", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", hellip: "…" };
/** Supplier descriptions arrive as web page markup, sometimes encoded twice. Keep the words only. */
export function plainText(value: string): string {
  let v = value;
  if (v.includes("&")) {
    for (let i = 0; i < 3; i++) {
      const next = v.replace(/&(#x?[0-9a-f]+|[a-z]+[0-9]*);/gi, (m, e: string) => {
        if (e[0] === "#") { const c = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return c > 31 && c < 0x10ffff ? String.fromCodePoint(c) : " "; }
        return ENTITIES[e.toLowerCase()] ?? m;
      });
      if (next === v) break;
      v = next;
    }
  }
  if (v.includes("<")) v = v.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<\/?[a-z][^>]*>/gi, " ");
  return v.replace(/\s+/g, " ").trim();
}

const IMAGE_FILE = /\.(jpe?g|png|gif|webp)(\?[^\s]*)?$/i;
/** A picture link the browser can load: a full web address, or a file name joined to the supplier's picture address. */
export function pictureUrl(value: string | null | undefined, base?: string | null): string | null {
  const v = String(value ?? "").trim();
  if (!v || /[\s"<>]/.test(v)) return null;
  if (/^https?:\/\//i.test(v)) return v.replace(/^http:/i, "https:");
  if (!base || !/^https:\/\//i.test(base) || !IMAGE_FILE.test(v)) return null;
  return `${base.trim().replace(/\/+$/, "")}/${v.replace(/^\/+/, "").split("/").map(encodeURIComponent).join("/")}`;
}
/** The same picture at the "www." address, for hosts that only serve pictures there. */
export function wwwVariant(url: string): string | null {
  try { const u = new URL(url); if (u.hostname.startsWith("www.")) return null; u.hostname = `www.${u.hostname}`; u.protocol = "https:"; return u.toString(); } catch { return null; }
}
const isPictureValue = (v: string) => !/\s/.test(v) && (IMAGE_FILE.test(v) || /^https?:\/\/\S+\/(product)?(images?|img|thumbs?|media)\//i.test(v));
/** The pictures among a part's details, full-size ones in preference to their thumbnails. */
export function detailPictures(details: Record<string, string> | null | undefined, base?: string | null): string[] {
  const all = Object.entries(details ?? {}).filter(([, v]) => isPictureValue(v)).map(([k, v]) => ({ thumb: /thumb/i.test(k) || /\/thumbs?\//i.test(v), url: pictureUrl(v, base) })).filter((p) => p.url);
  const full = all.filter((p) => !p.thumb);
  return [...new Set((full.length ? full : all).map((p) => p.url as string))];
}
/** The details to read (everything that is not a picture). */
export const detailEntries = (details: Record<string, string> | null | undefined): [string, string][] => Object.entries(details ?? {}).filter(([, v]) => !isPictureValue(v));

/** What the supplier had when the file was made: a count, or yes/no. */
export function stockLabel(stock: string | null | undefined): { text: string; out: boolean } | null {
  const v = String(stock ?? "").trim();
  if (!v) return null;
  if (/^-?\d+(\.\d+)?\+?$/.test(v)) return parseFloat(v) > 0 ? { text: `${v} at supplier`, out: false } : { text: "Out of stock at supplier", out: true };
  if (/^(y|yes|true|in stock|is)$/i.test(v)) return { text: "In stock at supplier", out: false };
  if (/^(n|no|false|out of stock|oos)$/i.test(v)) return { text: "Out of stock at supplier", out: true };
  return { text: `Supplier stock: ${v}`, out: false };
}

const MAX_DETAIL = 5000, MAX_DETAILS = 30000;
/** Keep a part's details within what one part may hold by shortening the longest ones. */
function fitDetails(d: Record<string, string>): Record<string, string> | null {
  const keys = Object.keys(d);
  if (!keys.length) return null;
  let size = JSON.stringify(d).length;
  while (size > MAX_DETAILS) {
    const longest = keys.reduce((a, b) => (d[b].length > d[a].length ? b : a));
    if (d[longest].length < 200) break;
    d[longest] = `${d[longest].slice(0, Math.floor(d[longest].length / 2))}…`;
    size = JSON.stringify(d).length;
  }
  return d;
}
export interface SkippedRow { line: number; reason: string }

/** Turn the file's rows into price rows. Anything unreadable is listed, never guessed. A repeated code keeps its last row. A prices-only file needs no names. */
export function readPriceList(table: string[][], map: ColumnMap, priceOnly = false, pictureBase?: string | null): { rows: PriceListRow[]; skipped: SkippedRow[] } {
  const [headers = [], ...body] = table;
  const col = (field: PriceListField) => (map[field] ? headers.indexOf(map[field] as string) : -1);
  const ix = { code: col("product_code"), name: col("name"), extra: col("name_extra"), barcode: col("barcode"), srp: col("srp"), trade: col("trade_price"), vat: col("vat_notes"),
    image: col("image"), brand: col("brand"), category: col("category"), stock: col("stock") };
  // Everything not already shown in its own place is kept as a detail under its own heading.
  // Price and quantity-break columns are left out: they are stored as prices, and a second copy would go stale.
  const own = new Set([ix.code, ix.name, ix.extra, ix.barcode, ix.srp, ix.trade]);
  const detailCols = headers.map((h, i) => ({ h: h.trim(), i }))
    .filter((c) => c.h && !own.has(c.i) && !/ \(price file\)$/.test(c.h) && !/^(quantitybreak|price)\d$/.test(normHeader(c.h).replace(/ /g, "")));
  const breakCols = [2, 3, 4].map((n) => ({
    qty: headers.findIndex((h) => normHeader(h).replace(/ /g, "") === `quantitybreak${n}`),
    price: headers.findIndex((h) => normHeader(h).replace(/ /g, "") === `price${n}`),
  })).filter((b) => b.qty >= 0 && b.price >= 0);
  const byCode = new Map<string, PriceListRow>();
  const skipped: SkippedRow[] = [];
  body.forEach((cells, i) => {
    const line = i + 2;
    const code = (cells[ix.code] ?? "").trim(), base = (cells[ix.name] ?? "").trim().replace(/\s+/g, " ");
    const extra = ix.extra >= 0 ? (cells[ix.extra] ?? "").trim().replace(/\s+/g, " ") : "";
    // "Gear Cable set" + "2100mm Rear" tells sizes apart; a variant already in the name is not repeated.
    const name = base && extra && !base.toLowerCase().includes(extra.toLowerCase()) ? `${base} — ${extra}` : base || extra;
    if (!code) return void skipped.push({ line, reason: "No part code" });
    if (code.length > 100) return void skipped.push({ line, reason: "Part code too long" });
    if (!name && !priceOnly) return void skipped.push({ line, reason: `${code}: no name` });
    const trade = money(cells[ix.trade]);
    if (trade == null || Number.isNaN(trade)) return void skipped.push({ line, reason: `${code}: no trade price` });
    const srp = ix.srp >= 0 ? money(cells[ix.srp]) : null;
    if (Number.isNaN(srp)) return void skipped.push({ line, reason: `${code}: retail price is not a number` });
    const text = (c: number, max: number) => (c >= 0 ? plainText(cells[c] ?? "").slice(0, max) || null : null);
    const details: Record<string, string> = {};
    const long = new Set<string>();
    detailCols.forEach((c) => {
      const v = plainText(cells[c.i] ?? "").slice(0, MAX_DETAIL);
      // suppliers repeat the description as a "TXT" and an "HTML" column: keep it once
      if (!v || (v.length > 80 && long.has(v))) return;
      if (v.length > 80) long.add(v);
      details[c.h.slice(0, 80)] = v;
    });
    const breaks = breakCols.map((b) => ({ qty: Number(cells[b.qty]), price: money(cells[b.price]) as number }))
      .filter((b) => Number.isFinite(b.qty) && b.qty > 1 && b.price != null && !Number.isNaN(b.price));
    byCode.set(code, {
      product_code: code, name: name.slice(0, 500), barcode: ix.barcode >= 0 ? (cells[ix.barcode] ?? "").trim().slice(0, 60) || null : null,
      srp, trade_price: trade, price_breaks: breaks.length ? breaks : null,
      vat_exempt: ix.vat >= 0 && /no\s*vat|zero|exempt|^\s*(n|no)\s*$/i.test(cells[ix.vat] ?? ""),
      image_url: ix.image >= 0 ? pictureUrl(cells[ix.image], pictureBase) : null,
      brand: text(ix.brand, 200), category: text(ix.category, 300)?.replace(/[,\s]+$/, "") || null, stock: text(ix.stock, 40),
      details: fitDetails(details),
    });
  });
  return { rows: [...byCode.values()], skipped };
}

export interface JoinedPriceFiles { table: string[][]; matched: number; noPrice: number; noCatalogue: number }
/** Of two files from one supplier, the catalogue is the one with part names (or, failing that, more columns). */
export function catalogueFirst<T extends { table: string[][] }>(a: T, b: T): [T, T] {
  const named = (f: T) => !!guessColumns(f.table[0] ?? []).name;
  if (named(a) !== named(b)) return named(a) ? [a, b] : [b, a];
  return (b.table[0]?.length ?? 0) > (a.table[0]?.length ?? 0) ? [b, a] : [a, b];
}
/**
 * Some suppliers send a catalogue (names, barcodes, retail) and a separate file of our own prices.
 * Join them by part code into one table: the price file's columns are added after the catalogue's.
 * Parts missing from either file are counted and left out, never priced by guesswork.
 */
export function joinPriceFiles(catalogue: string[][], prices: string[][]): JoinedPriceFiles {
  const [catHead = [], ...catBody] = catalogue, [priceHead = [], ...priceBody] = prices;
  const catCode = catHead.indexOf(guessColumns(catHead).product_code ?? ""), priceCode = priceHead.indexOf(guessColumns(priceHead).product_code ?? "");
  if (catCode < 0 || priceCode < 0) throw new Error("Both files need a part code column so they can be matched.");
  const taken = new Set(catHead.map(normHeader));
  const extraCols = priceHead.map((h, i) => ({ h, i })).filter((c) => c.i !== priceCode && c.h.trim());
  const byCode = new Map<string, string[]>();
  priceBody.forEach((r) => { const code = (r[priceCode] ?? "").trim(); if (code) byCode.set(code, r); });
  const used = new Set<string>();
  const body: string[][] = [];
  let noPrice = 0;
  catBody.forEach((r) => {
    const code = (r[catCode] ?? "").trim();
    const hit = byCode.get(code);
    if (!code || !hit) { noPrice++; return; }
    used.add(code);
    body.push([...catHead.map((_, i) => r[i] ?? ""), ...extraCols.map((c) => hit[c.i] ?? "")]);
  });
  if (!body.length) throw new Error("No part codes match between the two files. Check they are from the same supplier.");
  const header = [...catHead, ...extraCols.map((c) => (taken.has(normHeader(c.h)) ? `${c.h} (price file)` : c.h))];
  return { table: [header, ...body], matched: used.size, noPrice, noCatalogue: byCode.size - used.size };
}

/** A new file with under half the parts of the current list is probably the wrong or a cut-off file. */
export const looksTruncated = (newRows: number, currentRows: number) => currentRows > 0 && newRows < currentRows / 2;

/** Price fields put on an issue when a supplier part is picked. A part without retail must not keep the previous part's price. */
export function supplierPricePatch(c: { unitPrice: number | null; qty: number; manualPriceRequired?: boolean }): { partsCost?: string } {
  if (c.unitPrice != null) return { partsCost: String(Math.round(c.unitPrice * c.qty * 100) / 100) };
  // A saved supplier link's null unit price means "don't change its hand-entered price", not "erase it".
  return c.manualPriceRequired ? { partsCost: "" } : {};
}

/** Splits a result's text into pieces, marking the ones that match a typed word, so the screen can show them in bold. */
export function highlightParts(text: string, query: string): { text: string; hit: boolean }[] {
  const words = [...new Set(query.toLowerCase().split(/\s+/).filter((w) => w.length >= 2))].slice(0, 8).sort((a, b) => b.length - a.length);
  if (!text || !words.length) return text ? [{ text, hit: false }] : [];
  const pattern = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
  return text.split(pattern).filter(Boolean).map((piece) => ({ text: piece, hit: words.includes(piece.toLowerCase()) }));
}

/** Search results with the parts already held in stock first; the search's own order is kept within each group. */
export function stockedFirst<T extends { product_code: string }>(rows: T[], held: (code: string) => boolean): T[] {
  return [...rows.filter((r) => held(r.product_code)), ...rows.filter((r) => !held(r.product_code))];
}
