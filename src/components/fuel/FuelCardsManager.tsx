import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CreditCard, History, Loader2, Pencil, Plus, Trash2, Trophy } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { notify } from "@/lib/notify";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DAY_NAMES, currentWeek, formatDay, formatWeek, nextWeek, priceForWeek, type WeekRange } from "@/lib/fuelCardWeek";
import { FUEL_CARDS_KEY, FUEL_CARD_PRICES_KEY, useFuelCardPricing, type FuelCardRow, type WeeklyPriceRow } from "./useFuelCardPricing";
import { FUEL_REMINDER_SETTINGS_KEY } from "./FuelPriceReminderBanner";

const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const validPrice = (v: string) => { const n = parseFloat(v); return !isNaN(n) && n > 0 && n <= 1000 ? n : null; };
const splitList = (v: string) => v.split(/[,\n;]+/).map((s) => s.trim()).filter(Boolean);

const DaySelect = ({ id, value, onChange }: { id: string; value: number; onChange: (v: number) => void }) => (
  <Select value={String(value)} onValueChange={(v) => onChange(Number(v))}>
    <SelectTrigger id={id} className="w-full"><SelectValue /></SelectTrigger>
    <SelectContent>
      {DAY_ORDER.map((d) => <SelectItem key={d} value={String(d)}>{DAY_NAMES[d]}</SelectItem>)}
    </SelectContent>
  </Select>
);

interface WeekEntryProps {
  card: FuelCardRow; label: string; week: WeekRange; row: WeeklyPriceRow | null;
  saving: boolean; onSave: (price: number) => void;
}
const WeekPriceEntry = ({ card, label, week, row, saving, onSave }: WeekEntryProps) => {
  const [value, setValue] = useState(row ? String(row.price_per_litre) : "");
  useEffect(() => { setValue(row ? String(row.price_per_litre) : ""); }, [row?.id, row?.price_per_litre]);
  const inputId = `price-${card.id}-${week.start}`;
  return (
    <div className="flex-1 min-w-[220px] rounded-md border p-2">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={inputId} className="text-xs font-semibold">{label}</Label>
        {!row && <Badge variant="outline" className="border-status-waiting text-status-waiting">No price yet</Badge>}
      </div>
      <p className="text-xs text-muted-foreground mb-1">{formatWeek(week)}</p>
      <div className="flex gap-2">
        <Input id={inputId} type="number" step="0.01" inputMode="decimal" placeholder="Pence per litre" value={value} onChange={(e) => setValue(e.target.value)} />
        <Button
          size="sm"
          variant={row ? "outline" : "default"}
          disabled={saving}
          onClick={() => {
            const price = validPrice(value);
            if (price === null) { toast.error("Enter a valid price in pence per litre"); return; }
            onSave(price);
          }}
        >
          {row ? "Update" : "Save"}
        </Button>
      </div>
    </div>
  );
};

const FuelCardsManager = () => {
  const { userProfile } = useAuth();
  const queryClient = useQueryClient();
  const { hash } = useLocation();
  const sectionRef = useRef<HTMLDivElement>(null);
  const { today, cards, prices, liveCards, isLoading, isError } = useFuelCardPricing();

  const [newCard, setNewCard] = useState({ name: "", price: "", weekly: true, start: 1, end: 0 });
  const [edit, setEdit] = useState<{ id: string; name: string; price: string; weekly: boolean; start: number; end: number } | null>(null);
  const [historyFor, setHistoryFor] = useState<string | null>(null);

  useEffect(() => {
    if (hash === "#fuel-cards") sectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [hash, isLoading]);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: FUEL_CARDS_KEY });
    queryClient.invalidateQueries({ queryKey: FUEL_CARD_PRICES_KEY });
  };

  const enteredByIds = [...new Set(prices.map((p) => p.entered_by).filter(Boolean))] as string[];
  const { data: names = {} } = useQuery({
    queryKey: ["fuel-card-price-names", enteredByIds.slice().sort().join(",")],
    enabled: enteredByIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("id, name").in("id", enteredByIds);
      if (error) throw error;
      return Object.fromEntries((data || []).map((p: any) => [p.id, p.name])) as Record<string, string>;
    },
  });

  const savePrice = useMutation({
    mutationFn: async ({ card, week, price }: { card: FuelCardRow; week: WeekRange; price: number }) => {
      // An entry already in this week (even under an older start day) is corrected, never duplicated.
      const existing = priceForWeek(prices, card.id, week.start);
      const values = { week_start: week.start, week_end: week.end, price_per_litre: price, entered_by: userProfile?.id };
      const { error } = existing
        ? await supabase.from("fuel_card_weekly_prices" as any).update(values as any).eq("id", existing.id)
        : await supabase.from("fuel_card_weekly_prices" as any).insert({ card_id: card.id, ...values } as any);
      if (error) throw error;
    },
    onSuccess: () => { refresh(); toast.success("Price saved"); },
    onError: () => toast.error("Failed to save the price"),
  });

  const addCard = useMutation({
    mutationFn: async () => {
      const price = validPrice(newCard.price)!;
      const days = { week_start_dow: newCard.start, week_end_dow: newCard.end };
      const { data, error } = await supabase.from("fuel_cards" as any)
        .insert({ card_name: newCard.name.trim(), price_per_litre: price, needs_weekly_price: newCard.weekly, ...days, updated_by: userProfile?.id } as any)
        .select("id").single();
      if (error) throw error;
      if (newCard.weekly) {
        const week = currentWeek(today, days);
        const { error: priceError } = await supabase.from("fuel_card_weekly_prices" as any)
          .insert({ card_id: (data as any).id, week_start: week.start, week_end: week.end, price_per_litre: price, entered_by: userProfile?.id } as any);
        if (priceError) throw priceError;
      }
    },
    onSuccess: () => { refresh(); setNewCard({ name: "", price: "", weekly: true, start: 1, end: 0 }); toast.success("Fuel card added"); },
    onError: () => { refresh(); toast.error("Failed to add fuel card"); },
  });

  const updateCard = useMutation({
    mutationFn: async ({ id, updates }: { id: string; updates: Record<string, unknown> }) => {
      const { error } = await supabase.from("fuel_cards" as any).update({ ...updates, updated_by: userProfile?.id } as any).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { refresh(); setEdit(null); },
    onError: () => toast.error("Failed to update fuel card"),
  });

  const deleteCard = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("fuel_cards" as any).delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { refresh(); toast.success("Fuel card deleted"); },
    onError: () => toast.error("Failed to delete fuel card"),
  });

  // Reminder settings
  const { data: settings } = useQuery({
    queryKey: FUEL_REMINDER_SETTINGS_KEY,
    queryFn: async () => {
      const { data, error } = await supabase.from("fuel_price_reminder_settings" as any).select("*").eq("id", 1).maybeSingle();
      if (error) throw error;
      return data as any;
    },
  });
  const [reminder, setReminder] = useState({ dow: 5, emails: "", numbers: "" });
  useEffect(() => {
    if (settings) setReminder({ dow: settings.reminder_dow, emails: (settings.extra_emails || []).join(", "), numbers: (settings.whatsapp_numbers || []).join(", ") });
  }, [settings]);
  const saveSettings = useMutation({
    mutationFn: async () => {
      const emails = splitList(reminder.emails);
      const numbers = splitList(reminder.numbers);
      if (emails.some((e) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))) throw new Error("One of the email addresses is not valid");
      if (numbers.some((n) => n.replace(/\D/g, "").length < 8)) throw new Error("One of the WhatsApp numbers is not valid");
      const { error } = await supabase.from("fuel_price_reminder_settings" as any)
        .update({ reminder_dow: reminder.dow, extra_emails: emails, whatsapp_numbers: numbers, updated_by: userProfile?.id } as any).eq("id", 1);
      if (error) throw new Error("Failed to save reminder settings");
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: FUEL_REMINDER_SETTINGS_KEY }); toast.success("Reminder settings saved"); },
    onError: (e: Error) => toast.error(e.message),
  });

  const cheapest = liveCards[0];
  const awaiting = cards.filter((c) => c.is_active && !liveCards.some((l) => l.id === c.id));

  return (
    <Card id="fuel-cards" ref={sectionRef} className="mb-6 border-primary/20 scroll-mt-24">
      <CardHeader className="pb-3">
        <CardTitle className="text-lg flex items-center gap-2">
          <CreditCard className="h-5 w-5" />
          Fuel Cards
        </CardTitle>
        <CardDescription>Weekly prices (pence per litre) for each card, so you can see which one to use</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading && <p className="text-sm text-muted-foreground flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />Loading fuel cards…</p>}
        {isError && <p className="text-sm text-destructive">Fuel cards could not be loaded. Refresh the page to try again.</p>}

        {/* Which card to use */}
        {(liveCards.length > 0 || awaiting.length > 0) && (
          <div className="rounded-lg border bg-muted/40 p-3">
            <p className="text-sm font-semibold mb-2">Use this week</p>
            <ol className="space-y-1">
              {liveCards.map((c, i) => (
                <li key={c.id} className="flex items-center justify-between gap-3 text-sm">
                  <span className="flex items-center gap-2">
                    {i === 0 ? <Trophy className="h-4 w-4 text-status-done" /> : <span className="w-4 text-center text-muted-foreground">{i + 1}</span>}
                    <span className={i === 0 ? "font-semibold" : ""}>{c.card_name}</span>
                    {i === 0 && liveCards.length > 1 && <Badge className="bg-status-done text-primary-foreground">Cheapest</Badge>}
                  </span>
                  <span className="tabular-nums">
                    <span className="font-semibold">{c.price_per_litre}p</span>
                    {i > 0 && <span className="text-muted-foreground"> (+{(c.price_per_litre - cheapest.price_per_litre).toFixed(2)}p)</span>}
                  </span>
                </li>
              ))}
              {awaiting.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
                  <span className="flex items-center gap-2"><span className="w-4 text-center">–</span>{c.card_name}</span>
                  <span className="text-status-waiting font-medium">No price yet</span>
                </li>
              ))}
            </ol>
          </div>
        )}

        {/* Cards */}
        {cards.length > 0 && (
          <div className="space-y-2">
            {cards.map((card) => {
              const thisWeek = currentWeek(today, card);
              const upcoming = nextWeek(today, card);
              const history = prices.filter((p) => p.card_id === card.id).slice(0, 10);
              return (
                <div key={card.id} className="rounded-lg border bg-card p-3 space-y-3">
                  {edit?.id === card.id ? (
                    <div className="space-y-3">
                      <div className="flex flex-wrap gap-2">
                        <div className="flex-1 min-w-[180px]">
                          <Label htmlFor={`edit-name-${card.id}`} className="text-xs">Card name</Label>
                          <Input id={`edit-name-${card.id}`} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
                        </div>
                        {!edit.weekly && (
                          <div className="w-32">
                            <Label htmlFor={`edit-price-${card.id}`} className="text-xs">Price (ppl)</Label>
                            <Input id={`edit-price-${card.id}`} type="number" step="0.01" value={edit.price} onChange={(e) => setEdit({ ...edit, price: e.target.value })} />
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <Switch id={`edit-weekly-${card.id}`} checked={edit.weekly} onCheckedChange={(weekly) => setEdit({ ...edit, weekly })} />
                        <Label htmlFor={`edit-weekly-${card.id}`} className="text-sm">Needs a weekly price</Label>
                      </div>
                      {edit.weekly && (
                        <div className="flex flex-wrap gap-2">
                          <div className="flex-1 min-w-[140px]">
                            <Label htmlFor={`edit-start-${card.id}`} className="text-xs">Week starts</Label>
                            <DaySelect id={`edit-start-${card.id}`} value={edit.start} onChange={(start) => setEdit({ ...edit, start })} />
                          </div>
                          <div className="flex-1 min-w-[140px]">
                            <Label htmlFor={`edit-end-${card.id}`} className="text-xs">Week ends</Label>
                            <DaySelect id={`edit-end-${card.id}`} value={edit.end} onChange={(end) => setEdit({ ...edit, end })} />
                          </div>
                        </div>
                      )}
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          disabled={updateCard.isPending}
                          onClick={() => {
                            const price = edit.weekly ? null : validPrice(edit.price);
                            if (!edit.name.trim() || (!edit.weekly && price === null)) { toast.error("Enter a valid name and price"); return; }
                            updateCard.mutate({
                              id: card.id,
                              updates: {
                                card_name: edit.name.trim(), needs_weekly_price: edit.weekly,
                                week_start_dow: edit.start, week_end_dow: edit.end,
                                ...(price !== null ? { price_per_litre: price } : {}),
                              },
                            }, { onSuccess: () => toast.success("Fuel card updated") });
                          }}
                        >
                          Save
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setEdit(null)}>Cancel</Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center gap-3">
                        <div className="flex-1 min-w-0">
                          <span className="font-medium text-sm">{card.card_name}</span>
                          <p className="text-xs text-muted-foreground">
                            {card.needs_weekly_price
                              ? `Weekly price · ${DAY_NAMES[card.week_start_dow]} to ${DAY_NAMES[card.week_end_dow]}`
                              : `Fixed price · ${Number(card.price_per_litre)}p per litre`}
                            {!card.is_active && " · switched off"}
                          </p>
                        </div>
                        <Switch
                          aria-label={`${card.card_name} in use`}
                          checked={card.is_active}
                          onCheckedChange={(is_active) => updateCard.mutate({ id: card.id, updates: { is_active } })}
                        />
                        {card.needs_weekly_price && (
                          <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={`Price history for ${card.card_name}`}
                            onClick={() => setHistoryFor(historyFor === card.id ? null : card.id)}>
                            <History className="h-4 w-4" />
                          </Button>
                        )}
                        <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={`Edit ${card.card_name}`}
                          onClick={() => setEdit({ id: card.id, name: card.card_name, price: String(card.price_per_litre), weekly: card.needs_weekly_price, start: card.week_start_dow, end: card.week_end_dow })}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button size="icon" variant="ghost" className="h-8 w-8 text-destructive" aria-label={`Delete ${card.card_name}`}
                          onClick={() => notify.confirm({
                            title: `Delete "${card.card_name}"?`,
                            confirmLabel: "Delete",
                            destructive: true,
                            onConfirm: () => deleteCard.mutate(card.id),
                          })}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                      {card.needs_weekly_price && card.is_active && (
                        <div className="flex flex-wrap gap-2">
                          <WeekPriceEntry card={card} label="This week" week={thisWeek} row={priceForWeek(prices, card.id, thisWeek.start, today)}
                            saving={savePrice.isPending} onSave={(price) => savePrice.mutate({ card, week: thisWeek, price })} />
                          <WeekPriceEntry card={card} label="Next week" week={upcoming} row={priceForWeek(prices, card.id, upcoming.start)}
                            saving={savePrice.isPending} onSave={(price) => savePrice.mutate({ card, week: upcoming, price })} />
                        </div>
                      )}
                      {historyFor === card.id && (
                        <div className="rounded-md border p-2">
                          <p className="text-xs font-semibold mb-1">Price history</p>
                          {history.length === 0 ? <p className="text-xs text-muted-foreground">No prices entered yet.</p> : (
                            <ul className="space-y-1">
                              {history.map((p) => (
                                <li key={p.id} className="flex flex-wrap justify-between gap-x-4 text-xs">
                                  <span>{formatWeek({ start: p.week_start, end: p.week_end })}</span>
                                  <span className="text-muted-foreground">
                                    <span className="font-semibold text-foreground">{Number(p.price_per_litre)}p</span>
                                    {" · "}{(p.entered_by && names[p.entered_by]) || "Unknown"}{" · "}{formatDay(p.updated_at.slice(0, 10))}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Add a card */}
        <div className="space-y-2 pt-3 border-t">
          <p className="text-sm font-semibold">Add a fuel card</p>
          <div className="flex flex-wrap gap-2 items-end">
            <div className="flex-1 min-w-[180px]">
              <Label htmlFor="newCardName" className="text-xs">Card name</Label>
              <Input id="newCardName" placeholder="e.g. Shell Fuel Card" value={newCard.name} onChange={(e) => setNewCard({ ...newCard, name: e.target.value })} />
            </div>
            <div className="w-36">
              <Label htmlFor="newCardPrice" className="text-xs">{newCard.weekly ? "This week's price (ppl)" : "Price (ppl)"}</Label>
              <Input id="newCardPrice" type="number" step="0.01" placeholder="139.9" value={newCard.price} onChange={(e) => setNewCard({ ...newCard, price: e.target.value })} />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Switch id="newCardWeekly" checked={newCard.weekly} onCheckedChange={(weekly) => setNewCard({ ...newCard, weekly })} />
            <Label htmlFor="newCardWeekly" className="text-sm">Needs a weekly price</Label>
          </div>
          {newCard.weekly && (
            <div className="flex flex-wrap gap-2">
              <div className="flex-1 min-w-[140px]">
                <Label htmlFor="newCardStart" className="text-xs">Week starts</Label>
                <DaySelect id="newCardStart" value={newCard.start} onChange={(start) => setNewCard({ ...newCard, start })} />
              </div>
              <div className="flex-1 min-w-[140px]">
                <Label htmlFor="newCardEnd" className="text-xs">Week ends</Label>
                <DaySelect id="newCardEnd" value={newCard.end} onChange={(end) => setNewCard({ ...newCard, end })} />
              </div>
            </div>
          )}
          <Button
            size="sm"
            disabled={addCard.isPending}
            onClick={() => {
              if (!newCard.name.trim() || validPrice(newCard.price) === null) { toast.error("Enter a valid name and price"); return; }
              addCard.mutate();
            }}
          >
            <Plus className="h-4 w-4 mr-1" />Add card
          </Button>
        </div>

        {/* Reminders */}
        <div className="space-y-2 pt-3 border-t">
          <p className="text-sm font-semibold">Price reminders</p>
          <p className="text-xs text-muted-foreground">
            On the reminder day at 9am, admins are emailed about cards still missing a price for the coming week, and a banner shows until every price is in. A second reminder goes out if a card's week starts without a price.
          </p>
          <div className="flex flex-wrap gap-2">
            <div className="w-44">
              <Label htmlFor="reminderDay" className="text-xs">Reminder day</Label>
              <DaySelect id="reminderDay" value={reminder.dow} onChange={(dow) => setReminder({ ...reminder, dow })} />
            </div>
            <div className="flex-1 min-w-[200px]">
              <Label htmlFor="reminderEmails" className="text-xs">Extra email addresses</Label>
              <Input id="reminderEmails" placeholder="name@example.com, another@example.com" value={reminder.emails} onChange={(e) => setReminder({ ...reminder, emails: e.target.value })} />
            </div>
            <div className="flex-1 min-w-[200px]">
              <Label htmlFor="reminderNumbers" className="text-xs">WhatsApp numbers</Label>
              <Input id="reminderNumbers" placeholder="07123 456789, 07987 654321" value={reminder.numbers} onChange={(e) => setReminder({ ...reminder, numbers: e.target.value })} />
            </div>
          </div>
          <Button size="sm" variant="outline" disabled={saveSettings.isPending || !settings} onClick={() => saveSettings.mutate()}>Save reminder settings</Button>
        </div>
      </CardContent>
    </Card>
  );
};
export default FuelCardsManager;
