import { useEffect, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import DoorstepShell from "@/components/design/DoorstepShell";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

interface RatingView {
  found: boolean;
  bike?: string | null;
  tracking_number?: string | null;
  rating?: number | null;
  route?: "public_review" | "inbox" | null;
  commented?: boolean;
  expired?: boolean;
  opted_out?: boolean;
  links?: { trustpilot: string; facebook: string };
}

const call = async (token: string, action: "read" | "rate" | "comment" | "optout", extra: Record<string, unknown> = {}): Promise<RatingView> => {
  const { data, error } = await supabase.functions.invoke("public-delivery-rating", { body: { token, action, ...extra } });
  if (error) throw error;
  return (data ?? { found: false }) as RatingView;
};

const WORDS = ["Poor", "Not great", "OK", "Good", "Excellent"];

export default function DeliveryRating() {
  const { token = "" } = useParams<{ token: string }>();
  const [params, setParams] = useSearchParams();
  const wantsOptOut = params.get("optout") === "1";
  const tapped = /^[1-5]$/.test(params.get("r") ?? "") ? Number(params.get("r")) : null;
  const queryClient = useQueryClient();
  const key = ["delivery-rating", token];
  const [comment, setComment] = useState("");
  const autoSent = useRef(false);

  const { data: view, isLoading, isError, refetch, isRefetching } = useQuery({
    queryKey: key, queryFn: () => call(token, "read"), enabled: !!token, retry: 1,
  });

  const rate = useMutation({
    mutationFn: (rating: number) => call(token, "rate", { rating }),
    onSuccess: (next) => queryClient.setQueryData(key, next),
    onError: () => toast.error("We couldn't save your rating. Please try again."),
  });
  const sendComment = useMutation({
    mutationFn: () => call(token, "comment", { comment: comment.trim() }),
    onSuccess: (next) => queryClient.setQueryData(key, next),
    onError: () => toast.error("We couldn't send your comment. Please try again."),
  });
  const optOut = useMutation({
    mutationFn: () => call(token, "optout"),
    onError: () => toast.error("We couldn't save that. Please try again."),
  });

  // A number tapped in the email or message is saved straight away, once.
  useEffect(() => {
    if (!view?.found || wantsOptOut || !tapped || autoSent.current) return;
    autoSent.current = true;
    if (view.rating == null) rate.mutate(tapped);
    const next = new URLSearchParams(params);
    next.delete("r");
    setParams(next, { replace: true });
  }, [view?.found]); // eslint-disable-line react-hooks/exhaustive-deps

  if (isLoading) {
    return (
      <div className="doorstep-page flex justify-center py-20" role="status" aria-label="Loading">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (isError) {
    return (
      <DoorstepShell title="Rate your delivery">
        <p className="text-muted-foreground">This page didn't load. Check your connection and try again.</p>
        <Button className="w-full" variant="outline" disabled={isRefetching} onClick={() => refetch()}>
          {isRefetching && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Try again
        </Button>
      </DoorstepShell>
    );
  }

  if (!view?.found) {
    return (
      <DoorstepShell title="Link not found">
        <p className="text-muted-foreground">We couldn't find this rating link. Check the link in your message, or contact us at info@cyclecourierco.com.</p>
      </DoorstepShell>
    );
  }

  const reference = view.tracking_number ?? undefined;

  if (wantsOptOut) {
    return (
      <DoorstepShell title="Rating emails" reference={reference}>
        {optOut.data?.opted_out ? (
          <div className="flex items-start gap-2 font-medium text-status-done">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
            <p>Done — we won't send you emails like this again. You'll still get updates about your deliveries.</p>
          </div>
        ) : (
          <>
            <p>Stop receiving rating requests and offers from us? You'll still get updates about your deliveries.</p>
            <Button className="w-full" disabled={optOut.isPending} onClick={() => optOut.mutate()}>
              {optOut.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Stop these emails
            </Button>
          </>
        )}
      </DoorstepShell>
    );
  }

  const rating = rate.isPending ? rate.variables ?? null : view.rating ?? null;
  const locked = !!view.expired;

  return (
    <DoorstepShell title="How was your delivery?" reference={reference}>
      {view.bike && <p className="doorstep-data break-words">{view.bike}</p>}

      {locked && rating == null ? (
        <p className="text-muted-foreground">This rating link has expired. If there's anything you'd like to tell us, email info@cyclecourierco.com.</p>
      ) : (
        <div className="space-y-2">
          <p id="rating-label">{rating == null ? "Tap a number to rate your delivery." : "Your rating"}</p>
          <div role="group" aria-labelledby="rating-label" className="grid grid-cols-5 gap-2">
            {[1, 2, 3, 4, 5].map((n) => (
              <Button
                key={n}
                type="button"
                size="lg"
                variant={rating === n ? "default" : "outline"}
                aria-pressed={rating === n}
                aria-label={`${n} out of 5 — ${WORDS[n - 1]}`}
                disabled={locked || rate.isPending}
                onClick={() => rate.mutate(n)}
                className={cn("h-14 px-0 text-xl font-bold")}
              >
                {rate.isPending && rate.variables === n ? <Loader2 className="h-5 w-5 animate-spin" /> : n}
              </Button>
            ))}
          </div>
          <div className="flex justify-between text-sm text-muted-foreground">
            <span>Poor</span>
            <span>Excellent</span>
          </div>
        </div>
      )}

      {view.rating != null && !rate.isPending && view.route === "public_review" && (
        <div className="space-y-3 border-t pt-5">
          <div className="flex items-start gap-2 font-medium text-status-done">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
            <p>Thank you — we're really glad it went well.</p>
          </div>
          <p>Would you share that in a public review? It helps other cyclists find us and takes about a minute.</p>
          <Button asChild size="lg" className="w-full">
            <a href={view.links?.trustpilot} target="_blank" rel="noopener noreferrer">
              Review us on Trustpilot <ExternalLink className="ml-2 h-4 w-4" />
            </a>
          </Button>
          <Button asChild size="lg" variant="outline" className="w-full">
            <a href={view.links?.facebook} target="_blank" rel="noopener noreferrer">
              Review us on Facebook <ExternalLink className="ml-2 h-4 w-4" />
            </a>
          </Button>
        </div>
      )}

      {view.rating != null && !rate.isPending && view.route === "inbox" && (
        <div className="space-y-3 border-t pt-5">
          {view.commented ? (
            <div className="flex items-start gap-2 font-medium text-status-done">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
              <p>Thank you — your comment has gone to our team and we'll be in touch.</p>
            </div>
          ) : (
            <>
              <p className="font-medium">We're sorry it wasn't better. Our team has been told.</p>
              {!locked && (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="rating-comment">What went wrong? (optional)</Label>
                    <Textarea id="rating-comment" rows={4} maxLength={2000} value={comment} onChange={(e) => setComment(e.target.value)} />
                  </div>
                  <Button className="w-full" size="lg" disabled={!comment.trim() || sendComment.isPending} onClick={() => sendComment.mutate()}>
                    {sendComment.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Send to the team
                  </Button>
                </>
              )}
            </>
          )}
          <p className="text-sm text-muted-foreground">
            You're also welcome to leave a public review on{" "}
            <a className="underline" href={view.links?.trustpilot} target="_blank" rel="noopener noreferrer">Trustpilot</a>.
          </p>
        </div>
      )}
    </DoorstepShell>
  );
}
