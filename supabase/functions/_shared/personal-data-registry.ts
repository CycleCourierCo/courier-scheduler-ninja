// Where personal data lives and what erasure does, for export/erasure tooling.
// First entries only — run /gdpr-audit to fill in the rest of the schema.
export interface PersonalDataEntry {
  table: string;
  find: string;
  erasure: "delete" | "anonymise" | "retain";
  reason?: string;
}

export const PERSONAL_DATA_REGISTRY: PersonalDataEntry[] = [
  { table: "payroll_runs", find: "totals[].user_id / totals[].name (staff paid that week)", erasure: "retain", reason: "Weekly pay totals; kept 6 years as pay records." },
  { table: "payroll_vendor_links", find: "user_id", erasure: "delete", reason: "Only links a staff member to their QuickBooks supplier record." },
  { table: "timeslips", find: "driver_id / trained_driver_id; job_locations and route_links copied from training_source_timeslip_id can identify customers via addresses and coordinates", erasure: "anonymise", reason: "Clear training links and identifying job locations/map links when no longer needed; retain the trainer's financial pay record under existing pay retention." },
  { table: "invoice_reminder_contacts", find: "customer_name / qb_customer_id (QuickBooks customer), phone", erasure: "delete", reason: "Only used to send payment reminders; delete when the customer asks or the account closes." },
  { table: "inspection_upsell_offers", find: "order_id → orders.receiver.email", erasure: "delete", reason: "Removed with the order (cascade)." },
  { table: "delivery_ratings", find: "order_id → orders.receiver (email / phone); contact_hash = sha256(email or phone digits)", erasure: "delete", reason: "Removed with the order (cascade). Rating and comment can be deleted on request without affecting the order." },
  { table: "bike_category_exports", find: "CSV files in bike-category-exports bucket: Customer column = booking account name", erasure: "retain", reason: "Files purge after 12 months; account names only, no sender or receiver details." },
  { table: "marketing_email_optouts", find: "email_hash = sha256(lower(trim(email)))", erasure: "retain", reason: "Hash only; kept so the opt-out is honoured." },
  { table: "inspection_stage_history", find: "changed_by_id (staff member who moved the bike), changed_by_name", erasure: "anonymise", reason: "Workshop audit trail; removed with the inspection (cascade). Clear the staff name and id on request." },
  { table: "bike_damage_checks", find: "order_id (the customer's booking); checked_by_id, checked_by_name (staff who did the check); photo files in the bike-damage-photos bucket show bikes, not people", erasure: "anonymise", reason: "Evidence of a bike's condition on arrival for damage claims; rows go with the order (cascade). Clear the staff name and id on request." },
  { table: "driver_bike_photos", find: "order_id (the customer's booking); driver_id, driver_name (driver who took the photos); files in the driver-bike-photos bucket show bikes at collection and delivery, not people", erasure: "anonymise", reason: "Evidence of a bike's condition at collection and delivery for damage claims; rows go with the order (cascade). Clear the driver name and id on request." },
  { table: "driver_photo_pins", find: "driver_id (keyed hash of the driver's photo PIN, not readable)", erasure: "delete", reason: "Removed with the driver's profile (cascade) or by an admin removing the PIN." },
  { table: "inspection_issue_photos", find: "uploaded_by_id, uploaded_by_name (staff who took the photo); photo files in the inspection-issue-photos bucket show bike faults, not people", erasure: "anonymise", reason: "Workshop evidence; rows and files go with the issue (cascade). Clear the staff name and id on request." },
  { table: "driver_loading_attendance", find: "driver_id (the driver); marked_by, marked_by_name (the loader or admin who marked them)", erasure: "retain", reason: "Whether a driver was on time for loading decides the Loading pay on that day's timeslip, so it is kept with the pay records; rows go with the driver's profile (cascade)." },
  { table: "workshop_messages", find: "order_id / inspection_id (the customer's booking or walk-in job); recipient_name; body (message text written by staff, or the customer's WhatsApp reply when direction is in); cs_conversation_id (their support chat); sent_by_id, sent_by_name (staff). No phone numbers or email addresses are stored.", erasure: "delete", reason: "Record of what the workshop told a customer; rows go with the order or inspection (cascade) and can be deleted on request." },
  { table: "parts_inventory_alert_settings", find: "emails[], whatsapp_numbers[] (staff who get low-stock alerts)", erasure: "delete", reason: "Remove the address or number from the Alerts popup on the stock page when the person leaves or asks." },
  { table: "parts_inventory_movements", find: "created_by, created_by_name (staff who received, used or corrected stock)", erasure: "anonymise", reason: "Stock audit trail; clear the name and id, keep the movement." },
  { table: "parts_supplier_imports", find: "created_by, created_by_name (staff who uploaded the supplier price list)", erasure: "anonymise", reason: "Commercial price-list audit retained with purchase records for 6 years; clear the staff id and name on request." },
  { table: "inspection_issue_supplier_parts", find: "issue_id (the customer's bike issue); created_by, created_by_name (staff who picked the supplier part)", erasure: "anonymise", reason: "Trade-price audit for the repair; cascades with the issue. Clear the staff id and name on request." },
  { table: "parts_inventory_invoices", find: "uploaded_by, uploaded_by_name; files in the parts-invoices bucket are supplier invoices and may name the staff member who ordered", erasure: "retain", reason: "Purchase records kept 6 years; clear the uploader name on request." },
];
