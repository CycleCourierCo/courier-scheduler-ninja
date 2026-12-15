import { supabase } from "@/integrations/supabase/client";
import { fromDraft, toDraft, type ChecklistState } from "@/lib/inspectionChecklist";

const table = () => supabase.from("inspection_checklist_drafts" as any);

export interface SavedChecklist { state: ChecklistState; savedAt: string; savedBy: string | null }

/** Bikes with a half-finished checklist, so the list can say "Continue inspection". */
export async function listChecklistDrafts(): Promise<Map<string, { savedAt: string; savedBy: string | null }>> {
  const { data, error } = await table().select("subject_id, updated_at, saved_by_name").limit(500);
  if (error) throw error;
  return new Map(((data || []) as any[]).map((r) => [r.subject_id, { savedAt: r.updated_at, savedBy: r.saved_by_name }]));
}

export async function getChecklistDraft(subjectId: string): Promise<SavedChecklist | null> {
  const { data, error } = await table().select("draft, updated_at, saved_by_name").eq("subject_id", subjectId).maybeSingle();
  if (error) throw error;
  const state = data ? fromDraft((data as any).draft) : null;
  return state ? { state, savedAt: (data as any).updated_at, savedBy: (data as any).saved_by_name } : null;
}

export async function saveChecklistDraft(subjectId: string, state: ChecklistState, userId: string, userName: string | null) {
  const { error } = await table().upsert(
    { subject_id: subjectId, draft: toDraft(state), saved_by_id: userId, saved_by_name: userName },
    { onConflict: "subject_id" },
  );
  if (error) throw error;
}

export async function deleteChecklistDraft(subjectId: string) {
  const { error } = await table().delete().eq("subject_id", subjectId);
  if (error) throw error;
}
