// Raises the £89 "Inspect and Service" invoice to the buyer in QuickBooks and
// has QuickBooks email it with its pay-online link.
import { getQuickBooksToken } from "../_shared/quickbooksToken.ts";
import { prepareInvoiceDelivery } from "../_shared/quickbooksInvoiceDelivery.ts";
import { UPSELL_PRICE_NET } from "../_shared/inspectionUpsell.ts";

const QB = "https://quickbooks.api.intuit.com/v3/company";
/** QbSQL string escaping (backslash and quote). */
const q = (v: string) => v.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date());

export interface UpsellInvoice { id: string; number: string | null; url: string; publicUrl: string | null }

export async function createUpsellInvoice(db: any, o: {
  email: string; name: string; trackingNumber: string; bike: string;
}): Promise<UpsellInvoice> {
  const tok = await getQuickBooksToken(db);
  if (!tok) throw new Error("quickbooks_not_connected");
  const headers = { Authorization: `Bearer ${tok.access_token}`, Accept: "application/json" };
  const query = async (sql: string) => {
    const r = await fetch(`${QB}/${tok.company_id}/query?query=${encodeURIComponent(sql)}`, { headers });
    if (!r.ok) throw new Error(`quickbooks_query_${r.status}`);
    return (await r.json()).QueryResponse || {};
  };
  const post = (path: string, body: unknown) => fetch(`${QB}/${tok.company_id}/${path}`, {
    method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(body),
  });

  const item = (await query(`SELECT * FROM Item WHERE Name = '${q("Bike Inspection & Service")}' AND Active=true`)).Item?.[0];
  if (!item) throw new Error("quickbooks_product_missing");
  const taxCodes = (await query("SELECT * FROM TaxCode WHERE Active=true")).TaxCode || [];
  const vat = taxCodes.find((c: any) => c.Name === "20.0% S" || c.Name === "20% S" || c.Name === "Standard" ||
    c.Name?.includes("20%") || c.Name?.toLowerCase().includes("standard"));
  if (!vat) throw new Error("quickbooks_vat_code_missing");

  // Bill the buyer, not the website account: reuse their QuickBooks customer or create one.
  let customerId: string | null =
    (await query(`SELECT * FROM Customer WHERE PrimaryEmailAddr = '${q(o.email)}'`)).Customer?.[0]?.Id ?? null;
  if (!customerId) {
    const clean = (o.name || "Customer").replace(/[:\t\n\r]/g, " ").trim().slice(0, 60) || "Customer";
    for (const displayName of [clean, `${clean} (${o.trackingNumber})`.slice(0, 100)]) {
      const r = await post("customer", { DisplayName: displayName, PrimaryEmailAddr: { Address: o.email } });
      if (r.ok) { customerId = (await r.json()).Customer?.Id ?? null; break; }
      await r.text();
    }
    if (!customerId) throw new Error("quickbooks_customer_failed");
  }

  const description = `Inspect and Service - ${o.trackingNumber}${o.bike ? ` - ${o.bike}` : ""}`;
  const res = await post("invoice", {
    Line: [{
      Amount: UPSELL_PRICE_NET,
      DetailType: "SalesItemLineDetail",
      Description: description,
      SalesItemLineDetail: {
        ItemRef: { value: item.Id, name: item.Name },
        Qty: 1,
        UnitPrice: UPSELL_PRICE_NET,
        ServiceDate: today(),
        TaxCodeRef: { value: vat.Id },
      },
    }],
    CustomerRef: { value: customerId },
    BillEmail: { Address: o.email },
    GlobalTaxCalculation: "TaxExcluded",
    TxnDate: today(),
    DueDate: today(),
  });
  if (!res.ok) { await res.text(); throw new Error(`quickbooks_invoice_${res.status}`); }
  const inv = (await res.json()).Invoice;
  if (!inv?.Id) throw new Error("quickbooks_invoice_empty");
  const delivery = await prepareInvoiceDelivery(tok.access_token, tok.company_id, inv.Id, o.email, { fetchPdf: false });
  return {
    id: String(inv.Id),
    number: inv.DocNumber ?? null,
    url: `https://qbo.intuit.com/app/invoice?txnId=${inv.Id}`,
    publicUrl: delivery.publicUrl ?? null,
  };
}
