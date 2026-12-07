import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { GraduationCap, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Timeslip } from "@/types/timeslip";

export interface TrainerSlip { id: string; trainerId: string; trainerName: string; status: string; billed: boolean }
interface DriverOption { id: string; name: string | null; email: string | null }

/** Creates, refreshes or (with no trainer) removes the trainer's extra timeslip for a driver's timeslip. */
export async function setTimeslipTraining(timeslipId: string, trainerId: string | null) {
  const { data, error } = await (supabase as any).rpc("timeslip_set_training", { p_timeslip_id: timeslipId, p_trainer_id: trainerId });
  if (error) throw new Error("The driver training could not be saved");
  if (data?.error) throw new Error(data.error);
  return data as { ok: true; id?: string; created?: boolean; refreshed?: boolean; removed?: boolean; unchanged?: boolean };
}

const toTrainerSlip = (r: any): TrainerSlip => ({
  id: r.id, trainerId: r.driver_id, trainerName: r.driver?.name || "Unknown", status: r.status, billed: !!r.quickbooks_bill_id,
});
const TRAINER_SELECT = "id, driver_id, status, quickbooks_bill_id, training_source_timeslip_id, driver:profiles!timeslips_driver_id_fkey(name)";

/**
 * Training labels for a list of timeslips.
 * - trainedNames: for a trainer's own training timeslips, who they trained.
 * - trainers: admin only, the trainer's timeslip linked to each driver timeslip.
 */
export function useTrainingInfo(slips: Timeslip[] | undefined, isAdmin: boolean) {
  const trainingIds = useMemo(() => (slips || []).filter((s) => s.is_training).map((s) => s.id).sort(), [slips]);
  const [from, to] = useMemo(() => {
    const dates = (slips || []).map((s) => s.date).sort();
    return [dates[0], dates[dates.length - 1]];
  }, [slips]);

  const { data: trainedNames } = useQuery({
    queryKey: ["timeslips", "trained-names", trainingIds.join(",")],
    enabled: trainingIds.length > 0,
    queryFn: async () => {
      const out: Record<string, string> = {};
      for (let i = 0; i < trainingIds.length; i += 200) {
        const { data, error } = await (supabase as any).rpc("timeslip_trained_names", { p_ids: trainingIds.slice(i, i + 200) });
        if (error) throw error;
        (data || []).forEach((r: any) => { out[r.timeslip_id] = r.trained_name; });
      }
      return out;
    },
  });
  const { data: trainers } = useQuery({
    queryKey: ["timeslips", "trainers", from, to],
    enabled: isAdmin && !!from,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("timeslips").select(TRAINER_SELECT)
        .eq("is_training", true).gte("date", from).lte("date", to).limit(1000);
      if (error) throw error;
      const out: Record<string, TrainerSlip> = {};
      (data || []).forEach((r: any) => { if (r.training_source_timeslip_id) out[r.training_source_timeslip_id] = toTrainerSlip(r); });
      return out;
    },
  });
  return { trainedNames: trainedNames || {}, trainers: trainers || {} };
}

/** Active drivers who can be picked as a trainer. */
export function useTrainerOptions(enabled = true) {
  return useQuery({
    queryKey: ["trainer-options"],
    enabled,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("id, name, email")
        .eq("role", "driver").or("is_active.is.null,is_active.eq.true").order("name");
      if (error) throw error;
      return (data || []) as DriverOption[];
    },
  });
}

interface PickerProps { value: string | null; onChange: (id: string) => void; excludeId?: string | null; id?: string }
export const TrainerPicker: React.FC<PickerProps> = ({ value, onChange, excludeId, id }) => {
  const { data: drivers } = useTrainerOptions();
  return (
    <Select value={value ?? undefined} onValueChange={onChange}>
      <SelectTrigger id={id} aria-label="Trainer"><SelectValue placeholder="Choose the trainer" /></SelectTrigger>
      <SelectContent>
        {(drivers || []).filter((d) => d.id !== excludeId).map((d) => (
          <SelectItem key={d.id} value={d.id}>{d.name || d.email || "Unknown"}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
};

interface ControlProps {
  timeslip: Timeslip;
  /** Called after the trainer's figures were replaced, so an open form does not save stale values. */
  onChanged?: () => void;
}

/** Training section of the Edit Timeslip window. Saves on its own, separately from the form. */
export const TrainingRunControl: React.FC<ControlProps> = ({ timeslip, onChanged }) => {
  const qc = useQueryClient();
  const isTrainerSlip = !!timeslip.is_training;
  const [on, setOn] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);

  const { data: trainer } = useQuery({
    queryKey: ["timeslips", "trainer-of", timeslip.id],
    enabled: !isTrainerSlip,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("timeslips").select(TRAINER_SELECT)
        .eq("training_source_timeslip_id", timeslip.id).maybeSingle();
      if (error) throw error;
      return data ? toTrainerSlip(data) : null;
    },
  });
  const { data: trainedName } = useQuery({
    queryKey: ["timeslips", "trained-names", timeslip.id],
    enabled: isTrainerSlip,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("timeslip_trained_names", { p_ids: [timeslip.id] });
      if (error) throw error;
      return (data?.[0]?.trained_name as string) || "a driver";
    },
  });

  const save = useMutation({
    mutationFn: ({ sourceId, trainerId }: { sourceId: string; trainerId: string | null }) => setTimeslipTraining(sourceId, trainerId),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["timeslips"] });
      qc.invalidateQueries({ queryKey: ["payroll"] });
      if (r.removed) { toast.success("Driver training removed"); setOn(false); setPicked(null); }
      else if (r.unchanged) toast.info("The trainer's timeslip is already approved, so it was left as it is");
      else toast.success(r.created ? "Trainer's timeslip created, ready to approve" : "Trainer's timeslip updated from the driver's");
      if (isTrainerSlip && r.refreshed) onChanged?.();
    },
    onError: (e: any) => toast.error(e.message || "The driver training could not be saved"),
  });

  if (isTrainerSlip) {
    const sourceId = timeslip.training_source_timeslip_id;
    return (
      <div className="space-y-2 rounded-lg border p-3">
        <p className="flex items-center gap-2 text-sm font-medium">
          <GraduationCap className="h-4 w-4" /> Driver training with {trainedName || "…"}
        </p>
        <p className="text-xs text-muted-foreground">
          This is the trainer's timeslip. It is paid the same as the driver's timeslip, without van allowance.
        </p>
        {sourceId && timeslip.status !== "approved" && (
          <Button type="button" variant="outline" size="sm" disabled={save.isPending}
            onClick={() => save.mutate({ sourceId, trainerId: timeslip.driver_id })}>
            <RefreshCw className="mr-1 h-3.5 w-3.5" /> Copy from driver's timeslip
          </Button>
        )}
      </div>
    );
  }

  const active = on || !!trainer;
  const chosen = picked ?? trainer?.trainerId ?? null;
  return (
    <div className="space-y-3 rounded-lg border p-3">
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor="training-run" className="flex items-center gap-2">
          <GraduationCap className="h-4 w-4" /> Driver training
        </Label>
        <Switch id="training-run" checked={active} disabled={save.isPending}
          onCheckedChange={(v) => {
            if (v) setOn(true);
            else if (trainer) save.mutate({ sourceId: timeslip.id, trainerId: null });
            else { setOn(false); setPicked(null); }
          }} />
      </div>
      {active && (
        <>
          <div className="space-y-1">
            <Label htmlFor="training-trainer">Trainer</Label>
            <TrainerPicker id="training-trainer" value={chosen} onChange={setPicked} excludeId={timeslip.driver_id} />
          </div>
          {trainer && (
            <p className="text-xs text-muted-foreground">
              {trainer.trainerName} has a driver training timeslip for this day ({trainer.status}{trainer.billed ? ", billed" : ""}).
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            The trainer gets their own timeslip for this day, paid the same as this one without van allowance. It copies the
            figures already saved here, so save any changes to this timeslip first. Only the trainer's timeslip shows the training mark.
          </p>
          <Button type="button" variant="outline" size="sm" disabled={!chosen || save.isPending}
            onClick={() => chosen && save.mutate({ sourceId: timeslip.id, trainerId: chosen })}>
            {!trainer ? "Create trainer's timeslip" : chosen !== trainer.trainerId ? "Change trainer" : "Copy figures to trainer's timeslip"}
          </Button>
        </>
      )}
    </div>
  );
};
