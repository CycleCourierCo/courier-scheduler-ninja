import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ImageOff } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { gbp } from "@/lib/partsInventory";
import { customerPrice, detailEntries, detailPictures, PRICE_PROBLEM_TEXT, priceProblem, stockLabel, tradeIncVat, wwwVariant, type SupplierPart } from "@/lib/supplierPricing";
import { getSupplierPartDetails } from "@/services/supplierPriceService";

/** A supplier's product picture, loaded from the supplier's own website. Shows a plain tile when there is none or it won't load. */
export function PartPicture({ url, alt, className }: { url: string | null | undefined; alt: string; className?: string }) {
  const [src, setSrc] = useState(url ?? null);
  useEffect(() => setSrc(url ?? null), [url]);
  if (!src) return <span className={cn("flex shrink-0 items-center justify-center rounded border border-border bg-muted text-muted-foreground", className)} aria-hidden><ImageOff className="h-4 w-4" /></span>;
  return (
    <img src={src} alt={alt} loading="lazy" decoding="async" referrerPolicy="no-referrer"
      className={cn("shrink-0 rounded border border-border bg-background object-contain", className)}
      // some suppliers only serve pictures from the "www." address
      onError={() => setSrc((cur) => { const next = cur ? wwwVariant(cur) : null; return next && next !== cur ? next : null; })} />
  );
}

/** Everything the supplier's file said about one part: pictures, prices and every other column. */
export function SupplierPartDetailsDialog({ part, pictureBase, onOpenChange }: { part: SupplierPart | null; pictureBase?: string | null; onOpenChange: (open: boolean) => void }) {
  const q = useQuery({ queryKey: ["supplier-part-details", part?.id], queryFn: () => getSupplierPartDetails(part!.supplier_id, part!.product_code), enabled: !!part?.has_details, staleTime: 5 * 60_000 });
  const pictures = detailPictures(q.data, pictureBase);
  const shown = pictures.length ? pictures : part?.image_url ? [part.image_url] : [];
  const [at, setAt] = useState(0);
  useEffect(() => setAt(0), [part?.id]);
  const entries = detailEntries(q.data);
  const price = part ? customerPrice(part, part) : null, problem = part ? priceProblem(part, part) : null, stock = stockLabel(part?.stock);
  return (
    <Dialog open={!!part} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        {part && (
          <>
            <DialogHeader>
              <DialogTitle className="break-words pr-6">{part.name}</DialogTitle>
              <DialogDescription>{[part.product_code, part.supplier_name, part.barcode && `Barcode ${part.barcode}`].filter(Boolean).join(" · ")}</DialogDescription>
            </DialogHeader>
            {shown.length > 0 && (
              <div className="space-y-2">
                <PartPicture key={shown[Math.min(at, shown.length - 1)]} url={shown[Math.min(at, shown.length - 1)]} alt={part.name} className="mx-auto h-64 w-full max-w-md" />
                {shown.length > 1 && (
                  <ul className="flex flex-wrap justify-center gap-2">
                    {shown.map((u, i) => (
                      <li key={u}><button type="button" aria-label={`Picture ${i + 1} of ${shown.length}`} aria-pressed={i === at} onClick={() => setAt(i)}
                        className={cn("rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", i === at && "ring-2 ring-primary")}>
                        <PartPicture url={u} alt="" className="h-12 w-12" /></button></li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            <dl className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-md border border-border p-2"><dd className="font-semibold tabular-nums">{gbp(part.trade_price)}</dd>
                <dt className="text-xs text-muted-foreground">Trade{!part.vat_exempt && !part.trade_includes_vat && ` (${gbp(tradeIncVat(part, part))} with VAT)`}</dt></div>
              <div className="rounded-md border border-border p-2"><dd className="font-semibold tabular-nums">{gbp(part.srp)}</dd><dt className="text-xs text-muted-foreground">Retail</dt></div>
              <div className="rounded-md border border-border p-2"><dd className="font-semibold tabular-nums">{price != null ? gbp(price) : "By hand"}</dd>
                <dt className="text-xs text-muted-foreground">{price != null ? "Customer price" : PRICE_PROBLEM_TEXT[problem!]}</dt></div>
            </dl>
            {stock && <p className={cn("text-sm", stock.out ? "font-medium text-destructive" : "text-muted-foreground")}>{stock.text} when the file was uploaded.</p>}
            {!part.has_details ? <p className="text-sm text-muted-foreground">No other details are saved for this part. Upload the supplier's file again to bring in every column.</p>
              : q.isLoading ? <div className="space-y-2" role="status" aria-label="Loading details">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-5 w-full" />)}</div>
              : q.isError ? <p className="text-sm text-destructive">Details didn't load. <Button variant="outline" size="sm" className="ml-2" disabled={q.isFetching} onClick={() => q.refetch()}>Retry</Button></p>
              : (
                <dl className="divide-y divide-border text-sm">
                  {entries.map(([k, v]) => (
                    <div key={k} className="grid grid-cols-1 gap-1 py-2 sm:grid-cols-[11rem_1fr]">
                      <dt className="text-muted-foreground">{k}</dt><dd className="whitespace-pre-wrap break-words">{v}</dd>
                    </div>
                  ))}
                </dl>
              )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
