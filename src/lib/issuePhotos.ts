// Rules for photos attached to a single inspection issue. Photos are always
// stored as resized JPEGs so the inspection report can embed them directly.
export const MAX_ISSUE_PHOTOS = 6;
export const MAX_ISSUE_PHOTO_SOURCE_BYTES = 25 * 1024 * 1024;
export const ISSUE_PHOTO_MAX_EDGE = 1280;
export const ISSUE_PHOTO_BUCKET = "inspection-issue-photos";

export type IssuePhoto = {
  id: string;
  issue_id: string;
  path: string;
  uploaded_by_name: string | null;
  created_at: string;
};

/** Why this file can't be added, or null when it can. */
export function issuePhotoError(file: { type: string; size: number }, existingCount: number): string | null {
  if (existingCount >= MAX_ISSUE_PHOTOS) return `An issue can have at most ${MAX_ISSUE_PHOTOS} photos`;
  if (!file.type.startsWith("image/")) return "Choose a photo";
  if (file.size > MAX_ISSUE_PHOTO_SOURCE_BYTES) return "Photo must be 25 MB or smaller";
  return null;
}

/** Scales a picture down so its longest edge fits; never scales up. */
export function fitWithin(width: number, height: number, maxEdge = ISSUE_PHOTO_MAX_EDGE) {
  const longest = Math.max(width, height);
  if (!longest || longest <= maxEdge) return { width, height };
  const scale = maxEdge / longest;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export const issuePhotoPath = (issueId: string, fileId: string) => `${issueId}/${fileId}.jpg`;

export const sortIssuePhotos = <T extends { created_at: string }>(photos: T[] | null | undefined): T[] =>
  [...(photos ?? [])].sort((a, b) => a.created_at.localeCompare(b.created_at));
