// TEMPORARY screen check for the failed-visit flow. Removed before this change is saved.
import RoadFlow from "./driver/RoadFlow";
const party = (name: string, phone: string, town: string, postcode: string) => ({ name, phone, town, postcode });
const stops = [
  { order: 1, type: "delivery", orderId: "11111111-1111-4111-8111-111111111111", trackingNumber: "CCC-48207", address: "14 Ribble Road, Coventry CV3 1AA", contactName: "Ben Carter", phoneNumber: "07700900111",
    lat: 52.3871, lon: -1.479, slotStart: "11:00", estimatedTime: "11:40", sender: party("Sarah Whitfield", "07700900222", "Leeds", "LS1 4AB"), receiver: party("Ben Carter", "07700900111", "Coventry", "CV3 1AA"),
    notes: { receiver: "If I'm out, leave it with no. 9." }, bikes: [{ name: "Ribble Endurance SL", type: "Road bike" }], slots: ["B2"] },
  { order: 2, type: "pickup", orderId: "22222222-2222-4222-8222-222222222222", trackingNumber: "CCC-48311", address: "2 High Street, Birmingham B1 1AA", contactName: "Asha Patel", phoneNumber: "07700900333",
    lat: 52.48, lon: -1.89, slotStart: "13:00", sender: party("Asha Patel", "07700900333", "Birmingham", "B1 1AA"), receiver: party("Tom Reid", "07700900444", "Derby", "DE1 1AA"),
    needsPayment: true, paymentPhone: "07700900555", bikes: [{ name: "Trek Domane", type: "Road bike" }] },
];
export default function TmpFailCheck() {
  return <div className="driver-app min-h-screen"><RoadFlow driverId="99999999-9999-4999-8999-999999999999" routeName="TEST Midlands" registration="AB12 CDE" stops={stops} load={[]} pending={0} onShift onToggleShift={() => {}} onRefresh={() => {}} /></div>;
}
