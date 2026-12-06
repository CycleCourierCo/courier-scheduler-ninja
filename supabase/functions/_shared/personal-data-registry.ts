// Where personal data lives and what erasure does, for export/erasure tooling.
// First entries only — run /gdpr-audit to fill in the rest of the schema.
export interface PersonalDataEntry {
  table: string;
  find: string;
  erasure: "delete" | "anonymise" | "retain";
  reason?: string;
}

export const PERSONAL_DATA_REGISTRY: PersonalDataEntry[] = [
  { table: "inspection_upsell_offers", find: "order_id → orders.receiver.email", erasure: "delete", reason: "Removed with the order (cascade)." },
  { table: "bike_category_exports", find: "CSV files in bike-category-exports bucket: Customer column = booking account name", erasure: "retain", reason: "Files purge after 12 months; account names only, no sender or receiver details." },
  { table: "marketing_email_optouts", find: "email_hash = sha256(lower(trim(email)))", erasure: "retain", reason: "Hash only; kept so the opt-out is honoured." },
];
