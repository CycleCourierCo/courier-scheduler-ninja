import React from "react";
import { Badge } from "@/components/ui/badge";
import { iomTags } from "../../../supabase/functions/_shared/iomRoutes";

/** Isle of Man route, direction and pricing-check tags for an order. Renders nothing for other orders. */
const IomBadges: React.FC<{ order: any; className?: string }> = ({ order, className }) => {
  const { labels, warning } = iomTags(order);
  if (labels.length === 0) return null;
  return (
    <>
      {labels.map((label) => (
        <Badge key={label} variant={label === "Northern Ireland" ? "ni" : "trunk"} className={className}>
          {label}
        </Badge>
      ))}
      {warning && (
        <Badge variant="warning" className={className} title="Check this job was priced for the Isle of Man">
          {warning}
        </Badge>
      )}
    </>
  );
};

export default IomBadges;
