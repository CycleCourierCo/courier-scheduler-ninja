import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/** Business account names and deliveries held for an unpaid buyer repair invoice (admins and route planners only). */
export function useSchedulingBusinessContext() {
  const query = useQuery({
    queryKey: ["scheduling-business-context"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("scheduling_business_context" as any);
      if (error) throw error;
      return (data || {}) as { businesses?: { id: string; name: string }[]; held_order_ids?: string[] };
    },
    staleTime: 5 * 60 * 1000,
  });
  const businessNames = useMemo(
    () => new Map((query.data?.businesses || []).map((b) => [b.id, b.name])),
    [query.data],
  );
  const heldOrderIds = useMemo(() => new Set(query.data?.held_order_ids || []), [query.data]);
  return { businessNames, heldOrderIds, isLoading: query.isLoading, isError: query.isError };
}
