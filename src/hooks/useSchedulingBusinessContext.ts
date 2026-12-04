import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { BusinessSite } from "@/lib/businessJobs";

/** Business accounts (name plus own postcode/contact) and deliveries held for an unpaid buyer repair invoice (admins and route planners only). */
export function useSchedulingBusinessContext() {
  const query = useQuery({
    queryKey: ["scheduling-business-context"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("scheduling_business_context" as any);
      if (error) throw error;
      return (data || {}) as { businesses?: ({ id: string } & BusinessSite)[]; held_order_ids?: string[] };
    },
    staleTime: 5 * 60 * 1000,
  });
  const businesses = useMemo(
    () => new Map<string, BusinessSite>((query.data?.businesses || []).map((b) => [b.id, b])),
    [query.data],
  );
  const heldOrderIds = useMemo(() => new Set(query.data?.held_order_ids || []), [query.data]);
  return { businesses, heldOrderIds, isLoading: query.isLoading, isError: query.isError };
}
