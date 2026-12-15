import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { TableError } from "@/components/ui/table-states";
import { formatWorkshopDateTime } from "@/lib/workshopDates";
import { EBIKE_CHECKS } from "@/lib/driverApp/load";
import { listStopRecords, type StopRecord } from "@/services/driverStopService";

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex flex-col gap-0.5 py-2 sm:flex-row sm:gap-4"><dt className="w-40 shrink-0 text-sm text-muted-foreground">{label}</dt><dd className="min-w-0 text-sm">{children}</dd></div>
);

function Leg({ r }: { r: StopRecord }) {
  const pickup = r.leg === "pickup";
  return (
    <div className="space-y-1">
      <h3 className="font-medium">{pickup ? "Collection" : "Delivery"} <span className="font-normal text-muted-foreground">· {r.driver || "Driver"} · {formatWorkshopDateTime(r.at)}</span></h3>
      <dl className="divide-y divide-border">
        <Row label={pickup ? "Signed by (sender)" : "Received by"}>
          <span className="font-medium">{r.signer || "No name given"}</span>
          {r.signatureUrl && <img src={r.signatureUrl} alt={`Signature of ${r.signer || "the customer"}`} className="mt-1 h-20 rounded-md border bg-card" />}
        </Row>
        {r.payment && <Row label="Payment check">Confirmed paid by phone{r.payment.phone ? ` (${r.payment.phone})` : ""}, marked by {r.payment.driver || "the driver"} at {formatWorkshopDateTime(r.payment.at)}</Row>}
        {r.codeGivenAt && <Row label="eBay code">Given to the seller at {formatWorkshopDateTime(r.codeGivenAt)}</Row>}
        {r.ebikeItems && <Row label="E-bike items">{EBIKE_CHECKS.map((c) => `${c.label} ${r.ebikeItems?.[c.key] ? "✓" : "✗"}`).join(" · ")}{r.ebikeItems.manual ? " · Manual / paperwork ✓" : ""}</Row>}
        {r.items && (
          <Row label={pickup ? "With the bike" : "Handed over"}>
            {r.items.length === 0 ? "Nothing else with the bike"
              : pickup ? r.items.map((i) => i.label).join(" · ")
              : r.items.map((i) => `${i.label} ${i.handed ? "✓" : "✗"}`).join(" · ")}
            {!pickup && r.items.some((i) => i.handed === false) && <span className="font-medium text-status-waiting"> · not everything was ticked as handed over</span>}
          </Row>
        )}
        <Row label="Label">
          {r.label === "scan" ? "Scanned, right bike" : r.label === "manual" ? "Checked by hand (typed or no label)" : "No scan recorded"}
          {r.wrongScans > 0 && <span className="font-medium text-status-waiting"> · {r.wrongScans} wrong label{r.wrongScans > 1 ? "s" : ""} scanned on this booking</span>}
        </Row>
        <Row label={pickup ? "Damage noted" : "New damage"}>
          {r.marks.length === 0 ? (r.damageNote || "None recorded") : (
            <ul className="space-y-2">
              {r.marks.map((m, i) => (
                <li key={i}>
                  <p>{i + 1}. {m.note}</p>
                  {m.photos.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-2">
                      {m.photos.map((u, j) => <a key={j} href={u} target="_blank" rel="noreferrer"><img src={u} alt={`Close-up ${j + 1} of mark ${i + 1}`} loading="lazy" className="h-20 w-20 rounded-md border object-cover" /></a>)}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Row>
      </dl>
    </div>
  );
}

/** What the driver recorded when this booking's stops were finished in the driver app. Hidden when none were. */
export default function StopRecordSection({ orderId }: { orderId: string }) {
  const query = useQuery({ queryKey: ["stop-records", orderId], queryFn: () => listStopRecords(orderId) });
  if (query.isSuccess && query.data.length === 0) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Driver app record</CardTitle>
        <CardDescription>Signature, checks and damage the driver recorded at the stop. The six bike photos are under Driver photos.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {query.isPending ? <div aria-busy="true" aria-label="Loading the driver app record" className="space-y-2"><Skeleton className="h-5 w-1/2" /><Skeleton className="h-20 w-full" /></div>
          : query.isError ? <TableError message="The driver app record didn't load." onRetry={() => query.refetch()} retrying={query.isFetching} />
          : query.data.map((r) => <Leg key={r.leg + r.at} r={r} />)}
      </CardContent>
    </Card>
  );
}
