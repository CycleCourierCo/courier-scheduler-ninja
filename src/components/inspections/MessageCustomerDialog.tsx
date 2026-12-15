import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { Loader2, Send, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { CardListSkeleton, TableError } from "@/components/ui/table-states";
import { cn } from "@/lib/utils";
import { notify } from "@/lib/notify";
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
export interface QuickReply { label: string; text: string }

const firstName = (name: string | null | undefined) => (name || "").trim().split(/\s+/)[0] || "there";

/** Ready-made openers staff can edit before sending. Nothing is sent until Send is pressed. */
export function workshopQuickReplies(args: { bike: string; approvalLink?: string | null; frameSize?: string | null }): (name: string) => QuickReply[] {
  return (name) => {
    const hi = `Hi ${firstName(name)},`;
    return [
      ...(args.approvalLink ? [{ label: "Send approval link", text: `${hi} we've inspected your ${args.bike}. You can see what we found and approve the work here: ${args.approvalLink}` }] : []),
      { label: "Bike ready", text: `${hi} the work on your ${args.bike} is finished and it's ready to go.` },
      { label: "Confirm frame size", text: args.frameSize
        ? `${hi} we measured your ${args.bike} as size ${args.frameSize}. Can you confirm that's right?`
        : `${hi} can you confirm the frame size of your ${args.bike}?` },
      { label: "Parts delayed", text: `${hi} a part for your ${args.bike} is taking longer to arrive than we expected. We'll message you as soon as it's here.` },
    ];
  };
}

const dayKey = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));
const timeOf = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

export default function MessageCustomerDialog({
  open, onOpenChange, inspectionId, orderId, bikeLabel, recipients, quickReplies,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  inspectionId?: string | null;
  orderId?: string | null;
  bikeLabel: string;
  recipients: MessageRecipientOption[];
  /** Openers offered above the message box, built for the chosen person's name. */
  quickReplies?: (name: string) => QuickReply[];
}) {
  const queryClient = useQueryClient();
  const [kind, setKind] = useState<RecipientKind | null>(null);
  const [text, setText] = useState("");
  const [emailOnly, setEmailOnly] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const chosen = recipients.find((r) => r.kind === kind) ?? recipients[0] ?? null;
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
  const allMessages = history.data ?? [];
  const countFor = (k: RecipientKind) => allMessages.filter((m) => m.recipient_kind === k).length;
  // Oldest first, like a chat; one person's conversation at a time.
  const thread = useMemo(
    () => (history.data ?? []).filter((r) => !chosen || recipients.length < 2 || r.recipient_kind === chosen.kind).slice().reverse(),
    [history.data, chosen, recipients.length],
  );
  const threadEnd = useRef<HTMLDivElement>(null);
  useEffect(() => { if (open) threadEnd.current?.scrollIntoView({ block: "end" }); }, [open, thread.length, chosen?.kind]);
  const replies = chosen && quickReplies ? quickReplies(chosen.name) : [];
  const fallbackNote = !chosen ? ""
    : noWay ? (emailOnly ? "No email address on file" : "No mobile or email on file")
    : emailOnly ? "Goes by email"
    : plan === null || plan.includes("email") ? "Falls back to email" : plan[0] === "email" ? "No mobile on file, goes by email" : "No email on file as a backup";

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!send.isPending) onOpenChange(o); }}>
      <DialogContent className="flex h-[100dvh] max-h-[100dvh] w-full max-w-none flex-col gap-0 rounded-none p-0 sm:h-[min(46rem,92dvh)] sm:max-w-xl sm:rounded-xl [&>button]:hidden">
        <DialogHeader className="flex-row items-start gap-3 space-y-0 border-b px-4 py-3 text-left">
          <div className="min-w-0 flex-1">
            <DialogTitle className="text-xl">Message</DialogTitle>
            <DialogDescription className="break-words">{bikeLabel}</DialogDescription>
          </div>
          <Button variant="ghost" className="h-11 w-11 shrink-0 p-0" aria-label="Close" onClick={() => onOpenChange(false)} disabled={send.isPending}><X className="h-5 w-5" /></Button>
        </DialogHeader>

        {recipients.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">There is nobody on this booking to message.</p>
        ) : (
          <>
            {recipients.length > 1 && (
              <div className="px-4 pt-3">
                <div role="tablist" aria-label="Who to message" className="grid gap-1 rounded-xl bg-muted p-1" style={{ gridTemplateColumns: `repeat(${recipients.length}, minmax(0, 1fr))` }}>
                  {recipients.map((r) => {
                    const active = chosen?.kind === r.kind;
                    return (
                      <button key={r.kind} type="button" role="tab" aria-selected={active}
                        onClick={() => { setKind(r.kind); setProblem(null); }}
                        className={cn("min-h-12 min-w-0 rounded-lg px-3 py-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", active && "bg-card shadow-sm")}>
                        <span className="block truncate text-sm font-semibold">{RECIPIENT_LABELS[r.kind]}</span>
                        <span className="block truncate text-xs text-muted-foreground">{r.name || "No name"} · {countFor(r.kind)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <section aria-label={chosen ? `Conversation with ${chosen.name || RECIPIENT_LABELS[chosen.kind]}` : "Conversation"} className="mx-4 mt-3 min-h-24 flex-1 overflow-y-auto rounded-xl bg-muted/50 p-3">
              {history.isPending && history.fetchStatus !== "idle" ? (
                <CardListSkeleton rows={2} label="Loading messages" />
              ) : history.isError ? (
                <TableError message="Couldn't load the messages about this bike." onRetry={() => history.refetch()} retrying={history.isFetching} />
              ) : thread.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">No messages with {chosen?.name || "this person"} yet.</p>
              ) : (
                <ol className="space-y-2">
                  {thread.map((r, i) => {
                    const day = dayKey(r.created_at);
                    const newDay = i === 0 || dayKey(thread[i - 1].created_at) !== day;
                    return (
                      <li key={r.id} className="space-y-2">
                        {newDay && <p className="py-1 text-center text-xs text-muted-foreground">{day}</p>}
                        {r.direction === "in" ? (
                          <div className="mr-10 w-fit max-w-[85%] rounded-xl border bg-card px-3 py-2">
                            <p className="whitespace-pre-line break-words">{r.body}</p>
                            <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                              <span>{timeOf(r.created_at)}</span>
                              {!r.read_at && <span className="rounded-sm bg-primary px-1.5 py-0.5 text-primary-foreground">New</span>}
                            </p>
                          </div>
                        ) : (
                          <div className={cn("ml-auto w-fit max-w-[85%] rounded-xl px-3 py-2", r.status === "failed" ? "border border-destructive/40 bg-destructive/5" : "bg-secondary")}>
                            <p className="whitespace-pre-line break-words">{r.body}</p>
                            <p className={cn("mt-1 text-xs", r.status === "failed" ? "text-destructive" : "text-muted-foreground")}>
                              {[howSent(r), timeOf(r.created_at), r.sent_by_name].filter(Boolean).join(" · ")}
                            </p>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ol>
              )}
              <div ref={threadEnd} />
            </section>

            {replies.length > 0 && (
              <div className="flex gap-2 overflow-x-auto px-4 pt-3" role="group" aria-label="Quick replies">
                {replies.map((q) => (
                  <button key={q.label} type="button" onClick={() => { setText(q.text.slice(0, WORKSHOP_MESSAGE_MAX)); setProblem(null); }}
                    className="inline-flex min-h-11 shrink-0 items-center rounded-full border bg-card px-4 text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    {q.label}
                  </button>
                ))}
              </div>
            )}

            <div className="m-4 mt-3 rounded-xl border bg-card p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] focus-within:ring-2 focus-within:ring-ring">
              <Textarea
                id="workshop-message-text"
                aria-label="Message"
                rows={3}
                value={text}
                maxLength={WORKSHOP_MESSAGE_MAX}
                onChange={(e) => { setText(e.target.value); setProblem(null); }}
                placeholder={`Write to ${chosen?.name || "the customer"}…`}
                className="resize-none border-0 text-base shadow-none focus-visible:ring-0 focus-visible:ring-offset-0"
              />
              {problem && <p role="alert" className="px-2 pb-1 text-sm text-destructive">{problem}</p>}
              <div className="flex flex-wrap items-center gap-2">
                <Select value={emailOnly ? "email" : "whatsapp"} onValueChange={(v) => { setEmailOnly(v === "email"); setProblem(null); }}>
                  <SelectTrigger className="h-11 w-[8.5rem]" aria-label="Send by"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="whatsapp">WhatsApp</SelectItem>
                    <SelectItem value="email">Email</SelectItem>
                  </SelectContent>
                </Select>
                <p className="ml-auto text-right text-xs text-muted-foreground">{fallbackNote} · <span className="tabular-nums">{text.length}/{WORKSHOP_MESSAGE_MAX}</span></p>
                <Button className="h-11" disabled={!!textError || noWay || send.isPending} aria-busy={send.isPending} onClick={() => send.mutate()}>
                  {send.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                  {send.isPending ? "Sending…" : "Send"}
                </Button>
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
