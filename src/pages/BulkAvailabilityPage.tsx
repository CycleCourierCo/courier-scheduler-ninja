import { CardListSkeleton } from "@/components/ui/table-states";
import React, { useState, useEffect } from "react";
import { isTodayOrEarlier } from "@/lib/availabilityDates";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Calendar } from "@/components/ui/calendar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import Layout from "@/components/Layout";
import { Order } from "@/types/order";
import { mapDbOrderToOrderType } from "@/services/orderServiceUtils";
import { resendReceiverAvailabilityEmail } from "@/services/emailService";
import { isReceiverAvailabilityBlockedByInspection } from "@/services/inspectionService";
import { format } from "date-fns";
import { CalendarIcon, Package } from "lucide-react";

const BulkAvailabilityPage = () => {
  const { user } = useAuth();
  const [orders, setOrders] = useState<(Order & { displayRole: 'sender' | 'receiver' })[]>([]);
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [dates, setDates] = useState<Date[]>([]);
  const [notes, setNotes] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    fetchPendingOrders();
  }, [user]);

  const fetchPendingOrders = async () => {
    if (!user?.email) return;

    try {
      setIsLoading(true);
      // Secure RPC: returns [{ role, order }] for orders where the signed-in user's
      // email matches sender/receiver and that side has not yet been confirmed.
      const { data, error } = await supabase.rpc("get_my_pending_availability_orders" as any);

      if (error) throw error;

      const entries = Array.isArray(data) ? data : [];
      const expandedOrders: (Order & { displayRole: 'sender' | 'receiver' })[] = entries
        .map((entry: any) => {
          if (!entry?.order) return null;
          const mapped = mapDbOrderToOrderType(entry.order);
          return { ...mapped, displayRole: entry.role as 'sender' | 'receiver' };
        })
        .filter(Boolean) as (Order & { displayRole: 'sender' | 'receiver' })[];

      setOrders(expandedOrders);
    } catch (error: any) {
      console.error("Error fetching orders:", error);
      toast.error("Failed to load orders");
    } finally {
      setIsLoading(false);
    }
  };


  const toggleOrderSelection = (orderId: string, role: 'sender' | 'receiver') => {
    const key = `${orderId}-${role}`;
    setSelectedOrderIds((prev) =>
      prev.includes(key)
        ? prev.filter((id) => id !== key)
        : [...prev, key]
    );
  };

  const handleSubmit = async () => {

    if (selectedOrderIds.length === 0) {
      toast.error("Please select at least one order");
      return;
    }

    if (dates.length === 0) {
      toast.error("Please select at least 7 dates");
      return;
    }

    if (dates.length < 7) {
      toast.error("Please select at least 7 dates");
      return;
    }

    try {
      setIsSubmitting(true);

      // Format dates once — identical for every selected order
      const dateStrings = dates
        .map((date) => {
          const d = new Date(date);
          d.setHours(0, 0, 0, 0);
          return d.toISOString();
        })
        .sort();

      const processSelection = async (selectedKey: string) => {
        // Split from the LAST hyphen since UUIDs contain hyphens
        const lastHyphenIndex = selectedKey.lastIndexOf('-');
        const orderId = selectedKey.substring(0, lastHyphenIndex);
        const role = selectedKey.substring(lastHyphenIndex + 1) as 'sender' | 'receiver';

        const order = orders.find((o) => o.id === orderId && o.displayRole === role);
        if (!order) return;

        const isSender = role === 'sender';

        const { data: _availResult, error: _availError } = await supabase.rpc("set_order_availability" as any, {
          p_order_id: orderId,
          p_side: isSender ? "sender" : "receiver",
          p_dates: dateStrings,
          p_notes: notes,
        });

        // A wrong postcode comes back as a result (so the attempt is still counted), not as an error.

        const error = _availError ?? (((_availResult as any)?.error) ? { message: String((_availResult as any).error) } : null);

        if (error) {
          console.error("Error updating availability:", error);
          throw error;
        }

        if (isSender) {
          // Trigger receiver email when the RPC will have moved status to receiver_availability_pending
          const blockedByInspection = await isReceiverAvailabilityBlockedByInspection(orderId);
          if (!blockedByInspection && !order.receiverConfirmedAt) {
            try {
              const emailSent = await resendReceiverAvailabilityEmail(orderId);
              if (!emailSent) {
                console.warn("Failed to send receiver availability email for order:", orderId);
              }
            } catch (emailError) {
              console.error("Error sending receiver availability email:", emailError);
            }
          }
        }
      };

      // Run in small parallel batches so the browser stays responsive
      const BATCH = 4;
      for (let i = 0; i < selectedOrderIds.length; i += BATCH) {
        await Promise.all(selectedOrderIds.slice(i, i + BATCH).map(processSelection));
      }


      toast.success(`Successfully updated ${selectedOrderIds.length} order(s)`);
      setSelectedOrderIds([]);
      setDates([]);
      setNotes("");
      fetchPendingOrders();
    } catch (error: any) {
      console.error("Error updating availability:", error);
      toast.error(
        String(error?.message ?? "").toLowerCase().includes("tomorrow")
          ? "Please choose dates from tomorrow onwards."
          : String(error?.message ?? "").toLowerCase().includes("repair invoice")
          ? "Delivery dates can be chosen once the buyer's repair invoice has been paid."
          : "Failed to update availability",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const isDateDisabled = (date: Date) => {
    return isTodayOrEarlier(date) || date.getDay() === 5; // No today/past dates, no Fridays
  };

  return (
    <Layout>
      <div className="container mx-auto py-8 px-4 max-w-6xl">
        <div className="mb-8">
          <h1 className="text-3xl font-bold mb-2">Bulk Availability Confirmation</h1>
          <p className="text-muted-foreground">
            Select multiple orders and provide your availability dates for all of them at once
          </p>
        </div>

        <div className="grid md:grid-cols-2 gap-6">
          {/* Orders Selection */}
          <Card>
            <CardHeader>
              <CardTitle>Select Orders</CardTitle>
              <CardDescription>
                Choose the orders you want to confirm availability for
              </CardDescription>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <CardListSkeleton rows={3} label="Loading orders" />
              ) : orders.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No orders pending availability confirmation
                </p>
              ) : (
                <div className="space-y-3 max-h-[500px] overflow-y-auto">
                  {orders.map((order) => {
                    const key = `${order.id}-${order.displayRole}`;
                    const role = order.displayRole === 'sender' ? 'Sender' : 'Receiver';

                    return (
                      <div
                        key={key}
                        className="flex items-start space-x-3 p-3 border rounded-lg hover:bg-accent transition-colors"
                      >
                        <Checkbox
                          id={key}
                          checked={selectedOrderIds.includes(key)}
                          onCheckedChange={() => toggleOrderSelection(order.id, order.displayRole)}
                        />
                        <label
                          htmlFor={key}
                          className="flex-1 cursor-pointer text-sm"
                        >
                          <div className="flex items-center gap-2 mb-1">
                            <Package className="h-4 w-4 text-muted-foreground" />
                            <span className="font-medium">
                              {order.bikeBrand && order.bikeModel 
                                ? `${order.bikeBrand} ${order.bikeModel}`
                                : order.customerOrderNumber || "No bike info"}
                            </span>
                            <span className="text-xs text-muted-foreground">({role})</span>
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {order.sender?.name} → {order.receiver?.name}
                          </div>
                          {order.trackingNumber && (
                            <div className="text-xs text-muted-foreground">
                              Tracking: {order.trackingNumber}
                            </div>
                          )}
                          {order.customerOrderNumber && (
                            <div className="text-xs text-muted-foreground">
                              Order #{order.customerOrderNumber}
                            </div>
                          )}
                        </label>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Date Selection */}
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Select Your Available Dates</CardTitle>
                <CardDescription>
                  Choose at least 7 dates when you're available, from tomorrow onwards
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex justify-center">
                  <Calendar
                    mode="multiple"
                    selected={dates}
                    onSelect={(selectedDates) => {
                      if (selectedDates) {
                        setDates(selectedDates);
                      }
                    }}
                    disabled={isDateDisabled}
                    className="rounded-md border pointer-events-auto"
                  />
                </div>
                {dates.length > 0 && (
                  <div className="mt-4">
                    <p className="text-sm font-medium mb-2">
                      Selected dates ({dates.length}/7 minimum):
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {dates.map((date, index) => (
                        <div
                          key={index}
                          className="text-xs bg-primary/10 text-primary px-2 py-1 rounded"
                        >
                          {format(date, "MMM dd, yyyy")}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Additional Notes (Optional)</CardTitle>
              </CardHeader>
              <CardContent>
                <Textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Any special instructions or notes..."
                  rows={4}
                />
              </CardContent>
            </Card>

            <Button
              onClick={handleSubmit}
              disabled={isSubmitting || selectedOrderIds.length === 0 || dates.length < 7}
              className="w-full"
              size="lg"
            >
              {isSubmitting
                ? "Updating..."
                : `Confirm Availability for ${selectedOrderIds.length} Order(s)`}
            </Button>
          </div>
        </div>
      </div>
    </Layout>
  );
};

export default BulkAvailabilityPage;
