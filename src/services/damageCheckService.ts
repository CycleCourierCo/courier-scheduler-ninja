import { supabase } from "@/integrations/supabase/client";
import { DAMAGE_PHOTO_BUCKET, damageCheckError, damagePhotoPath, type DamageCheck } from "@/lib/damageCheck";
import { toJpeg } from "./issuePhotoService";

const table = () => (supabase as any).from("bike_damage_checks");

/** True once someone has recorded a damage check for this order. */
export async function hasDamageCheck(orderId: string): Promise<boolean> {
  const { data, error } = await table().select("id").eq("order_id", orderId).limit(1);
  if (error) throw error;
  return (data ?? []).length > 0;
}

/**
 * Uploads the photos, then records the check. `uploaded` remembers files that
 * already reached storage so a retry after a failure never uploads them twice.
 */
export async function saveDamageCheck(args: {
  orderId: string;
  files: File[];
  noDamage: boolean;
  checkedByName?: string | null;
  uploaded: Map<File, string>;
}): Promise<void> {
  const problem = damageCheckError(args.files.length, args.noDamage);
  if (problem) throw new Error(problem);

  const paths: string[] = [];
  for (const file of args.files) {
    let path = args.uploaded.get(file);
    if (!path) {
      const blob = await toJpeg(file);
      path = damagePhotoPath(args.orderId, crypto.randomUUID());
      const { error } = await supabase.storage
        .from(DAMAGE_PHOTO_BUCKET)
        .upload(path, blob, { contentType: "image/jpeg", upsert: false });
      if (error) throw error;
      args.uploaded.set(file, path);
    }
    paths.push(path);
  }

  const { error } = await table().insert({
    order_id: args.orderId,
    no_damage: paths.length === 0,
    photo_paths: paths,
    checked_by_name: args.checkedByName ?? null,
  });
  if (error) throw error;
}

export type DamageCheckWithUrls = DamageCheck & { urls: string[] };

/** Every recorded check for an order, oldest first, with short-lived photo links. */
export async function listDamageChecks(orderId: string): Promise<DamageCheckWithUrls[]> {
  const { data, error } = await table()
    .select("id, order_id, no_damage, photo_paths, checked_by_name, created_at")
    .eq("order_id", orderId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  const rows = (data ?? []) as DamageCheck[];
  const paths = rows.flatMap((r) => r.photo_paths ?? []);
  const links: Record<string, string> = {};
  if (paths.length) {
    const { data: signed, error: signError } = await supabase.storage.from(DAMAGE_PHOTO_BUCKET).createSignedUrls(paths, 3600);
    if (signError) throw signError;
    (signed ?? []).forEach((s) => { if (s.path && s.signedUrl) links[s.path] = s.signedUrl; });
  }
  return rows.map((r) => ({ ...r, urls: (r.photo_paths ?? []).map((p) => links[p]).filter(Boolean) }));
}
