import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ImageOff, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { TableError } from "@/components/ui/table-states";
import { PART_LABELS, partsInOrder, PHOTO_SECTIONS, SECTION_LABELS, type PhotoStage, type SidePart } from "@/lib/driverPhotos";
import { formatWorkshopDateTime } from "@/lib/workshopDates";
import { deleteDriverPhoto, listDriverPhotos, type DriverBikePhoto } from "@/services/driverPhotoService";

const STAGES: { stage: PhotoStage; title: string }[] = [
  { stage: "collection", title: "Collection" },
  { stage: "delivery", title: "Delivery" },
];

/** Staff view of the photos drivers took of this bike at collection and delivery. */
export default function DriverPhotosSection({ orderId, canDelete = false }: { orderId: string; canDelete?: boolean }) {
  const queryClient = useQueryClient();
  const queryKey = ["driver-bike-photos", orderId];
  const query = useQuery({ queryKey, queryFn: () => listDriverPhotos(orderId) });
  const [open, setOpen] = useState<DriverBikePhoto | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [removing, setRemoving] = useState(false);

  const remove = async (photo: DriverBikePhoto) => {
    setRemoving(true);
    try {
      await deleteDriverPhoto(photo);
      queryClient.setQueryData<DriverBikePhoto[]>(queryKey, (old) => (old ?? []).filter((p) => p.id !== photo.id));
      toast.success("Photo removed");
      setOpen(null);
    } catch {
      toast.error("That photo couldn't be removed. Try again.");
    } finally {
      setRemoving(false); setConfirm(false);
    }
  };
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
                  // Rear, middle, front as the side is seen; photos without a part (older ones) go last.
                  const order = partsInOrder(section);
                  const rank = (part: SidePart | null) => (part ? order.indexOf(part) : order.length);
                  const list = inStage.filter((p) => p.section === section).sort((x, y) => rank(x.part) - rank(y.part));
                  if (!list.length) return null;
                  return (
                    <div key={section} className="space-y-2">
                      <p className="text-sm text-muted-foreground">{SECTION_LABELS[section]}</p>
                      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                        {list.map((p, i) => (
                          <li key={p.id}>
                            <button type="button" className="block w-full overflow-hidden rounded-md border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              aria-label={`Open ${title.toLowerCase()} ${SECTION_LABELS[section].toLowerCase()}${p.part ? ` ${PART_LABELS[p.part].toLowerCase()}` : ""} photo ${i + 1}`} onClick={() => setOpen(p)}>
                              {p.url
                                ? <img src={p.url} alt="" loading="lazy" className="aspect-square w-full object-cover" />
                                : <span className="flex aspect-square w-full items-center justify-center bg-muted"><ImageOff className="h-5 w-5 text-muted-foreground" aria-hidden /></span>}
                            </button>
                            {p.part && <p className="mt-1 text-xs text-muted-foreground">{PART_LABELS[p.part]}</p>}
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

      <Dialog open={!!open} onOpenChange={(o) => { if (!o && !removing) { setOpen(null); setConfirm(false); } }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          {open && (
            <>
              <DialogHeader>
                <DialogTitle>{open.stage === "collection" ? "Collection" : "Delivery"} · {SECTION_LABELS[open.section]}{open.part ? ` – ${PART_LABELS[open.part]}` : ""}</DialogTitle>
                <DialogDescription>
                  {open.driver_name ? `Taken by ${open.driver_name}` : "Taken by a driver"} · {formatWorkshopDateTime(open.created_at)}
                </DialogDescription>
              </DialogHeader>
              {open.url
                ? <img src={open.url} alt={`${SECTION_LABELS[open.section]} photo`} className="max-h-[70dvh] w-full rounded-md object-contain" />
                : <p className="text-sm text-muted-foreground">This photo couldn't be opened.</p>}
              {canDelete && (confirm ? (
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <p className="mr-auto text-sm">Delete this photo for good?</p>
                  <Button type="button" variant="outline" disabled={removing} onClick={() => setConfirm(false)}>Keep photo</Button>
                  <Button type="button" variant="destructive" disabled={removing} onClick={() => remove(open)}>
                    {removing ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Trash2 className="mr-1 h-4 w-4" />}
                    {removing ? "Removing…" : "Delete photo"}
                  </Button>
                </div>
              ) : (
                <div className="flex justify-end">
                  <Button type="button" variant="outline" onClick={() => setConfirm(true)}>
                    <Trash2 className="mr-1 h-4 w-4" />Remove photo
                  </Button>
                </div>
              ))}
            </>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}
