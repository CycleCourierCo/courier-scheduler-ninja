export type InspectionStatus =
  | 'pending'
  | 'inspected'
  | 'awaiting_pricing'
  | 'issues_found'
  | 'repairs_declined'
  | 'pending_receiver_approval'
  | 'awaiting_parts'
  | 'awaiting_repair'
  | 'in_repair' // deprecated, kept for back-compat reads
  | 'cleaning'
  | 'repaired'
  | 'ship_as_is';

export type IssueStatus = 'pending' | 'approved' | 'declined' | 'resolved' | 'repaired';

export type ApprovalRecipient = 'customer' | 'sender' | 'receiver' | 'walkin';
export type InspectionType = 'inspection_only' | 'inspection_and_service';
export type ServiceDecision = 'pending' | 'accepted' | 'declined';

export interface BicycleInspection {
  id: string;
  /** Null for workshop-only inspections not tied to a transport job. */
  order_id: string | null;
  status: InspectionStatus;
  inspection_type: InspectionType;
  service_decision: ServiceDecision;
  service_price_gbp?: number | null;
  bike_type: string | null;
  // Workshop-only (walk-in) details
  customer_name?: string | null;
  customer_email?: string | null;
  customer_phone?: string | null;
  customer_company?: string | null;
  customer_address?: Record<string, unknown> | null;
  bike_brand?: string | null;
  bike_model?: string | null;
  frame_size?: string | null;
  reference?: string | null;
  approval_recipient?: ApprovalRecipient | null;
  approval_sent_to_at?: string | null;
  approval_email_sent_at?: string | null;
  report_url?: string | null;
  created_by_id?: string | null;
  created_by_name?: string | null;
  identity_checked_at?: string | null;
  identity_matches?: boolean | null;
  actual_bike_brand?: string | null;
  actual_bike_model?: string | null;
  actual_frame_size?: string | null;
  customer_size_response?: 'matches' | 'does_not_match' | null;
  customer_size_note?: string | null;
  customer_size_responded_at?: string | null;
  identity_notes?: string | null;
  identity_reviewed_at?: string | null;
  identity_reviewed_by_id?: string | null;
  identity_reviewed_by_name?: string | null;

  inspected_at: string | null;
  inspected_by_id: string | null;
  inspected_by_name: string | null;
  released_to_customer_at: string | null;
  released_by_id: string | null;
  released_by_name: string | null;
  notes: string | null;
  frame_cleaned_at: string | null;
  frame_cleaned_by_id: string | null;
  frame_cleaned_by_name: string | null;
  drivetrain_degreased_at: string | null;
  drivetrain_degreased_by_id: string | null;
  drivetrain_degreased_by_name: string | null;
  created_at: string;
  updated_at: string;
  // Joined data
  issues?: InspectionIssue[];
}


export interface InspectionIssue {
  id: string;
  inspection_id: string;
  order_id: string | null;
  issue_description: string;
  estimated_cost: number | null;
  parts_cost: number | null;
  labour_cost: number | null;
  repair_id: string | null;
  requested_by_id: string;
  requested_by_name: string;

  // Mechanic/admin-only part details
  part_name: string | null;
  part_spec: string | null;
  part_number: string | null;
  // Pricing audit
  priced_at: string | null;
  priced_by_id: string | null;
  priced_by_name: string | null;
  // Parts ordered tracking
  parts_ordered: boolean;
  parts_ordered_at: string | null;
  parts_ordered_by_id: string | null;
  parts_ordered_by_name: string | null;
  // Parts arrived tracking
  parts_arrived: boolean;
  parts_arrived_at: string | null;
  parts_arrived_by_id: string | null;
  parts_arrived_by_name: string | null;
  // Part already held in stock (no ordering needed)
  parts_in_stock?: boolean;
  parts_in_stock_at?: string | null;
  parts_in_stock_by_id?: string | null;
  parts_in_stock_by_name?: string | null;
  customer_response: string | null;
  customer_responded_at: string | null;
  status: IssueStatus;
  resolved_at: string | null;
  resolved_by_id: string | null;
  resolved_by_name: string | null;
  // Per-repair invoice tracking, including supplementary invoices.
  billing_party?: "customer" | "receiver" | null;
  invoice_public_url?: string | null;
  invoice_number: string | null;
  invoice_id: string | null;
  invoice_url: string | null;
  invoiced_at: string | null;
  invoiced_by_id: string | null;
  invoiced_by_name: string | null;
  created_at: string;
  updated_at: string;
}

export interface InspectionWithOrder extends BicycleInspection {
  order?: {
    id: string;
    tracking_number: string | null;
    bike_brand: string | null;
    bike_model: string | null;
    bike_quantity: number | null;
    status: string;
    sender: {
      name: string;
      email: string;
    };
    receiver: {
      name: string;
      email: string;
    };
    user_id: string;
  };
}
