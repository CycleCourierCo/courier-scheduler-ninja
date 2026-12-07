import React from "react";
import { ExternalLink, FileCheck2, RefreshCw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export interface BillFields {
  id: string;
  status: string;
  total_pay?: number | null;
  quickbooks_bill_id?: string | null;
  quickbooks_bill_number?: string | null;
  quickbooks_bill_url?: string | null;
  quickbooks_bill_amount?: number | null;
  quickbooks_bill_error?: string | null;
}

interface Props {
  slip: BillFields;
  /** Only admins can retry; others just see the status. */
  onRetry?: (id: string) => void;
  retrying?: boolean;
}

/** QuickBooks bill state for one approved timeslip. */
const BillStatus: React.FC<Props> = ({ slip, onRetry, retrying }) => {
  if (slip.quickbooks_bill_id) {
    const billed = Number(slip.quickbooks_bill_amount);
    const changed = slip.quickbooks_bill_amount != null && Math.abs(billed - Number(slip.total_pay || 0)) >= 0.01;
    return (
      <div className="space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-status-done/40 bg-status-done/10 px-2 py-1.5 text-xs">
          <span className="flex items-center gap-1 font-medium">
            <FileCheck2 className="h-3.5 w-3.5" /> QuickBooks bill {slip.quickbooks_bill_number || ""}
          </span>
          {slip.quickbooks_bill_url && (
            <a href={slip.quickbooks_bill_url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 underline">
              View <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
        {(changed || slip.status !== "approved") && (
          <div className="flex items-start gap-1 rounded-md border border-status-failed/40 bg-status-failed/10 px-2 py-1.5 text-xs">
            <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              {slip.status !== "approved"
                ? "This timeslip is no longer approved but its bill is still in QuickBooks."
                : `The bill is £${billed.toFixed(2)} but this timeslip is now £${Number(slip.total_pay || 0).toFixed(2)}. Update the bill in QuickBooks.`}
            </span>
          </div>
        )}
      </div>
    );
  }
  if (slip.status !== "approved" || !(Number(slip.total_pay) > 0)) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-status-waiting/50 bg-status-waiting/10 px-2 py-1.5 text-xs">
      <span className="min-w-0 break-words">{slip.quickbooks_bill_error || "QuickBooks bill being created…"}</span>
      {onRetry && (
        <Button size="sm" variant="outline" className="h-7" disabled={retrying} onClick={() => onRetry(slip.id)}>
          <RefreshCw className="mr-1 h-3 w-3" /> Create bill
        </Button>
      )}
    </div>
  );
};

export default BillStatus;
