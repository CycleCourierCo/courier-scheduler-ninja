// Builds and stores the printable PDI inspection report PDF.
// Deliberately contains NO pricing information — description + decision only.
import { jsPDF } from "https://esm.sh/jspdf@2.5.1";
import { toPublicFileUrl } from "./publicFileUrl.ts";

const BUCKET = "inspection-reports";
const PHOTO_BUCKET = "inspection-issue-photos";
// Photo grid under each issue: three across, each fitted inside this box (mm).
const PHOTO_BOX_W = 56;
const PHOTO_BOX_H = 42;
const PHOTO_GAP = 4;
const PHOTOS_PER_ROW = 3;
// Long-lived signed link (bucket is private) — ~10 years.
const SIGNED_URL_TTL = 60 * 60 * 24 * 365 * 10;

export type ReportIssue = {
  issue_description: string | null;
  part_name?: string | null;
  part_number?: string | null;
  status?: string | null;
  resolved_at?: string | null;
  customer_responded_at?: string | null;
  // Resized JPEG bytes of the photos staff attached to this issue.
  photos?: Uint8Array[];
};

const londonDateTime = (iso?: string | null) => {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("en-GB", {
      timeZone: "Europe/London",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "—";
  }
};

export const issueDecisionLabel = (issue: ReportIssue): string => {
  const status = (issue.status || "pending").toLowerCase();
  if (status === "repaired" || status === "resolved") return "Completed";
  if (status === "approved") return "Approved";
  if (status === "declined") return "Declined";
  return "Pending";
};

type ParsedItem = { result: string; label: string; comment: string };
type ParsedSection = { title: string; items: ParsedItem[] };

// Reverses the notes format written by the PDI form:
//   "— Section title —" then "PASS  Item label: optional comment"
export const parsePdiNotes = (notes?: string | null) => {
  const sections: ParsedSection[] = [];
  const general: string[] = [];
  const lines = (notes || "").split("\n");
  let current: ParsedSection | null = null;
  let inGeneral = false;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const sectionMatch = line.match(/^[—-]\s*(.+?)\s*[—-]$/);
    if (sectionMatch) {
      inGeneral = false;
      current = { title: sectionMatch[1], items: [] };
      sections.push(current);
      continue;
    }
    if (/^notes:/i.test(line)) {
      inGeneral = true;
      general.push(line.replace(/^notes:\s*/i, ""));
      continue;
    }
    const itemMatch = line.match(/^(PASS|ADVISORY|FAIL)\s+(.*)$/i);
    if (itemMatch && current) {
      const rest = itemMatch[2];
      const sep = rest.indexOf(":");
      current.items.push({
        result: itemMatch[1].toUpperCase(),
        label: sep >= 0 ? rest.slice(0, sep).trim() : rest.trim(),
        comment: sep >= 0 ? rest.slice(sep + 1).trim() : "",
      });
      continue;
    }
    if (inGeneral) general.push(line);
  }

  return { sections, general: general.join(" ").trim() };
};

export type ReportContext = {
  order: Record<string, any>;
  inspection: Record<string, any>;
  issues: ReportIssue[];
};

export const buildInspectionReportPdf = ({ order, inspection, issues }: ReportContext): Uint8Array => {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pageWidth = 210;
  const pageHeight = 297;
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  let y = margin;

  const ensureSpace = (needed: number) => {
    if (y + needed <= pageHeight - 20) return;
    doc.addPage();
    y = margin;
  };

  const bike = [order.bike_brand, order.bike_model].filter(Boolean).join(" ") || "Bike";

  // --- Header ---
  doc.setFillColor(15, 118, 110);
  doc.rect(0, 0, pageWidth, 24, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text("CCC - Cycle Courier Co.", margin, 11);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text("Pre-delivery inspection report", margin, 18);
  doc.setFontSize(10);
  doc.text(`Job #${order.tracking_number || "—"}`, pageWidth - margin, 14, { align: "right" });
  doc.setTextColor(31, 41, 55);
  y = 32;

  // --- Details block ---
  const details: [string, string][] = [
    ["Bike", bike],
    ["Type", order.bike_type || inspection.bike_type || "—"],
    ["Quantity", String(order.bike_quantity || 1)],
    ["Inspected by", inspection.inspected_by_name || "—"],
    ["Inspected at", londonDateTime(inspection.inspected_at)],
    ["Stage", String(inspection.status || "—").replace(/_/g, " ")],
  ];

  doc.setDrawColor(226, 232, 240);
  doc.setFillColor(248, 250, 252);
  const detailRows = Math.ceil(details.length / 2);
  const detailBlockHeight = detailRows * 6 + 6;
  doc.rect(margin, y, contentWidth, detailBlockHeight, "FD");
  doc.setFontSize(9);
  details.forEach(([label, value], idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = margin + 4 + col * (contentWidth / 2);
    const lineY = y + 7 + row * 6;
    doc.setFont("helvetica", "bold");
    doc.text(`${label}:`, x, lineY);
    doc.setFont("helvetica", "normal");
    doc.text(doc.splitTextToSize(String(value), contentWidth / 2 - 30)[0] || "—", x + 24, lineY);
  });
  y += detailBlockHeight + 8;

  // --- PDI checklist ---
  const { sections, general } = parsePdiNotes(inspection.notes);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text("Inspection checklist", margin, y);
  y += 6;

  if (sections.length === 0) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    const fallback = (inspection.notes || "No checklist was recorded for this inspection.").toString();
    const lines = doc.splitTextToSize(fallback, contentWidth);
    lines.forEach((line: string) => {
      ensureSpace(6);
      doc.text(line, margin, y);
      y += 5;
    });
    y += 4;
  } else {
    sections.forEach((section) => {
      ensureSpace(14);
      doc.setFillColor(241, 245, 249);
      doc.rect(margin, y, contentWidth, 7, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.text(section.title, margin + 3, y + 5);
      y += 9;

      section.items.forEach((item) => {
        ensureSpace(8);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(8.5);
        if (item.result === "PASS") doc.setTextColor(21, 128, 61);
        else if (item.result === "ADVISORY") doc.setTextColor(180, 83, 9);
        else doc.setTextColor(185, 28, 28);
        doc.text(item.result, margin + 3, y);
        doc.setTextColor(31, 41, 55);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(9);
        const text = item.comment ? `${item.label} — ${item.comment}` : item.label;
        const lines = doc.splitTextToSize(text, contentWidth - 28);
        lines.forEach((line: string, i: number) => {
          if (i > 0) ensureSpace(5);
          doc.text(line, margin + 24, y);
          y += 4.6;
        });
        y += 0.8;
      });
      y += 3;
    });
  }

  if (general) {
    ensureSpace(16);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.text("General notes", margin, y);
    y += 5;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.splitTextToSize(general, contentWidth).forEach((line: string) => {
      ensureSpace(6);
      doc.text(line, margin, y);
      y += 4.6;
    });
    y += 4;
  }

  // --- Issues ---
  ensureSpace(20);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text("Work identified", margin, y);
  y += 6;

  if (!issues.length) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text("No work was identified during this inspection.", margin, y);
    y += 6;
  } else {
    const decisionX = pageWidth - margin - 26;
    doc.setFontSize(8.5);
    doc.setFont("helvetica", "bold");
    doc.setFillColor(241, 245, 249);
    doc.rect(margin, y - 4, contentWidth, 7, "F");
    doc.text("Item", margin + 3, y + 1);
    doc.text("Decision", decisionX, y + 1);
    y += 8;

    issues.forEach((issue) => {
      ensureSpace(10);
      const decision = issueDecisionLabel(issue);
      const partBits = [issue.part_name, issue.part_number].filter(Boolean).join(" / ");
      const description = issue.issue_description || "Repair";
      const lines = doc.splitTextToSize(description, contentWidth - 40);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      const startY = y;
      lines.forEach((line: string, i: number) => {
        if (i > 0) ensureSpace(5);
        doc.text(line, margin + 3, y);
        y += 4.6;
      });
      if (partBits) {
        ensureSpace(5);
        doc.setFontSize(8);
        doc.setTextColor(107, 114, 128);
        doc.text(`Part: ${partBits}`, margin + 3, y);
        doc.setTextColor(31, 41, 55);
        y += 4.4;
      }
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      if (decision === "Completed" || decision === "Approved") doc.setTextColor(21, 128, 61);
      else if (decision === "Declined") doc.setTextColor(185, 28, 28);
      else doc.setTextColor(180, 83, 9);
      // Drawn before any photos so it stays on the page the item started on.
      doc.text(decision, decisionX, startY);
      doc.setTextColor(31, 41, 55);

      const photos = issue.photos || [];
      for (let i = 0; i < photos.length; i += PHOTOS_PER_ROW) {
        const row = photos.slice(i, i + PHOTOS_PER_ROW);
        ensureSpace(PHOTO_BOX_H + 6);
        y += 1.5;
        let drawn = false;
        row.forEach((bytes, col) => {
          try {
            const props = doc.getImageProperties(bytes);
            const scale = Math.min(PHOTO_BOX_W / props.width, PHOTO_BOX_H / props.height);
            const w = props.width * scale;
            const h = props.height * scale;
            const x = margin + 3 + col * (PHOTO_BOX_W + PHOTO_GAP);
            doc.addImage(bytes, "JPEG", x, y, w, h, undefined, "FAST");
            drawn = true;
          } catch {
            // An unreadable photo must never stop the report being produced.
          }
        });
        if (drawn) y += PHOTO_BOX_H + 3;
      }
      doc.setTextColor(31, 41, 55);
      doc.setDrawColor(233, 236, 241);
      doc.line(margin, y, pageWidth - margin, y);
      y += 4;
    });
  }


  return new Uint8Array(doc.output("arraybuffer") as ArrayBuffer);
};

// Regenerates and stores the report for an inspection. Returns the signed URL.
export const regenerateInspectionReport = async (
  admin: any,
  inspectionId: string
): Promise<{ url: string | null; orderId: string | null }> => {
  const { data: inspection, error: inspError } = await admin
    .from("bicycle_inspections")
    .select("*")
    .eq("id", inspectionId)
    .maybeSingle();
  if (inspError) throw inspError;
  if (!inspection) throw new Error("Inspection not found");

  const { data: order, error: orderError } = await admin
    .from("orders")
    .select("id, tracking_number, bike_brand, bike_model, bike_type, bike_quantity, sender, receiver, user_id")
    .eq("id", inspection.order_id)
    .maybeSingle();
  if (orderError) throw orderError;
  if (!order) throw new Error("Order not found");

  const { data: issues, error: issuesError } = await admin
    .from("inspection_issues")
    .select("id, issue_description, part_name, part_number, status, resolved_at, customer_responded_at, created_at")
    .eq("inspection_id", inspectionId)
    .order("created_at", { ascending: true });
  if (issuesError) throw issuesError;

  // Photos staff attached to each issue (already stored as resized JPEGs).
  const issueIds = (issues || []).map((issue: any) => issue.id);
  const photosByIssue = new Map<string, Uint8Array[]>();
  if (issueIds.length) {
    const { data: photoRows, error: photoError } = await admin
      .from("inspection_issue_photos")
      .select("issue_id, path, created_at")
      .in("issue_id", issueIds)
      .order("created_at", { ascending: true });
    if (photoError) throw photoError;
    const loaded = await Promise.all(
      (photoRows || []).map(async (row: any) => {
        try {
          const { data: blob, error } = await admin.storage.from(PHOTO_BUCKET).download(row.path);
          if (error || !blob) return null;
          return { issueId: row.issue_id as string, bytes: new Uint8Array(await blob.arrayBuffer()) };
        } catch {
          return null;
        }
      })
    );
    loaded.forEach((entry) => {
      if (!entry) return;
      photosByIssue.set(entry.issueId, [...(photosByIssue.get(entry.issueId) || []), entry.bytes]);
    });
  }

  const bytes = buildInspectionReportPdf({
    order,
    inspection,
    issues: (issues || []).map((issue: any) => ({ ...issue, photos: photosByIssue.get(issue.id) || [] })) as ReportIssue[],
  });

  const path = `${order.id}.pdf`;
  const { error: uploadError } = await admin.storage
    .from(BUCKET)
    .upload(path, bytes, { contentType: "application/pdf", upsert: true });
  if (uploadError) throw uploadError;

  const { data: signed, error: signError } = await admin.storage
    .from(BUCKET)
    .createSignedUrl(path, SIGNED_URL_TTL);
  if (signError) throw signError;

  const url = toPublicFileUrl(signed?.signedUrl) || null;
  const { error: updateError } = await admin
    .from("bicycle_inspections")
    .update({ report_url: url, report_generated_at: new Date().toISOString() })
    .eq("id", inspectionId);
  if (updateError) throw updateError;

  return { url, orderId: order.id };
};
