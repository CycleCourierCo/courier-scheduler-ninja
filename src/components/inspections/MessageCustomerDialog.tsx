import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { CornerDownLeft, Loader2, Mail, MessageCircle, Send } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CardListSkeleton, TableError } from "@/components/ui/table-states";
import { cn } from "@/lib/utils";
import { notify } from "@/lib/notify";
import { formatWorkshopDateTime } from "@/lib/workshopDates";
import {
  RECIPIENT_LABELS, WORKSHOP_MESSAGE_MAX, channelPlan, outcomeText, workshopMessageError,
  type MessageChannel, type RecipientKind,
} from "@/lib/workshopMessage";

export interface MessageRecipientOption {
  kind: RecipientKind;
  name: string;
  /** Known from the booking; the booking account's details are only checked when sending. */
  phone?: string | null;
  email?: string | null;
  detailsKnown: boolean;
}

interface Row {
  id: string;
  recipient_kind: RecipientKind;
  recipient_name: string | null;
  body: string;
  channel: MessageChannel;
  status: "sent" | "failed";
  fallback_reason: string | null;
  sent_by_name: string | null;
  created_at: string;
  direction: "out" | "in";
  read_at: string | null;
}

/** Bikes with a customer reply nobody in the workshop has opened yet. */
export const UNREAD_WORKSHOP_REPLIES_KEY = ["workshop-unread-replies"];

const howSent = (r: Row): string => {
  if (r.status === "failed") return "Not sent";
  if (r.channel === "whatsapp") return "WhatsApp";
  if (r.fallback_reason === "no_number") return "Email (no mobile number)";
  if (r.fallback_reason) return "Email (WhatsApp couldn't reach the number)";
  return "Email";
};

/** Staff message a customer about a bike in the workshop: WhatsApp first, email when WhatsApp can't be used. */
export default function MessageCustomerDialog({
  open, onOpenChange, inspectionId, orderId, bikeLabel, recipients,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  inspectionId?: string | null;
  orderId?: string | null;
  bikeLabel: string;
  recipients: MessageRecipientOption[];
}) {
  const queryClient = useQueryClient();
  const [kind, setKind] = useState<RecipientKind | null>(null);
  const [historyKind, setHistoryKind] = useState<RecipientKind | "all" | null>(null);
  const [text, setText] = useState("");
  const [emailOnly, setEmailOnly] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const chosen = recipients.find((r) => r.kind === kind) ?? recipients[0] ?? null;
  const activeHistoryKind = historyKind === "all"
    ? "all"
    : recipients.some((r) => r.kind === historyKind) ? historyKind : chosen?.kind ?? "all";
  const plan = chosen?.detailsKnown ? channelPlan(chosen, emailOnly) : null;
  const key = ["workshop-messages", inspectionId ?? null, orderId ?? null];

  const history = useQuery({
    queryKey: key,
    enabled: open && !!(inspectionId || orderId),
    queryFn: async () => {
      let q = supabase.from("workshop_messages" as any)
        .select("id, recipient_kind, recipient_name, body, channel, status, fallback_reason, sent_by_name, created_at, direction, read_at")
        .order("created_at", { ascending: false }).limit(50);
      // A booking's messages are kept together even if they were sent before its inspection existed.
      q = orderId ? q.eq("order_id", orderId) : q.eq("inspection_id", inspectionId);
      const { data, error } = await q;
      if (error) throw error;
      return (data || []) as unknown as Row[];
    },
    // Replies arrive while the popup is open.
    refetchInterval: open ? 15_000 : false,
  });

  // Opening the bike's messages counts as reading its replies.
  const unreadIds = (history.data ?? []).filter((r) => r.direction === "in" && !r.read_at).map((r) => r.id).join(",");
  useEffect(() => {
    if (!open || !unreadIds) return;
    supabase.functions.invoke("workshop-message", {
      body: { action: "markRead", ...(orderId ? { orderId } : { inspectionId }) },
    }).then(({ error }) => {
      if (!error) queryClient.invalidateQueries({ queryKey: UNREAD_WORKSHOP_REPLIES_KEY });
    });
  }, [open, unreadIds, orderId, inspectionId, queryClient]);

  const send = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke("workshop-message", {
        body: { ...(inspectionId ? { inspectionId } : { orderId }), recipient: chosen!.kind, message: text.trim(), emailOnly },
      });
      if (error) {
        let msg = "The message couldn't be sent. Please try again.";
        if (error instanceof FunctionsHttpError) {
          try { msg = (await error.context.json())?.error || msg; } catch { /* keep default */ }
        }
        throw new Error(msg);
      }
      return data as { ok: boolean; channel?: MessageChannel; reason?: string | null; name?: string; skipped?: string; canFallBack?: boolean };
    },
    onSuccess: (d) => {
      setProblem(null);
      setText("");
      queryClient.invalidateQueries({ queryKey: key });
      if (d.skipped === "test_account") notify.success("Test account — no message was sent");
      else notify.success(outcomeText({ channel: d.channel!, reason: d.reason, name: d.name || chosen?.name }));
    },
    onError: (e: Error) => {
      setProblem(e.message);
      queryClient.invalidateQueries({ queryKey: key });
    },
  });

  const textError = workshopMessageError(text);
  const noWay = plan !== null && plan.length === 0;
  const hint = !chosen ? null
    : plan === null ? "We'll try WhatsApp first and email if that isn't possible."
    : noWay ? (emailOnly ? "There is no email address on file for this person." : "There is no mobile number or email address on file for this person.")
    : plan[0] === "whatsapp" ? (plan.includes("email") ? "Goes by WhatsApp. If the number isn't on WhatsApp, it is emailed instead." : "Goes by WhatsApp. There is no email address on file as a backup.")
    : emailOnly ? "Goes by email." : "No mobile number on file, so this goes by email.";
  const allMessages = history.data ?? [];
  const visibleMessages = activeHistoryKind === "all"
    ? allMessages
    : allMessages.filter((r) => r.recipient_kind === activeHistoryKind);
  const historyRecipient = activeHistoryKind === "all" ? null : recipients.find((r) => r.kind === activeHistoryKind);

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!send.isPending) onOpenChange(o); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="pr-8">Message customer</DialogTitle>
          <DialogDescription className="break-words">{bikeLabel}</DialogDescription>
        </DialogHeader>

        {recipients.length === 0 ? (
          <p className="text-sm text-muted-foreground">There is nobody on this booking to message.</p>
        ) : (
          <div className="space-y-4">
            {recipients.length > 1 && (
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Send to</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {recipients.map((r) => {
                    const active = chosen?.kind === r.kind;
                    return (
                      <button
                        key={r.kind}
                        type="button"
                        aria-pressed={active}
                        onClick={() => { setKind(r.kind); setHistoryKind(r.kind); setProblem(null); }}
                        className={cn(
                          "min-h-12 rounded-md border px-3 py-2 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          active ? "border-primary bg-primary/10" : "border-border hover:bg-accent",
                        )}
                      >
                        <span className="block font-medium">{RECIPIENT_LABELS[r.kind]}</span>
                        <span className="block break-words text-xs text-muted-foreground">{r.name || "No name on file"}</span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            )}
            {recipients.length === 1 && chosen && (
              <p className="text-sm">
                To <span className="font-medium">{chosen.name || RECIPIENT_LABELS[chosen.kind]}</span>
              </p>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="workshop-message-text">Message</Label>
              <Textarea
                id="workshop-message-text"
                rows={5}
                value={text}
                maxLength={WORKSHOP_MESSAGE_MAX}
                onChange={(e) => { setText(e.target.value); setProblem(null); }}
                placeholder="e.g. Your rear tyre is worn through. Would you like us to replace it?"
              />
              <p className="flex justify-between gap-2 text-xs text-muted-foreground">
                <span>{hint}</span>
                <span className="shrink-0 tabular-nums">{text.length}/{WORKSHOP_MESSAGE_MAX}</span>
              </p>
            </div>

            <div className="flex items-center gap-2">
              <Checkbox id="workshop-message-email-only" checked={emailOnly} onCheckedChange={(v) => { setEmailOnly(v === true); setProblem(null); }} />
              <Label htmlFor="workshop-message-email-only" className="font-normal">Send by email instead of WhatsApp</Label>
            </div>

            {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}

            <Button className="w-full" disabled={!!textError || noWay || send.isPending} aria-busy={send.isPending} onClick={() => send.mutate()}>
              {send.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
              {send.isPending ? "Sending…" : "Send message"}
            </Button>
          </div>
        )}

        <section aria-label="Messages about this bike" className="min-h-24 border-t pt-3">
          <h3 className="mb-1 text-sm font-medium">
            {historyRecipient ? `Conversation with ${historyRecipient.name || RECIPIENT_LABELS[historyRecipient.kind]}` : "Messages about this bike"}
          </h3>
          <p className="mb-3 text-xs text-muted-foreground">
            {activeHistoryKind === "all" ? "Messages to every recipient, newest first." : "Only messages to and from this person, newest first."}
          </p>
          {recipients.length > 1 && (
            <div className="mb-3 grid grid-cols-2 gap-2" aria-label="Filter messages by recipient">
              <button
                type="button"
                aria-pressed={activeHistoryKind === "all"}
                onClick={() => setHistoryKind("all")}
                className={cn(
                  "min-h-10 rounded-md border px-3 py-2 text-left text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  activeHistoryKind === "all" ? "border-primary bg-primary/10" : "border-border hover:bg-accent",
                )}
              >
                All messages <span className="text-muted-foreground">({allMessages.length})</span>
              </button>
              {recipients.map((r) => {
                const active = activeHistoryKind === r.kind;
                const count = allMessages.filter((m) => m.recipient_kind === r.kind).length;
                return (
                  <button
                    key={r.kind}
                    type="button"
                    aria-pressed={active}
                    onClick={() => { setHistoryKind(r.kind); setKind(r.kind); }}
                    className={cn(
                      "min-h-10 rounded-md border px-3 py-2 text-left text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      active ? "border-primary bg-primary/10" : "border-border hover:bg-accent",
                    )}
                  >
                    <span className="block break-words">{RECIPIENT_LABELS[r.kind]} <span className="text-muted-foreground">({count})</span></span>
                    <span className="block break-words font-normal text-muted-foreground">{r.name || "No name on file"}</span>
                  </button>
                );
              })}
            </div>
          )}
          {history.isPending && history.fetchStatus !== "idle" ? (
            <CardListSkeleton rows={2} label="Loading messages" />
          ) : history.isError ? (
            <TableError message="Couldn't load the messages about this bike." onRetry={() => history.refetch()} retrying={history.isFetching} />
          ) : visibleMessages.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {activeHistoryKind === "all" ? "Nothing has been sent yet." : "No messages with this person yet."}
            </p>
          ) : (
            <ul className="space-y-2">
              {visibleMessages.map((r) => r.direction === "in" ? (
                <li key={r.id} className="mr-6 space-y-1 rounded-md border border-primary/40 bg-primary/10 px-3 py-2 text-sm">
                  <p className="flex flex-wrap items-center gap-x-1.5 text-xs font-medium">
                    <CornerDownLeft className="h-3 w-3" aria-hidden />
                    <span>Reply from {r.recipient_name || "the customer"}</span>
                    {!r.read_at && <span className="rounded-sm bg-primary px-1.5 py-0.5 text-primary-foreground">New</span>}
                  </p>
                  <p className="whitespace-pre-line break-words">{r.body}</p>
                  <p className="text-xs text-muted-foreground">WhatsApp · {formatWorkshopDateTime(r.created_at)}</p>
                </li>
              ) : (
                <li key={r.id} className="ml-6 space-y-1 rounded-md border bg-muted/40 px-3 py-2 text-sm">
                  <p className="whitespace-pre-line break-words">{r.body}</p>
                  <p className={cn("flex flex-wrap items-center gap-x-1.5 text-xs", r.status === "failed" ? "text-destructive" : "text-muted-foreground")}>
                    {r.channel === "whatsapp" ? <MessageCircle className="h-3 w-3" aria-hidden /> : <Mail className="h-3 w-3" aria-hidden />}
                    <span>{howSent(r)}</span>
                    <span>· to {r.recipient_name || RECIPIENT_LABELS[r.recipient_kind]}</span>
                    <span>· {formatWorkshopDateTime(r.created_at)}</span>
                    {r.sent_by_name && <span>· {r.sent_by_name}</span>}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </DialogContent>
    </Dialog>
  );
}
