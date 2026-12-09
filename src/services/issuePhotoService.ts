import { supabase } from "@/integrations/supabase/client";
import {
  fitWithin,
  ISSUE_PHOTO_BUCKET,
  issuePhotoError,
  issuePhotoPath,
  type IssuePhoto,
} from "@/lib/issuePhotos";
import { regenerateInspectionReport } from "./inspectionService";

const loadImage = (file: File) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("This photo could not be read. Try a JPG or PNG."));
    };
    img.src = url;
  });

// Every photo is re-encoded as a resized JPEG: small to upload on a phone and
// directly embeddable in the PDF report.
export async function toJpeg(file: File): Promise<Blob> {
  const img = await loadImage(file);
  const { width, height } = fitWithin(img.naturalWidth, img.naturalHeight);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This photo could not be prepared");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
  if (!blob) throw new Error("This photo could not be prepared");
  return blob;
}

const table = () => (supabase as any).from("inspection_issue_photos");

export async function uploadIssuePhoto(args: {
  issueId: string;
  inspectionId?: string | null;
  file: File;
  existingCount: number;
  uploadedByName?: string | null;
}): Promise<IssuePhoto> {
  const problem = issuePhotoError(args.file, args.existingCount);
  if (problem) throw new Error(problem);

  const blob = await toJpeg(args.file);
  const path = issuePhotoPath(args.issueId, crypto.randomUUID());
  const { error: uploadError } = await supabase.storage
    .from(ISSUE_PHOTO_BUCKET)
    .upload(path, blob, { contentType: "image/jpeg", upsert: false });
  if (uploadError) throw uploadError;

  const { data, error } = await table()
    .insert({ issue_id: args.issueId, path, uploaded_by_name: args.uploadedByName ?? null })
    .select("id, issue_id, path, uploaded_by_name, created_at")
    .single();
  if (error) {
    await supabase.storage.from(ISSUE_PHOTO_BUCKET).remove([path]);
    throw error;
  }
  if (args.inspectionId) void regenerateInspectionReport({ inspectionId: args.inspectionId });
  return data as IssuePhoto;
}

export async function deleteIssuePhoto(photo: Pick<IssuePhoto, "id" | "path">, inspectionId?: string | null) {
  const { error } = await table().delete().eq("id", photo.id).select("id").single();
  if (error) throw error;
  await supabase.storage.from(ISSUE_PHOTO_BUCKET).remove([photo.path]);
  if (inspectionId) void regenerateInspectionReport({ inspectionId });
}

/** Short-lived view links keyed by storage path. */
export async function issuePhotoUrls(paths: string[]): Promise<Record<string, string>> {
  if (!paths.length) return {};
  const { data, error } = await supabase.storage.from(ISSUE_PHOTO_BUCKET).createSignedUrls(paths, 3600);
  if (error) throw error;
  const out: Record<string, string> = {};
  (data ?? []).forEach((row) => {
    if (row.path && row.signedUrl) out[row.path] = row.signedUrl;
  });
  return out;
}
