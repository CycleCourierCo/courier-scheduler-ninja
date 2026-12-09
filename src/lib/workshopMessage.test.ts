import { describe, expect, it } from "vitest";
import {
  canSendWorkshopMessage, channelPlan, outcomeText, replyBelongsToWorkshop, resolveRecipient, workshopMirrorText, toWhatsAppParam, whatsAppNumber, workshopMessageError,
} from "./workshopMessage";

describe("workshop messages to customers", () => {
  it("tries WhatsApp first, then email", () => {
    expect(channelPlan({ phone: "07700 900123", email: "a@b.co.uk" })).toEqual(["whatsapp", "email"]);
  });

  it("goes straight to email when there is no usable number", () => {
    expect(channelPlan({ phone: "", email: "a@b.co.uk" })).toEqual(["email"]);
    expect(channelPlan({ phone: "12345", email: "a@b.co.uk" })).toEqual(["email"]);
  });

  it("uses email only when staff choose email", () => {
    expect(channelPlan({ phone: "07700 900123", email: "a@b.co.uk" }, true)).toEqual(["email"]);
  });

  it("has no channel when there is no number and no email", () => {
    expect(channelPlan({ phone: "", email: "not-an-email" })).toEqual([]);
  });

  it("turns UK numbers into international form", () => {
    expect(whatsAppNumber("07700 900123")).toBe("+447700900123");
    expect(whatsAppNumber("+44 7700 900123")).toBe("+447700900123");
    expect(whatsAppNumber("0044 7700 900123")).toBe("+447700900123");
  });

  it("lets mechanics, admins, customer service and project managers send, not drivers or loaders", () => {
    expect(canSendWorkshopMessage(["mechanic"])).toBe(true);
    expect(canSendWorkshopMessage(["project_manager"])).toBe(true);
    expect(canSendWorkshopMessage(["driver", "loader", "route_planner"])).toBe(false);
  });

  it("rejects empty and over-long messages", () => {
    expect(workshopMessageError("  ")).toBeTruthy();
    expect(workshopMessageError("x".repeat(901))).toBeTruthy();
    expect(workshopMessageError("Your bike is ready")).toBeNull();
  });

  it("removes line breaks for WhatsApp", () => {
    expect(toWhatsAppParam("Hi\n\nYour  bike\tis ready ")).toBe("Hi Your bike is ready");
  });

  it("reads contacts from the booking snapshot, and walk-ins from the inspection", () => {
    const order = { sender: { name: "Sam", phone: "07700900123", email: "s@x.com" }, receiver: { name: "Rae", phone: "", email: "r@x.com" } };
    expect(resolveRecipient("receiver", { order })?.name).toBe("Rae");
    expect(resolveRecipient("customer", { order, account: { name: "Shop", email: "shop@x.com", phone: "0121" } })?.email).toBe("shop@x.com");
    expect(resolveRecipient("walkin", { order })).toBeNull();
    expect(resolveRecipient("walkin", { inspection: { customer_name: "Wal", customer_phone: "07700900999" } })?.phone).toBe("07700900999");
    expect(resolveRecipient("sender", { inspection: { customer_name: "Wal" } })).toBeNull();
  });

  it("tells staff when it switched to email", () => {
    expect(outcomeText({ channel: "whatsapp", name: "Rae" })).toBe("Sent to Rae on WhatsApp");
    expect(outcomeText({ channel: "email", reason: "whatsapp_refused", name: "Rae" })).toContain("emailed to Rae");
    expect(outcomeText({ channel: "email", reason: "no_number", name: "Rae" })).toContain("No mobile number");
  });

  describe("customer replies", () => {
    const now = new Date("2026-12-09T19:20:00Z");
    const ours = workshopMirrorText("Sami", "Your tyre is worn");

    it("go on the bike when the last thing we sent was a workshop message", () => {
      expect(replyBelongsToWorkshop({ lastOutbound: { text: ours, at: "2026-12-09T19:09:00Z" }, now })).toBe(true);
    });

    it("stay with customer service once someone else has written since", () => {
      expect(replyBelongsToWorkshop({ lastOutbound: { text: "[Automated: timeslot] Your delivery is booked", at: "2026-12-09T19:15:00Z" }, now })).toBe(false);
      expect(replyBelongsToWorkshop({ lastOutbound: null, now })).toBe(false);
    });

    it("stop counting a week after the workshop message", () => {
      expect(replyBelongsToWorkshop({ lastOutbound: { text: ours, at: "2026-12-02T19:21:00Z" }, now })).toBe(true);
      expect(replyBelongsToWorkshop({ lastOutbound: { text: ours, at: "2026-12-02T19:19:00Z" }, now })).toBe(false);
    });

    it("follow the message the customer replied to", () => {
      const other = { text: "[Automated: review] How did we do?", at: "2026-12-09T19:15:00Z" };
      expect(replyBelongsToWorkshop({ lastOutbound: other, quotedText: ours, now })).toBe(true);
      expect(replyBelongsToWorkshop({ lastOutbound: { text: ours, at: "2026-12-09T19:09:00Z" }, quotedText: "Your delivery is booked", now })).toBe(false);
    });
  });
});
