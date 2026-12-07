import { useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, Wrench } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import DoorstepShell from "@/components/design/DoorstepShell";
import { supabase } from "@/integrations/supabase/client";

interface OfferView {
  found: boolean;
  state?: "available" | "accepted" | "unavailable";
  reason?: string;
  bike?: string | null;
  tracking_number?: string | null;
  price?: number;
  invoiced?: boolean;
  opted_out?: boolean;
}

const call = async (token: string, action: "read" | "accept" | "optout"): Promise<OfferView> => {
  const { data, error } = await supabase.functions.invoke("public-inspection-upsell", { body: { token, action } });
  if (error) throw error;
  return (data ?? { found: false }) as OfferView;
};

const UNAVAILABLE: Record<string, string> = {
  already_included: "An inspection is already included with this delivery, so there's nothing more to add.",
  out_for_delivery: "Your bike is already on its way to you, so we can't add an inspection and service now.",
  closed: "This delivery has been completed or cancelled, so this offer is no longer available.",
};

export default function InspectionOffer() {
  const { token = "" } = useParams<{ token: string }>();
  const [params] = useSearchParams();
  const wantsOptOut = params.get("optout") === "1";
  const queryClient = useQueryClient();
  const key = ["inspection-offer", token];

  const { data: offer, isLoading, isError } = useQuery({ queryKey: key, queryFn: () => call(token, "read"), enabled: !!token, retry: 1 });

  const accept = useMutation({
    mutationFn: () => call(token, "accept"),
    onSuccess: (next) => queryClient.setQueryData(key, next),
    onError: () => toast.error("We couldn't confirm that. Please try again."),
  });
  const optOut = useMutation({
    mutationFn: () => call(token, "optout"),
    onError: () => toast.error("We couldn't save that. Please try again."),
  });

  if (isLoading) {
    return (
      <div className="doorstep-page flex justify-center py-20">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (isError || !offer?.found) {
    return (
      <DoorstepShell title="Offer not found">
        <p className="text-muted-foreground">We couldn't find this offer. Check the link in your email, or contact us at info@cyclecourierco.com.</p>
      </DoorstepShell>
    );
  }

  const reference = offer.tracking_number ?? undefined;
  const bike = offer.bike || "your bike";

  if (wantsOptOut) {
    return (
      <DoorstepShell title="Offer emails" reference={reference}>
        {optOut.data?.opted_out ? (
          <div className="flex items-start gap-2 font-medium text-status-done">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
            <p>Done — we won't send you any more offers. You'll still get updates about your delivery.</p>
          </div>
        ) : (
          <>
            <p>Stop receiving offer emails from us? You'll still get updates about your delivery.</p>
            <Button className="w-full" disabled={optOut.isPending} onClick={() => optOut.mutate()}>
              {optOut.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Stop offer emails
            </Button>
          </>
        )}
      </DoorstepShell>
    );
  }

  if (offer.state === "accepted") {
    return (
      <DoorstepShell title="Inspect and Service added" reference={reference}>
        <div className="flex items-start gap-2 font-medium text-status-done">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
          <p>Thanks — our workshop will inspect and service {bike} before it's delivered.</p>
        </div>
        <p className="text-muted-foreground">
          {offer.invoiced
            ? `We've emailed you an invoice for £${offer.price} to pay online.`
            : `We'll email you an invoice for £${offer.price} shortly.`}{" "}
          Once the workshop has finished, we'll be in touch to arrange your delivery date.
        </p>
      </DoorstepShell>
    );
  }

  if (offer.state === "unavailable") {
    return (
      <DoorstepShell title="Offer no longer available" reference={reference}>
        <p className="text-muted-foreground">{UNAVAILABLE[offer.reason ?? ""] ?? UNAVAILABLE.closed}</p>
      </DoorstepShell>
    );
  }

  return (
    <DoorstepShell title="Inspect and Service" reference={reference}>
      <p className="doorstep-data break-words">{bike}</p>
      <p>Have our workshop give your bike a full safety inspection and service at our depot, before it's delivered to you.</p>
      <ul className="list-disc space-y-2 pl-5 text-sm">
        <li>Full safety inspection and service between collection and delivery</li>
        <li>Checked by trained technicians, with adjustments made so it arrives ready to ride</li>
        <li>Replacement parts or upgrades sourced and fitted if needed — we'll always ask you first</li>
      </ul>
      <div className="rounded-md border bg-muted p-4">
        <p className="text-sm text-muted-foreground">Price</p>
        <p className="text-2xl font-bold">£{offer.price} <span className="text-sm font-normal text-muted-foreground">including VAT</span></p>
      </div>
      <Button size="lg" className="w-full" disabled={accept.isPending} onClick={() => accept.mutate()}>
        {accept.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Wrench className="mr-2 h-4 w-4" />}
        Add Inspect and Service — £{offer.price}
      </Button>
      <p className="text-sm text-muted-foreground">
        We'll email you an invoice to pay online. If a delivery date has already been arranged, it will be cleared and we'll set a new one with you once the workshop has finished.
      </p>
    </DoorstepShell>
  );
}
