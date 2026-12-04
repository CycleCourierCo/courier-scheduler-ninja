import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Fuel } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { hasRole } from "@/lib/roles";
import { formatWeek, missingWeeks } from "@/lib/fuelCardWeek";
import { useFuelCardPricing } from "./useFuelCardPricing";

export const FUEL_REMINDER_SETTINGS_KEY = ["fuel-price-reminder-settings"];

/** Admin-only reminder that stays until every active weekly card has its price. Worked out from the saved prices, so it clears itself. */
const FuelPriceReminderBanner = () => {
  const { userProfile } = useAuth();
  const isAdmin = hasRole(userProfile, "admin");
  const { today, cards, prices, isLoading, isError } = useFuelCardPricing(isAdmin);
  const { data: settings } = useQuery({
    queryKey: FUEL_REMINDER_SETTINGS_KEY,
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase.from("fuel_price_reminder_settings" as any).select("*").eq("id", 1).maybeSingle();
      if (error) throw error;
      return data as any;
    },
  });

  if (!isAdmin || isLoading || isError || !settings) return null;
  const missing = cards
    .filter((c) => c.is_active && c.needs_weekly_price)
    .flatMap((c) => missingWeeks(today, c, prices, settings.reminder_dow).map((w) => `${c.card_name} (${formatWeek(w)})`));
  if (missing.length === 0) return null;

  return (
    <div role="alert" className="chevron-tape w-full border-b border-l-4 border-l-status-waiting bg-card px-4 py-2 text-sm text-card-foreground">
      <div className="flex flex-wrap items-center justify-center gap-2 text-center">
        <Fuel className="h-4 w-4 shrink-0" />
        <span className="font-semibold">
          Fuel card price{missing.length > 1 ? "s" : ""} needed: {missing.join(", ")}
        </span>
        <Link to="/fuel-finder#fuel-cards" className="font-semibold underline">Enter prices</Link>
      </div>
    </div>
  );
};
export default FuelPriceReminderBanner;
