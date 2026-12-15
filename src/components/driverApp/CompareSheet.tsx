// Compare with collection photos: what the bike looked like when it was collected, so new damage can be told from old.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { PHOTO_TILES } from "@/lib/driverApp/atStop";
import { getCollectionPhotos } from "@/services/driverStopService";
import { Sheet } from "./parts";

const LABELS: Record<string, string> = { ...Object.fromEntries(PHOTO_TILES.map((t) => [t.slot, t.label])), damage: "Damage", accessories: "With the bike" };

export function CompareSheet({ orderId, bike, onClose }: { orderId: string; bike: string; onClose: () => void }) {
  // Links are short-lived, so they are fetched fresh each time the sheet is opened.
  const photos = useQuery({ queryKey: ["collection-photos", orderId], queryFn: () => getCollectionPhotos(orderId), networkMode: "always", retry: false, staleTime: 5 * 60_000, gcTime: 5 * 60_000 });
  const [big, setBig] = useState<number | null>(null);
  const list = photos.data?.photos ?? [];
  return (
    <Sheet title="Collection photos" onClose={onClose}>
      <p className="text-lg font-extrabold">{bike}</p>
      {photos.data && (
        <p className="text-base text-muted-foreground">
          {photos.data.collectedAt ? `Collected ${format(new Date(photos.data.collectedAt), "d MMM, HH:mm")}` : "Collection time not recorded"}
          {photos.data.collectedBy ? ` by ${photos.data.collectedBy}` : ""}
        </p>
      )}
      {photos.isLoading && (
        <ul className="mt-3 grid grid-cols-2 gap-2" aria-busy="true" aria-label="Loading collection photos">
          {[0, 1, 2, 3, 4, 5].map((i) => <li key={i} className="aspect-square animate-pulse rounded-xl bg-muted" />)}
        </ul>
      )}
      {photos.isError && (
        <div role="alert" className="mt-3 rounded-xl border bg-card p-4">
          <p className="text-base font-semibold">{(photos.error as Error).message}</p>
          <button type="button" onClick={() => photos.refetch()} className="mt-3 h-12 rounded-xl bg-primary px-5 text-base font-extrabold text-primary-foreground">Retry</button>
        </div>
      )}
      {photos.data && list.length === 0 && (
        <p className="mt-3 rounded-xl border bg-card p-4 text-base">No collection photos were taken in the app for this bike. Go by the marks noted earlier, and call the office if you're unsure.</p>
      )}
      {big != null && list[big] && (
        <figure className="mt-3">
          <img src={list[big].url} alt={`Collection photo: ${LABELS[list[big].slot] ?? "bike"}`} className="w-full rounded-xl border" />
          <figcaption className="mt-1 flex items-center justify-between gap-3 text-base font-bold">
            {LABELS[list[big].slot] ?? "Photo"}
            <button type="button" onClick={() => setBig(null)} className="min-h-11 underline">Show all</button>
          </figcaption>
        </figure>
      )}
      {big == null && list.length > 0 && (
        <ul className="mt-3 grid grid-cols-2 gap-2">
          {list.map((p, i) => (
            <li key={`${p.slot}-${i}`}>
              <button type="button" onClick={() => setBig(i)} aria-label={`Enlarge collection photo: ${LABELS[p.slot] ?? "bike"}`} className="relative block aspect-square w-full overflow-hidden rounded-xl border">
                <img src={p.url} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
                <span className="absolute inset-x-0 bottom-0 bg-foreground/75 px-1 py-0.5 text-center text-xs font-bold text-background">{LABELS[p.slot] ?? "Photo"}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}
