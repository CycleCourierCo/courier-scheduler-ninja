import { describe, it, expect } from "vitest";
import { countChannel, readSendBody, stopChannelResults, whatsappFailureDetails, type TimeslotSendBody } from "./routeSendResults";

const job = { orderId: "o1", jobType: "delivery" as const };
const forbidden: TimeslotSendBody = {
  success: false,
  whatsapp: { success: false, status: 403, requestId: "REQ-1", requestIdHeader: "x-request-id", error: '{"message":"Forbidden"}' },
  channels: {
    email: { status: "sent" },
    shipday: { configured: true, jobs: [{ orderId: "o1", jobType: "delivery", status: "success" }] },
  },
};

describe("route send results", () => {
  it("a WhatsApp failure does not mark a sent email or an updated Shipday job as failed", () => {
    const r = stopChannelResults(forbidden, job);
    expect(r.whatsapp.success).toBe(false);
    expect(r.email).toEqual({ success: true });
    expect(r.shipday).toEqual({ success: true });
  });

  it("a WhatsApp success does not hide an email or Shipday failure", () => {
    const r = stopChannelResults({
      success: true,
      whatsapp: { success: true },
      channels: {
        email: { status: "failed", reason: "validation_error" },
        shipday: { configured: true, jobs: [{ orderId: "o1", jobType: "delivery", status: "failed" }] },
      },
    }, job);
    expect(r.whatsapp.success).toBe(true);
    expect(r.email.success).toBe(false);
    expect(r.email.skipped).toBeUndefined();
    expect(r.shipday.success).toBe(false);
  });

  it("no email address and a job not yet in Shipday are skipped, not failed", () => {
    const r = stopChannelResults({
      success: true,
      whatsapp: { success: true },
      channels: {
        email: { status: "skipped", reason: "no_email" },
        shipday: { configured: true, jobs: [{ orderId: "o1", jobType: "delivery", status: "no_shipday_id" }] },
      },
    }, job);
    expect(r.email).toMatchObject({ success: false, skipped: true });
    expect(r.shipday).toMatchObject({ success: false, skipped: true });
    expect(countChannel([r.email])).toEqual({ success: 0, failed: 0, skipped: 1 });
  });

  it("each job at a shared stop reads its own Shipday result", () => {
    const body: TimeslotSendBody = {
      success: true,
      whatsapp: { success: true },
      channels: {
        email: { status: "sent" },
        shipday: { configured: true, jobs: [
          { orderId: "o1", jobType: "delivery", status: "success" },
          { orderId: "o2", jobType: "pickup", status: "failed" },
        ] },
      },
    };
    expect(stopChannelResults(body, job).shipday.success).toBe(true);
    expect(stopChannelResults(body, { orderId: "o2", jobType: "pickup" }).shipday.success).toBe(false);
    expect(stopChannelResults(body, { orderId: "o3", jobType: "pickup" }).shipday.success).toBe(false);
  });

  it("no answer at all counts every channel as failed", () => {
    const r = stopChannelResults(null, job);
    expect([r.whatsapp.success, r.email.success, r.shipday.success]).toEqual([false, false, false]);
    expect(r.email.skipped).toBeUndefined();
  });

  it("reads the body of a failed (502) send from the error", async () => {
    const error = { context: new Response(JSON.stringify(forbidden), { status: 502 }) };
    expect((await readSendBody(null, error))?.channels?.email?.status).toBe("sent");
    expect(await readSendBody(null, new Error("network"))).toBeNull();
  });

  it("collects SendZen's reason and each request ID once", () => {
    const other = { ...forbidden, whatsapp: { ...forbidden.whatsapp!, requestId: "REQ-2" } };
    expect(whatsappFailureDetails([forbidden, forbidden, other, null, { success: true, whatsapp: { success: true, requestId: "OK" } }]))
      .toEqual({ reason: "403 Forbidden", requestIds: ["REQ-1", "REQ-2"] });
  });
});
