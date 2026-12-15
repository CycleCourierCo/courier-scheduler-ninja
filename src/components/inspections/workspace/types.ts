import type { StatusKey } from "@/lib/inspectionStages";

/** Everything a row, card or board tile shows about one bike, worked out once by the workspace. */
export interface RowInfo {
  status: StatusKey;
  category: string | null;
  bay: string | null;
  tracking: string | null;
  customer: string | null;
  orderRef: string | null;
  collectedAt: string | null;
  age: { days: number; label: string; tone: "red" | "amber" | "none" } | null;
  /** Per-bike estimate; null when this user may not see it or times have not loaded. */
  time: string | null;
  mechanicId: string | null;
  mechanicName: string | null;
  overdue: boolean;
  overdueDays: number;
  unread: number;
}
