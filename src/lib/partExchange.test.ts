import { describe, expect, it } from "vitest";
import { buildReturnLeg, readPartExchange, returnOrderNumber } from "../../supabase/functions/_shared/partExchange";

const TYPES = { 2: "Non-Electric - Road Bike", 4: "Electric Bike - Under 25kg" };

describe("Orders API part exchange", () => {
  it("creates no return leg when no traded-in bike is given", () => {
    expect(readPartExchange({ is_bike_swap: true }, TYPES)).toEqual({ bike: null });
  });

  it("needs brand, model and type for the traded-in bike, as the website does", () => {
    expect(readPartExchange({ part_exchange: { model: "Defy", type: "Road" } }, TYPES).error).toMatch(/brand/);
    expect(readPartExchange({ part_exchange: { brand: "Giant", type: "Road" } }, TYPES).error).toMatch(/model/);
    expect(readPartExchange({ part_exchange: { brand: "Giant", model: "Defy" } }, TYPES).error).toMatch(/type/);
  });

  it("resolves a numeric type id ahead of a text type and refuses an unknown id", () => {
    expect(
      readPartExchange({ partExchange: { brand: " Giant ", model: "Defy", type: "Other", type_id: 2, value: "450" } }, TYPES),
    ).toEqual({ bike: { brand: "Giant", model: "Defy", type: "Non-Electric - Road Bike", value: 450 } });
    expect(readPartExchange({ part_exchange: { brand: "Giant", model: "Defy", type_id: 99 } }, TYPES).error).toMatch(/1-17/);
  });

  it("refuses a negative or non-numeric value", () => {
    expect(readPartExchange({ part_exchange: { brand: "A", model: "B", type: "C", value: -1 } }, TYPES).error).toMatch(/value/);
    expect(readPartExchange({ part_exchange: { brand: "A", model: "B", type: "C", value: "lots" } }, TYPES).error).toMatch(/value/);
  });

  it("builds the return leg from receiver back to sender with the traded-in bike", () => {
    const sender = { name: "Shop" };
    const receiver = { name: "Buyer" };
    const leg = buildReturnLeg({
      sender,
      receiver,
      bike: { brand: "Giant", model: "Defy", type: "Non-Electric - Road Bike", value: 450 },
      customerOrderNumber: "PO-12",
      outboundTrackingNumber: "CCC123",
      senderNotes: "shop note",
      receiverNotes: "buyer note",
    });
    expect(leg.sender).toBe(receiver);
    expect(leg.receiver).toBe(sender);
    expect(leg.bike_brand).toBe("Giant");
    expect(leg.bike_value).toBe(450);
    expect(leg.bike_quantity).toBe(1);
    expect(leg.is_bike_swap).toBe(false);
    expect(leg.customer_order_number).toBe("PO-12-RETURN");
    expect(leg.delivery_instructions).toBe("Part exchange return for order CCC123");
    expect(leg.sender_notes).toBe("buyer note");
    expect(leg.receiver_notes).toBe("shop note");
  });

  it("leaves the return leg without an order reference when the customer gave none", () => {
    expect(returnOrderNumber(null)).toBeNull();
  });
});
