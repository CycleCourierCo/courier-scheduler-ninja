import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ImageOff } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { TableError } from "@/components/ui/table-states";
import { PHOTO_SECTIONS, SECTION_LABELS, type PhotoStage } from "@/lib/driverPhotos";
import { formatWorkshopDateTime } from "@/lib/workshopDates";
import { listDriverPhotos, type DriverBikePhoto } from "@/services/driverPhotoService";

const STAGES: { stage: PhotoStage; title: string }[] = [
  { stage: "collection", title: "Collection" },
  { stage: "delivery", title: "Delivery" },
];

/** Staff view of the photos drivers took of this bike at collection and delivery. */
export default function DriverPhotosSection({ orderId }: { orderId: string }) {
  const query = useQuery({ queryKey: ["driver-bike-photos", orderId], queryFn: () => listDriverPhotos(orderId) });
  const [open, setOpen] = useState<DriverBikePhoto | null>(null);
  const photos = query.data ?? [];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Driver photos</CardTitle>
        <CardDescription>Photos drivers took of the bike at collection and delivery.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {query.isPending ? (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6" aria-busy="true" aria-label="Loading driver photos">
            {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="aspect-square w-full" />)}
          </div>
        ) : query.isError ? (
          <TableError message="Driver photos didn't load." onRetry={() => query.refetch()} retrying={query.isFetching} />
        ) : photos.length === 0 ? (
          <p className="text-sm text-muted-foreground">No driver photos yet.</p>
        ) : (
          STAGES.map(({ stage, title }) => {
            const inStage = photos.filter((p) => p.stage === stage);
            if (!inStage.length) return null;
            return (
              <div key={stage} className="space-y-3">
                <h3 className="font-medium">{title} <span className="font-normal text-muted-foreground">· {inStage.length} {inStage.length === 1 ? "photo" : "photos"}</span></h3>
                {PHOTO_SECTIONS.map((section) => {
                  const list = inStage.filter((p) => p.section === section);
                  if (!list.length) return null;
                  return (
                    <div key={section} className="space-y-2">
                      <p className="text-sm text-muted-foreground">{SECTION_LABELS[section]}</p>
                      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                        {list.map((p, i) => (
                          <li key={p.id}>
                            <button type="button" className="block w-full overflow-hidden rounded-md border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              aria-label={`Open ${title.toLowerCase()} ${SECTION_LABELS[section].toLowerCase()} photo ${i + 1}`} onClick={() => setOpen(p)}>
                              {p.url
                                ? <img src={p.url} alt="" loading="lazy" className="aspect-square w-full object-cover" />
                                : <span className="flex aspect-square w-full items-center justify-center bg-muted"><ImageOff className="h-5 w-5 text-muted-foreground" aria-hidden /></span>}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            );
          })
        )}
      </CardContent>

      <Dialog open={!!open} onOpenChange={(o) => { if (!o) setOpen(null); }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          {open && (
            <>
              <DialogHeader>
                <DialogTitle>{open.stage === "collection" ? "Collection" : "Delivery"} · {SECTION_LABELS[open.section]}</DialogTitle>
                <DialogDescription>
                  {open.driver_name ? `Taken by ${open.driver_name}` : "Taken by a driver"} · {formatWorkshopDateTime(open.created_at)}
                </DialogDescription>
              </DialogHeader>
              {open.url
                ? <img src={open.url} alt={`${SECTION_LABELS[open.section]} photo`} className="max-h-[70dvh] w-full rounded-md object-contain" />
                : <p className="text-sm text-muted-foreground">This photo couldn't be opened.</p>}
            </>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}
