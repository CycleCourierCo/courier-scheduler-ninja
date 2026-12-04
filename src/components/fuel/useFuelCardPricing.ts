import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { addDays, currentWeek, londonToday, priceForWeek } from "@/lib/fuelCardWeek";

export interface FuelCardRow {
  id: string;
  card_name: string;
  price_per_litre: number;
  is_active: boolean;
  needs_weekly_price: boolean;
  week_start_dow: number;
  week_end_dow: number;
  updated_at: string;
}
export interface WeeklyPriceRow {
  id: string;
  card_id: string;
  week_start: string;
  week_end: string;
  price_per_litre: number;
  entered_by: string | null;
  updated_at: string;
}
/** A card that can be recommended today, with the price that applies today. */
export interface LiveFuelCard { id: string; card_name: string; price_per_litre: number }

export const FUEL_CARDS_KEY = ["fuel-cards"];
export const FUEL_CARD_PRICES_KEY = ["fuel-card-weekly-prices"];

/** Cards plus their weekly prices. A weekly card with no price for its current week is left out of liveCards, so an old price is never recommended. */
export function useFuelCardPricing(enabled = true) {
  const today = londonToday();
  const cardsQuery = useQuery({
    queryKey: FUEL_CARDS_KEY,
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from("fuel_cards" as any).select("*").order("card_name", { ascending: true });
      if (error) throw error;
      return ((data as any[]) || []) as FuelCardRow[];
    },
  });
  const pricesQuery = useQuery({
    queryKey: [...FUEL_CARD_PRICES_KEY, today],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from("fuel_card_weekly_prices" as any).select("*")
        .gte("week_start", addDays(today, -120)).order("week_start", { ascending: false }).limit(1000);
      if (error) throw error;
      return ((data as any[]) || []) as WeeklyPriceRow[];
    },
  });
  const cards = cardsQuery.data ?? [];
  const prices = pricesQuery.data ?? [];

  const liveCards = useMemo<LiveFuelCard[]>(() => cards.filter((c) => c.is_active).flatMap((c) => {
    if (!c.needs_weekly_price) return [{ id: c.id, card_name: c.card_name, price_per_litre: Number(c.price_per_litre) }];
    const row = priceForWeek(prices, c.id, currentWeek(today, c).start, today);
    return row ? [{ id: c.id, card_name: c.card_name, price_per_litre: Number(row.price_per_litre) }] : [];
  }).sort((a, b) => a.price_per_litre - b.price_per_litre), [cards, prices, today]);

  return { today, cards, prices, liveCards, isLoading: cardsQuery.isLoading || pricesQuery.isLoading, isError: cardsQuery.isError || pricesQuery.isError };
}
