import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Camera, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MAX_ISSUE_PHOTOS, sortIssuePhotos, type IssuePhoto } from "@/lib/issuePhotos";
import { deleteIssuePhoto, issuePhotoUrls, uploadIssuePhoto } from "@/services/issuePhotoService";

type Props = {
  issueId: string;
  inspectionId?: string | null;
  issueLabel: string;
  photos: IssuePhoto[] | null | undefined;
  canEdit: boolean;
  uploadedByName?: string | null;
  onChanged: () => void;
};

export default function IssuePhotos({ issueId, inspectionId, issueLabel, photos, canEdit, uploadedByName, onChanged }: Props) {
  const list = sortIssuePhotos(photos);
  const paths = list.map((p) => p.path);
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [viewing, setViewing] = useState<IssuePhoto | null>(null);

  const urls = useQuery({
    queryKey: ["issue-photo-urls", paths],
    queryFn: () => issuePhotoUrls(paths),
    enabled: paths.length > 0,
    staleTime: 30 * 60 * 1000,
  });

  if (!canEdit && list.length === 0) return null;

  const addFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    let count = list.length;
    let added = 0;
    try {
      for (const file of Array.from(files)) {
        await uploadIssuePhoto({ issueId, inspectionId, file, existingCount: count, uploadedByName });
        count += 1;
        added += 1;
      }
      toast.success(added === 1 ? "Photo added" : `${added} photos added`);
    } catch (error) {
      toast.error(error instanceof Error && error.message ? error.message : "Photo could not be added");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
      if (added > 0) onChanged();
    }
  };

  const remove = async (photo: IssuePhoto) => {
    setRemovingId(photo.id);
    try {
      await deleteIssuePhoto(photo, inspectionId);
      setViewing(null);
      toast.success("Photo removed");
      onChanged();
    } catch {
      toast.error("Photo could not be removed");
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <div className="mt-2 flex min-w-0 flex-wrap items-center gap-2">
      {list.map((photo, index) => {
        const url = urls.data?.[photo.path];
        return (
          <button
            key={photo.id}
            type="button"
            onClick={() => setViewing(photo)}
            className="h-16 w-16 shrink-0 overflow-hidden rounded-md border bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={`View photo ${index + 1} of ${issueLabel}`}
          >
            {url ? (
              <img src={url} alt={`${issueLabel} photo ${index + 1}`} className="h-full w-full object-cover" loading="lazy" />
            ) : urls.isError ? (
              <span className="flex h-full w-full items-center justify-center text-[10px] text-muted-foreground">Unavailable</span>
            ) : (
              <span className="block h-full w-full animate-pulse bg-muted-foreground/10" />
            )}
          </button>
        );
      })}
      {urls.isError && list.length > 0 && (
        <Button type="button" size="sm" variant="ghost" onClick={() => urls.refetch()}>
          Retry photos
        </Button>
      )}
      {canEdit && list.length < MAX_ISSUE_PHOTOS && (
        <>
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => addFiles(e.target.files)}
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="min-h-10"
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
          >
            {uploading ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Camera className="mr-1 h-4 w-4" />}
            {uploading ? "Adding…" : "Add photo"}
          </Button>
        </>
      )}

      <Dialog open={!!viewing} onOpenChange={(open) => !open && setViewing(null)}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="break-words pr-6 text-base">{issueLabel}</DialogTitle>
          </DialogHeader>
          {viewing && urls.data?.[viewing.path] && (
            <img src={urls.data[viewing.path]} alt={`${issueLabel} photo`} className="max-h-[65vh] w-full rounded-md object-contain" />
          )}
          {viewing && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>
                Added{viewing.uploaded_by_name ? ` by ${viewing.uploaded_by_name}` : ""}{" "}
                {new Date(viewing.created_at).toLocaleString("en-GB", {
                  timeZone: "Europe/London",
                  day: "2-digit",
                  month: "short",
                  year: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </span>
              {canEdit && (
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  disabled={removingId === viewing.id}
                  onClick={() => remove(viewing)}
                >
                  {removingId === viewing.id ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Trash2 className="mr-1 h-4 w-4" />}
                  Remove photo
                </Button>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
