import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { TableError } from "@/components/ui/table-states";
import { formatWorkshopDateTime } from "@/lib/workshopDates";
import { isFar, waitLabel } from "@/lib/driverApp/failedVisit";
import { listFailedVisits, type FailedVisitRecord } from "@/services/failedVisitService";

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex flex-col gap-0.5 py-2 sm:flex-row sm:gap-4"><dt className="w-40 shrink-0 text-sm text-muted-foreground">{label}</dt><dd className="min-w-0 text-sm">{children}</dd></div>
);
const WHO: Record<string, string> = { receiver: "receiver", sender: "sender", payment_contact: "payment contact", office: "office" };
const TOLD: Record<string, string> = { missed: "Sorry we missed you, with the photo and a link to pick new dates", rebook: "We need to rebook, with a link to pick new dates", none: "Not messaged for this reason" };

function Visit({ v }: { v: FailedVisitRecord }) {
  const far = isFar(v.distance);
  return (
    <div className="space-y-1">
      <h3 className="font-medium">Failed {v.leg === "pickup" ? "collection" : "delivery"} <span className="font-normal text-muted-foreground">· {v.driver || "Driver"} · {formatWorkshopDateTime(v.at)}</span></h3>
      <dl className="divide-y divide-border">
        <Row label="Reason"><span className="font-medium">{v.reason}</span>{v.reasonNote ? ` · "${v.reasonNote}"` : ""}</Row>
        <Row label="Photos">
          {v.photos.length === 0 ? "None taken" : (
            <div className="flex flex-wrap gap-2">
              {v.photos.map((u, i) => <a key={i} href={u} target="_blank" rel="noreferrer"><img src={u} alt={`Failed visit photo ${i + 1}`} loading="lazy" className="h-24 w-24 rounded-md border object-cover" /></a>)}
            </div>
          )}
        </Row>
        <Row label="Driver's position">
          {v.lat == null || v.lng == null ? "Not recorded" : (
            <>
              <span className={far ? "font-medium text-status-waiting" : ""}>{v.distance != null ? `${Math.round(v.distance)} m from the address${far ? " (more than 150 m away)" : ""}` : "Address has no map position"}</span>
              {v.accuracy != null && ` · accurate to ±${Math.round(v.accuracy)} m`}{" · "}
              <a className="underline" href={`https://www.google.com/maps?q=${v.lat},${v.lng}`} target="_blank" rel="noreferrer">Open the pin on the map</a>
              {far && v.farReason && <p className="mt-1">Driver's reason: {v.farReason}</p>}
            </>
          )}
        </Row>
        <Row label="Calls and messages">
          {v.attempts.length === 0 ? "None from the app" : (
            <ul className="space-y-0.5">
              {v.attempts.map((a, i) => (
                <li key={i}>{a.channel === "call" ? "Called" : "WhatsApp to"} {WHO[a.toRole] ?? a.toRole} at {formatWorkshopDateTime(a.at)}
                  {a.channel === "call" ? ` · ${a.result === "answered" ? "answered" : "no answer"}${a.durationS != null ? ` · about ${a.durationS} s away from the app` : ""}` : " · opened from the app"}</li>
              ))}
            </ul>
          )}
        </Row>
        <Row label="Waited">{v.waitS != null ? waitLabel(v.waitS) : "Not recorded"}{v.arrivedAt ? ` · arrived ${formatWorkshopDateTime(v.arrivedAt)}` : ""}</Row>
        {(v.cardLeft || v.neighbourTried || v.note) && (
          <Row label="Also noted">{[v.cardLeft ? "Calling card left" : null, v.neighbourTried ? "Neighbour tried" : null, v.note ? `"${v.note}"` : null].filter(Boolean).join(" · ")}</Row>
        )}
        <Row label="Customer told">{v.customerChannels.length ? `By ${v.customerChannels.join(" and ")}: ` : v.customerMessage === "none" ? "" : "Not sent (test account, ferry leg or no contact details): "}{TOLD[v.customerMessage] ?? v.customerMessage}</Row>
      </dl>
    </div>
  );
}

/** Visits a driver reported as failed in the driver app, with the evidence. Hidden when there are none. */
export default function FailedVisitSection({ orderId }: { orderId: string }) {
  const query = useQuery({ queryKey: ["failed-visits", orderId], queryFn: () => listFailedVisits(orderId) });
  if (query.isSuccess && query.data.length === 0) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Failed visits</CardTitle>
        <CardDescription>What the driver recorded when a collection or delivery couldn't be done. Call lengths are the time the driver was away from the app, not the call itself.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {query.isPending ? <div aria-busy="true" aria-label="Loading failed visits" className="space-y-2"><Skeleton className="h-5 w-1/2" /><Skeleton className="h-20 w-full" /></div>
          : query.isError ? <TableError message="The failed visits didn't load." onRetry={() => query.refetch()} retrying={query.isFetching} />
          : query.data.map((v) => <Visit key={v.id} v={v} />)}
      </CardContent>
    </Card>
  );
}
