
import React, { useEffect, useState, useCallback } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Package, Printer, RotateCcw, Truck, Save, Pencil, Trash2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Textarea } from "@/components/ui/textarea";
import { format, isValid, parseISO } from "date-fns";
import { getOrderById, updateOrderSchedule, updateAdminOrderStatus, resendSenderAvailabilityEmail, resendReceiverAvailabilityEmail, createOrder, markOrderCollected, markOrderNotCollected } from "@/services/orderService";
import { createShipdayOrder, deleteShipdayJobs, cancelOrderWithShipday } from "@/services/shipdayService";
import { sendOrderCancellationEmails } from "@/services/emailService";
import { isReceiverAvailabilityBlockedByInspection } from "@/services/inspectionService";
import { wasHeldForRepairPayment } from "@/services/emailService";
import { Order, OrderStatus, CreateOrderFormData } from "@/types/order";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import IomBadges from "@/components/orders/IomBadges";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import Layout from "@/components/Layout";
import { toast } from "sonner";
import OrderHeader from "@/components/order-detail/OrderHeader";
import DateSelection from "@/components/order-detail/DateSelection";
import EmailDeliveryStatus from "@/components/order-detail/EmailDeliveryStatus";
import EditAvailabilityDialog from "@/components/order-detail/EditAvailabilityDialog";
import TrackingTimeline from "@/components/order-detail/TrackingTimeline";
import ItemDetails from "@/components/order-detail/ItemDetails";
import { StorageLocation } from "@/components/order-detail/StorageLocation";
import ContactDetails from "@/components/order-detail/ContactDetails";
import BoxBuyerCard from "@/components/order-detail/BoxBuyerCard";
import AltLocationDetails from "@/components/order-detail/AltLocationDetails";
import WorkAddressEditor from "@/components/order-detail/WorkAddressEditor";
import { canEditWorkAddress } from "@/lib/workAddressEdit";
import AdminContactEditor from "@/components/order-detail/AdminContactEditor";
import AdminTrackingEditor from "@/components/order-detail/AdminTrackingEditor";
import TrackingStepEditor from "@/components/order-detail/TrackingStepEditor";
import { canEditTracking } from "@/lib/trackingEdit";
import OrderServicesPanel from "@/components/order-detail/OrderServicesPanel";


import SchedulingButtons from "@/components/order-detail/SchedulingButtons";
import EmailResendButtons from "@/components/order-detail/EmailResendButtons";
import OrderComments from "@/components/order-detail/OrderComments";
import CustomerUpdatesCard from "@/components/order-detail/CustomerUpdatesCard";
import OrderTasksPanel from "@/components/tasks/OrderTasksPanel";
import TimeslotSelection from "@/components/order-detail/TimeslotSelection";
import { pollOrderUpdates } from "@/services/orderService";
import { isPollingPaused } from "@/lib/pollingPause";

import { supabase } from "@/integrations/supabase/client";
import { hasRole, getRoles } from "@/lib/roles";
import DriverPhotosSection from "@/components/orders/DriverPhotosSection";
import StopRecordSection from "@/components/orders/StopRecordSection";
import FailedVisitSection from "@/components/orders/FailedVisitSection";
import { mapDbOrderToOrderType } from "@/services/orderServiceUtils";
import { generateSingleOrderLabel } from "@/utils/labelUtils";
import { formatTimeslotWindow } from "@/utils/timeslotUtils";
import { useAuth } from "@/contexts/AuthContext";
import ChangeOrderOwner from "@/components/order-detail/ChangeOrderOwner";
import OrderInvoiceLinks from "@/components/order-detail/OrderInvoiceLinks";

const safeFormat = (date: Date | string | null | undefined, formatStr: string): string => {
  if (!date) return "";
  
  try {
    if (typeof date === 'string' && date.trim() === '') {
      return "";
    }
    
    let dateObj: Date;
    
    if (typeof date === 'string') {
      try {
        if (date.includes('T') || date.includes('-')) {
          dateObj = parseISO(date);
        } else {
          dateObj = new Date(date);
        }
      } catch (parseError) {
        console.warn("Failed to parse date string in OrderDetail:", date, parseError);
        return "Invalid date format";
      }
    } else {
      dateObj = date as Date;
    }
    
    // Enhanced date validation to prevent Invalid time value errors
    if (!dateObj || !(dateObj instanceof Date)) {
      console.warn("Invalid date detected in OrderDetail:", date);
      return "Invalid date";
    }
    
    // Check for NaN time value
    const timeValue = dateObj.getTime();
    if (isNaN(timeValue)) {
      console.warn("NaN time value detected in OrderDetail:", date);
      return "Invalid date";
    }
    
    // Check for extreme date values that might cause issues
    if (timeValue < -8640000000000000 || timeValue > 8640000000000000) {
      console.warn("Extreme date value detected in OrderDetail:", date, timeValue);
      return "Invalid date";
    }
    
    // Additional safety check for invalid time values by testing toISOString
    try {
      dateObj.toISOString();
    } catch (timeError) {
      console.error("Invalid time value in date object:", dateObj, timeError);
      return "Invalid time";
    }
    
    // Finally format the date
    try {
      return format(dateObj, formatStr);
    } catch (formatError) {
      console.error("Error formatting valid date:", dateObj, formatError);
      return "Format error";
    }
  } catch (error) {
    console.error("Error formatting date in OrderDetail:", error, date);
    return "Date error";
  }
};

// Editable Notes Section Component
const EditableNotesSection = ({ order, onUpdate }: { order: Order; onUpdate: () => void }) => {
  const [editingField, setEditingField] = useState<string | null>(null);
  const [deliveryInstructions, setDeliveryInstructions] = useState(order.deliveryInstructions || '');
  const [senderNotes, setSenderNotes] = useState(order.senderNotes || '');
  const [receiverNotes, setReceiverNotes] = useState(order.receiverNotes || '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDeliveryInstructions(order.deliveryInstructions || '');
    setSenderNotes(order.senderNotes || '');
    setReceiverNotes(order.receiverNotes || '');
  }, [order.deliveryInstructions, order.senderNotes, order.receiverNotes]);

  const handleSave = async (field: string) => {
    setSaving(true);
    const fieldMap: Record<string, { dbField: string; value: string }> = {
      deliveryInstructions: { dbField: 'delivery_instructions', value: deliveryInstructions },
      senderNotes: { dbField: 'sender_notes', value: senderNotes },
      receiverNotes: { dbField: 'receiver_notes', value: receiverNotes },
    };
    const { dbField, value } = fieldMap[field];
    const { error } = await supabase
      .from('orders')
      .update({ [dbField]: value || null })
      .eq('id', order.id);
    setSaving(false);
    if (error) {
      toast.error(`Couldn't save your changes — ${error.message}`);
    } else {
      toast.success('Notes updated');
      setEditingField(null);
      onUpdate();
    }
  };

  const renderField = (label: string, fieldKey: string, value: string, setValue: (v: string) => void) => (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-medium">{label}</h4>
        {editingField !== fieldKey ? (
          <Button variant="ghost" size="sm" onClick={() => setEditingField(fieldKey)}>
            <Pencil className="h-3.5 w-3.5 mr-1" /> Edit
          </Button>
        ) : (
          <Button variant="default" size="sm" onClick={() => handleSave(fieldKey)} disabled={saving}>
            <Save className="h-3.5 w-3.5 mr-1" /> {saving ? 'Saving...' : 'Save'}
          </Button>
        )}
      </div>
      {editingField === fieldKey ? (
        <Textarea value={value} onChange={(e) => setValue(e.target.value)} rows={3} />
      ) : (
        <div className="bg-muted p-3 rounded-md min-h-[40px]">
          <p className={value ? "text-sm whitespace-pre-wrap" : "text-sm text-muted-foreground"}>
            {value || 'No notes'}
          </p>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      <h3 className="text-lg font-semibold">Notes & Instructions</h3>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {renderField('Delivery Instructions', 'deliveryInstructions', deliveryInstructions, setDeliveryInstructions)}
        {renderField('Sender Notes', 'senderNotes', senderNotes, setSenderNotes)}
        {renderField('Receiver Notes', 'receiverNotes', receiverNotes, setReceiverNotes)}
      </div>
    </div>
  );
};

const OrderDetail = () => {
  const { id } = useParams<{ id: string }>();
  const { userProfile } = useAuth();
  const [order, setOrder] = useState<Order | null>(null);
  const pendingOrderRef = React.useRef<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedPickupDate, setSelectedPickupDate] = useState<string | null>(null);
  const [selectedDeliveryDate, setSelectedDeliveryDate] = useState<string | null>(null);
  const [pickupTime, setPickupTime] = useState<string>("09:00");
  const [deliveryTime, setDeliveryTime] = useState<string>("12:00");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResendingEmail, setIsResendingEmail] = useState<{sender: boolean; receiver: boolean}>({ sender: false, receiver: false });
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [selectedStatus, setSelectedStatus] = useState<OrderStatus | null>(null);
  const [bookingCustomer, setBookingCustomer] = useState<{ name?: string; email?: string } | null>(null);
  const [creatingReturn, setCreatingReturn] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [removingFromShipday, setRemovingFromShipday] = useState(false);
  const navigate = useNavigate();
  
  const [pickupDatePicker, setPickupDatePicker] = useState<Date | undefined>(undefined);
  const [deliveryDatePicker, setDeliveryDatePicker] = useState<Date | undefined>(undefined);

  useEffect(() => {
    const uid = order?.user_id;
    if (!uid) {
      setBookingCustomer(null);
      return;
    }
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('name, email')
        .eq('id', uid)
        .maybeSingle();
      if (!cancelled && !error && data) {
        setBookingCustomer({ name: data.name || undefined, email: data.email || undefined });
      }
    })();
    return () => { cancelled = true; };
  }, [order?.user_id]);

  // Reset conflicting states when switching between selection methods
  const resetPickupStates = () => {
    setSelectedPickupDate(null);
    setPickupDatePicker(undefined);
  };

  const resetDeliveryStates = () => {
    setSelectedDeliveryDate(null);
    setDeliveryDatePicker(undefined);
  };

  useEffect(() => {
    const fetchOrderDetails = async () => {
      if (!id) return;
      
      try {
        setLoading(true);
        const fetchedOrder = await getOrderById(id);
        
        if (fetchedOrder) {
          setOrder(fetchedOrder);
          setSelectedStatus(fetchedOrder.status);
          
          if (fetchedOrder.scheduledPickupDate) {
            try {
              const pickupDate = new Date(fetchedOrder.scheduledPickupDate);
              if (!isNaN(pickupDate.getTime())) {
                setSelectedPickupDate(pickupDate.toISOString());
                setPickupDatePicker(pickupDate);
              } else {
                console.warn("Invalid scheduledPickupDate detected:", fetchedOrder.scheduledPickupDate);
              }
            } catch (err) {
              console.error("Error parsing scheduledPickupDate:", err);
            }
          }
          
          if (fetchedOrder.scheduledDeliveryDate) {
            try {
              const deliveryDate = new Date(fetchedOrder.scheduledDeliveryDate);
              if (!isNaN(deliveryDate.getTime())) {
                setSelectedDeliveryDate(deliveryDate.toISOString());
                setDeliveryDatePicker(deliveryDate);
              } else {
                console.warn("Invalid scheduledDeliveryDate detected:", fetchedOrder.scheduledDeliveryDate);
              }
            } catch (err) {
              console.error("Error parsing scheduledDeliveryDate:", err);
            }
          }
        } else {
          setError("Order not found");
        }
      } catch (err) {
        console.error("Error fetching order:", err);
        setError("Failed to load order details");
      } finally {
        setLoading(false);
      }
    };

    fetchOrderDetails();
  }, [id]);

  useEffect(() => {
    if (order?.id) {
      const cleanup = pollOrderUpdates(order.id, (updatedOrder) => {
        // Don't disturb the page while a dialog is open (it steals focus from inputs)
        const modalOpen = isPollingPaused() || (typeof document !== "undefined" &&
          document.querySelector('[role="dialog"][data-state="open"]') !== null);
        if (modalOpen) {
          pendingOrderRef.current = updatedOrder;
          return;
        }

        setOrder((prev) => {
          try {
            if (prev && JSON.stringify(prev) === JSON.stringify(updatedOrder)) return prev;
          } catch {
            // fall through and accept the update
          }
          return updatedOrder;
        });
      }, 5000); // Poll every 5 seconds

      return cleanup;
    }
  }, [order?.id]);

  // Apply the last skipped update once every dialog has closed
  useEffect(() => {
    const flush = setInterval(() => {
      if (!pendingOrderRef.current) return;
      const modalOpen = isPollingPaused() ||
        document.querySelector('[role="dialog"][data-state="open"]') !== null;
      if (modalOpen) return;

      const pending = pendingOrderRef.current;
      pendingOrderRef.current = null;
      setOrder(pending);
    }, 1000);
    return () => clearInterval(flush);
  }, []);


  const handleSchedulePickup = async () => {
    if (!id || !selectedPickupDate) {
      toast.error("Pick a collection date before scheduling.");
      return;
    }

    try {
      setIsSubmitting(true);
      
      const pickupDateTime = new Date(selectedPickupDate);
      const [pickupHours, pickupMinutes] = pickupTime.split(':').map(Number);
      pickupDateTime.setUTCHours(pickupHours, pickupMinutes, 0);
      
      const updatedOrder = await updateOrderSchedule(
        id, 
        pickupDateTime,
        undefined
      );
      
      if (!updatedOrder) {
        throw new Error("Failed to update order schedule");
      }

      const shipdayResponse = await createShipdayOrder(id, 'pickup');
      
      if (shipdayResponse) {
        setOrder(updatedOrder);
        toast.success("Pickup has been scheduled and shipment created successfully");
      } else {
        setOrder(updatedOrder);
        toast.warning("Pickup scheduled but failed to create shipment");
      }
    } catch (error) {
      console.error("Error scheduling pickup:", error);
      toast.error(`Couldn't schedule the collection: ${error instanceof Error ? error.message : "please try again in a moment"}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleScheduleDelivery = async () => {
    if (!id) {
      toast.error("We've lost track of this order. Refresh the page and try again.");
      return;
    }

    try {
      setIsSubmitting(true);
      
      let deliveryDateTime: Date;
      
      // Handle direct date picker for 'collected' status
      if (order?.status === 'collected' && deliveryDatePicker) {
        deliveryDateTime = new Date(deliveryDatePicker);
        const [deliveryHours, deliveryMinutes] = deliveryTime.split(':').map(Number);
        deliveryDateTime.setUTCHours(deliveryHours, deliveryMinutes, 0);
      } else if (selectedDeliveryDate) {
        deliveryDateTime = new Date(selectedDeliveryDate);
        const [deliveryHours, deliveryMinutes] = deliveryTime.split(':').map(Number);
        deliveryDateTime.setUTCHours(deliveryHours, deliveryMinutes, 0);
      } else {
        toast.error("Pick a delivery date before scheduling.");
        setIsSubmitting(false);
        return;
      }
      
      // For collected orders, reuse the existing pickup date
      let pickupDateTime = undefined;
      if (order?.status === 'collected' && order.scheduledPickupDate) {
        pickupDateTime = new Date(order.scheduledPickupDate);
      }

      if (order?.scheduledPickupDate) {
        const existingPickupDate = new Date(order.scheduledPickupDate);
        if (deliveryDateTime <= existingPickupDate) {
          toast.error("Delivery has to happen on or after the collection date — please adjust one of them.");
          setIsSubmitting(false);
          return;
        }
      }
      
      const updatedOrder = await updateOrderSchedule(
        id,
        pickupDateTime, // Pass existing pickup date for collected orders
        deliveryDateTime
      );
      
      if (!updatedOrder) {
        throw new Error("Failed to update order schedule");
      }

      const shipdayResponse = await createShipdayOrder(id, 'delivery');
      
      if (shipdayResponse) {
        setOrder(updatedOrder);
        toast.success("Delivery has been scheduled and shipment created successfully");
      } else {
        setOrder(updatedOrder);
        toast.warning("Delivery scheduled but failed to create shipment");
      }
    } catch (error) {
      console.error("Error scheduling delivery:", error);
      toast.error(`Couldn't schedule the delivery: ${error instanceof Error ? error.message : "please try again in a moment"}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleScheduleOrder = async () => {
    if (!id || !selectedPickupDate || !selectedDeliveryDate) {
      toast.error("Please select both pickup and delivery dates");
      return;
    }

    const pickupDateTime = new Date(selectedPickupDate);
    const deliveryDateTime = new Date(selectedDeliveryDate);

    if (deliveryDateTime <= pickupDateTime) {
      toast.error("Delivery date must be after the pickup date");
      return;
    }

    try {
      setIsSubmitting(true);
      
      // Create dates at noon in local timezone to preserve the selected date
      const pickupDateOnly = new Date(pickupDateTime.getFullYear(), pickupDateTime.getMonth(), pickupDateTime.getDate(), 12, 0, 0, 0);
      
      const deliveryDateOnly = new Date(deliveryDateTime.getFullYear(), deliveryDateTime.getMonth(), deliveryDateTime.getDate(), 12, 0, 0, 0);
      
      const updatedOrder = await updateOrderSchedule(
        id, 
        pickupDateOnly,
        deliveryDateOnly
      );
      
      if (!updatedOrder) {
        throw new Error("Failed to update order schedule");
      }

      // Save timeslots separately
      const { error: timeslotError } = await supabase
        .from('orders')
        .update({ 
          pickup_timeslot: pickupTime,
          delivery_timeslot: deliveryTime 
        })
        .eq('id', id);

      if (timeslotError) {
        console.error("Error saving timeslots:", timeslotError);
        // Continue anyway, main scheduling worked
      }

      const shipdayResponse = await createShipdayOrder(id);
      
      if (shipdayResponse) {
        setOrder(updatedOrder);
        toast.success("Order has been scheduled and shipments created successfully");
      } else {
        setOrder(updatedOrder);
        toast.warning("Order scheduled but failed to create shipments");
      }
    } catch (error) {
      console.error("Error scheduling order:", error);
      toast.error(`Failed to schedule order: ${error instanceof Error ? error.message : "Unknown error"}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSetCollectionDate = async () => {
    if (!id) return;

    try {
      setIsSubmitting(true);
      
      let pickupDateTime = undefined;
      
      console.log("=== SET COLLECTION DATE DEBUG ===");
      console.log("selectedPickupDate:", selectedPickupDate);
      console.log("pickupDatePicker:", pickupDatePicker);
      
      // Check for pickup date from either dropdown selection or date picker
      if (selectedPickupDate) {
        const tempDate = new Date(selectedPickupDate);
        console.log("Using selectedPickupDate, tempDate:", tempDate);
        console.log("tempDate components:", {
          year: tempDate.getFullYear(),
          month: tempDate.getMonth(),
          date: tempDate.getDate()
        });
        // Create date using local constructor to preserve the selected date
        pickupDateTime = new Date(tempDate.getFullYear(), tempDate.getMonth(), tempDate.getDate(), 12, 0, 0, 0);
        console.log("pickupDateTime after creation:", pickupDateTime);
      } else if (pickupDatePicker) {
        console.log("Using pickupDatePicker:", pickupDatePicker);
        console.log("pickupDatePicker components:", {
          year: pickupDatePicker.getFullYear(),
          month: pickupDatePicker.getMonth(),
          date: pickupDatePicker.getDate()
        });
        // Create date using UTC constructor to avoid timezone shifts
        pickupDateTime = new Date(pickupDatePicker.getFullYear(), pickupDatePicker.getMonth(), pickupDatePicker.getDate(), 12, 0, 0, 0);
        console.log("pickupDateTime after creation:", pickupDateTime);
      }

      if (!pickupDateTime) {
        toast.error("Please select a collection date");
        return;
      }
      
      // Prepare update object - ONLY update pickup date, no status changes
      const updateData: any = {
        scheduled_pickup_date: pickupDateTime.toISOString(),
        updated_at: new Date().toISOString()
      };
      
      // Only update timeslot if one doesn't exist
      if (!order?.pickupTimeslot) {
        updateData.pickup_timeslot = null;
      }
      
      const { data, error } = await supabase
        .from('orders')
        .update(updateData)
        .eq('id', id)
        .select()
        .single();
      
      if (error) throw error;
      
      const mappedOrder = mapDbOrderToOrderType(data);
      setOrder(mappedOrder);
      
      toast.success("Collection date set successfully");
    } catch (error) {
      console.error("Error setting collection date:", error);
      toast.error(`Failed to set collection date: ${error instanceof Error ? error.message : "Unknown error"}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSetDeliveryDate = async () => {
    if (!id) return;

    try {
      setIsSubmitting(true);
      
      let deliveryDateTime = undefined;
      
      // Check for delivery date from either dropdown selection or date picker
      if (selectedDeliveryDate) {
        const tempDate = new Date(selectedDeliveryDate);
        // Create date using local constructor to preserve the selected date
        deliveryDateTime = new Date(tempDate.getFullYear(), tempDate.getMonth(), tempDate.getDate(), 12, 0, 0, 0);
      } else if (deliveryDatePicker) {
        // Create date using UTC constructor to avoid timezone shifts
        deliveryDateTime = new Date(deliveryDatePicker.getFullYear(), deliveryDatePicker.getMonth(), deliveryDatePicker.getDate(), 12, 0, 0, 0);
      }

      if (!deliveryDateTime) {
        toast.error("Please select a delivery date");
        return;
      }
      
      // Prepare update object - ONLY update delivery date, no status changes
      const updateData: any = {
        scheduled_delivery_date: deliveryDateTime.toISOString(),
        updated_at: new Date().toISOString()
      };
      
      // Only update timeslot if one doesn't exist
      if (!order?.deliveryTimeslot) {
        updateData.delivery_timeslot = null;
      }
      
      const { data, error } = await supabase
        .from('orders')
        .update(updateData)
        .eq('id', id)
        .select()
        .single();
      
      if (error) throw error;
      
      const mappedOrder = mapDbOrderToOrderType(data);
      setOrder(mappedOrder);
      
      toast.success("Delivery date set successfully");
    } catch (error) {
      console.error("Error setting delivery date:", error);
      toast.error(`Failed to set delivery date: ${error instanceof Error ? error.message : "Unknown error"}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const computeRevertStatus = (includeCollected: boolean): OrderStatus => {
    const senderSet = Array.isArray(order?.pickupDate) && (order!.pickupDate as Date[]).length > 0;
    const receiverSet = Array.isArray(order?.deliveryDate) && (order!.deliveryDate as Date[]).length > 0;
    if (includeCollected && order?.status === 'collected') return 'collected';
    if (senderSet && receiverSet) return 'scheduled_dates_pending';
    if (!senderSet) return 'sender_availability_pending';
    return 'receiver_availability_pending';
  };

  const handleResetPickupDate = async () => {
    try {
      setIsSubmitting(true);

      const { error } = await supabase
        .from('orders')
        .update({
          scheduled_pickup_date: null,
          pickup_timeslot: null,
          status: computeRevertStatus(false),
          updated_at: new Date().toISOString()
        })
        .eq('id', id);

      if (error) throw error;

      // Update local state
      setPickupDatePicker(undefined);
      setSelectedPickupDate(null);
      setPickupTime("09:00");
      
      // Refresh order data
      if (id) {
        const updatedOrder = await getOrderById(id);
        if (updatedOrder) {
          setOrder(updatedOrder);
        }
      }
      
      toast.success("Collection date and timeslot reset");
    } catch (error) {
      console.error("Error resetting pickup date:", error);
      toast.error("Failed to reset collection date");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetDeliveryDate = async () => {
    try {
      setIsSubmitting(true);
      
      const { error } = await supabase
        .from('orders')
        .update({
          scheduled_delivery_date: null,
          delivery_timeslot: null,
          status: computeRevertStatus(true),
          updated_at: new Date().toISOString()
        })
        .eq('id', id);

      if (error) throw error;

      // Update local state
      setDeliveryDatePicker(undefined);
      setSelectedDeliveryDate(null);
      setDeliveryTime("09:00");
      
      // Refresh order data
      if (id) {
        const updatedOrder = await getOrderById(id);
        if (updatedOrder) {
          setOrder(updatedOrder);
        }
      }
      
      toast.success("Delivery date and timeslot reset");
    } catch (error) {
      console.error("Error resetting delivery date:", error);
      toast.error("Failed to reset delivery date");
    } finally {
      setIsSubmitting(false);
    }
  };

  const [editDatesSide, setEditDatesSide] = useState<'sender' | 'receiver' | null>(null);

  const handleResetSenderAvailability = async () => {
    if (!id) return;
    try {
      setIsSubmitting(true);
      const { error } = await supabase
        .from('orders')
        .update({
          pickup_date: null,
          sender_confirmed_at: null,
          sender_notes: null,
          status: 'sender_availability_pending',
          updated_at: new Date().toISOString()
        })
        .eq('id', id);

      if (error) throw error;
      
      // Resend availability email
      await resendSenderAvailabilityEmail(id);
      
      toast.success("Sender availability reset. Email sent.");
      // Refresh order
      const updatedOrder = await getOrderById(id);
      if (updatedOrder) setOrder(updatedOrder);
    } catch (error) {
      console.error("Error resetting sender availability:", error);
      toast.error("Failed to reset sender availability");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetReceiverAvailability = async () => {
    if (!id) return;
    try {
      setIsSubmitting(true);
      const { error } = await supabase
        .from('orders')
        .update({
          delivery_date: null,
          receiver_confirmed_at: null,
          receiver_notes: null,
          status: 'receiver_availability_pending',
          updated_at: new Date().toISOString()
        })
        .eq('id', id);

      if (error) throw error;

      // Defer the email if the bike still needs inspection.
      const blocked = await isReceiverAvailabilityBlockedByInspection(id);
      if (blocked) {
        toast.success("Receiver availability reset. Email deferred until inspection is complete.");
      } else {
        await resendReceiverAvailabilityEmail(id);
        toast.success("Receiver availability reset. Email sent.");
      }
      // Refresh order
      const updatedOrder = await getOrderById(id);
      if (updatedOrder) setOrder(updatedOrder);
    } catch (error) {
      console.error("Error resetting receiver availability:", error);
      toast.error("Failed to reset receiver availability");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAddPickupToShipday = async () => {
    console.log("handleAddPickupToShipday called", { id, isSubmitting });
    if (!id) return;
    
    try {
      setIsSubmitting(true);
      console.log("About to call createShipdayOrder for pickup");
      
      const shipdayResponse = await createShipdayOrder(id, 'pickup');
      console.log("Shipday pickup response:", shipdayResponse);
      
      if (shipdayResponse) {
        toast.success("Collection added to Shipday successfully");
      } else {
        toast.error("Failed to add collection to Shipday");
      }
    } catch (error) {
      console.error("Error adding collection to Shipday:", error);
      toast.error(`Failed to add collection to Shipday: ${error instanceof Error ? error.message : "Unknown error"}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAddDeliveryToShipday = async () => {
    console.log("handleAddDeliveryToShipday called", { id, isSubmitting });
    if (!id) return;
    
    try {
      setIsSubmitting(true);
      console.log("About to call createShipdayOrder for delivery");
      
      const shipdayResponse = await createShipdayOrder(id, 'delivery');
      console.log("Shipday delivery response:", shipdayResponse);
      
      if (shipdayResponse) {
        toast.success("Delivery added to Shipday successfully");
      } else {
        toast.error("Failed to add delivery to Shipday");
      }
    } catch (error) {
      console.error("Error adding delivery to Shipday:", error);
      toast.error(`Failed to add delivery to Shipday: ${error instanceof Error ? error.message : "Unknown error"}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateShipment = async () => {
    if (!id) return;
    
    try {
      setIsSubmitting(true);
      
      const jobType = order?.status === 'collection_scheduled' ? 'pickup' : 'delivery';
      
      const shipdayResponse = await createShipdayOrder(id, jobType);
      
      if (shipdayResponse) {
        toast.success(`${jobType === 'pickup' ? 'Collection' : 'Delivery'} shipment created successfully`);
      } else {
        toast.error(`Failed to create ${jobType} shipment`);
      }
    } catch (error) {
      console.error("Error creating shipment:", error);
      toast.error(`Failed to create shipment: ${error instanceof Error ? error.message : "Unknown error"}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAdminScheduleOrder = async () => {
    if (!id || !pickupDatePicker || !deliveryDatePicker) {
      toast.error("Please select both pickup and delivery dates");
      return;
    }

    try {
      setIsSubmitting(true);
      
      // Create dates preserving the selected date without timezone shifts
      console.log("=== ADMIN SCHEDULE ORDER DEBUG ===");
      console.log("pickupDatePicker raw:", pickupDatePicker);
      console.log("pickupDatePicker components:", {
        year: pickupDatePicker.getFullYear(),
        month: pickupDatePicker.getMonth(),
        date: pickupDatePicker.getDate()
      });
      
      const pickupDateTime = new Date(pickupDatePicker.getFullYear(), pickupDatePicker.getMonth(), pickupDatePicker.getDate());
      console.log("pickupDateTime after creation:", pickupDateTime);
      const [pickupHours, pickupMinutes] = pickupTime.split(':').map(Number);
      pickupDateTime.setHours(pickupHours, pickupMinutes, 0);
      console.log("pickupDateTime after setting hours:", pickupDateTime);
      console.log("pickupDateTime ISO:", pickupDateTime.toISOString());
      
      console.log("deliveryDatePicker raw:", deliveryDatePicker);
      console.log("deliveryDatePicker components:", {
        year: deliveryDatePicker.getFullYear(),
        month: deliveryDatePicker.getMonth(),
        date: deliveryDatePicker.getDate()
      });
      
      const deliveryDateTime = new Date(deliveryDatePicker.getFullYear(), deliveryDatePicker.getMonth(), deliveryDatePicker.getDate());
      console.log("deliveryDateTime after creation:", deliveryDateTime);
      const [deliveryHours, deliveryMinutes] = deliveryTime.split(':').map(Number);
      deliveryDateTime.setHours(deliveryHours, deliveryMinutes, 0);
      console.log("deliveryDateTime after setting hours:", deliveryDateTime);
      console.log("deliveryDateTime ISO:", deliveryDateTime.toISOString());
      
      const updatedOrder = await updateOrderSchedule(
        id, 
        pickupDateTime, 
        deliveryDateTime
      );
      
      if (!updatedOrder) {
        throw new Error("Failed to update order schedule");
      }
      
      const shipdayResponse = await createShipdayOrder(id);
      
      if (shipdayResponse) {
        setOrder(updatedOrder);
        toast.success("Order has been scheduled and shipments created successfully");
      } else {
        setOrder(updatedOrder);
        toast.warning("Order scheduled but failed to create shipments in Shipday");
      }
    } catch (error) {
      console.error("Error scheduling order:", error);
      toast.error(`Failed to schedule order: ${error instanceof Error ? error.message : "Unknown error"}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAdminSchedulePickup = async () => {
    if (!id || !pickupDatePicker) {
      toast.error("Please select pickup date");
      return;
    }

    try {
      setIsSubmitting(true);
      
      // Create date preserving the selected date without timezone shifts
      console.log("=== ADMIN SCHEDULE PICKUP DEBUG ===");
      console.log("pickupDatePicker raw:", pickupDatePicker);
      console.log("pickupDatePicker components:", {
        year: pickupDatePicker.getFullYear(),
        month: pickupDatePicker.getMonth(),
        date: pickupDatePicker.getDate()
      });
      
      const pickupDateTime = new Date(pickupDatePicker.getFullYear(), pickupDatePicker.getMonth(), pickupDatePicker.getDate());
      console.log("pickupDateTime after creation:", pickupDateTime);
      const [pickupHours, pickupMinutes] = pickupTime.split(':').map(Number);
      pickupDateTime.setHours(pickupHours, pickupMinutes, 0);
      console.log("pickupDateTime after setting hours:", pickupDateTime);
      console.log("pickupDateTime ISO:", pickupDateTime.toISOString());
      
      const updatedOrder = await updateOrderSchedule(
        id, 
        pickupDateTime, 
        undefined // No delivery date
      );
      
      if (!updatedOrder) {
        throw new Error("Failed to update order schedule");
      }
      
      const shipdayResponse = await createShipdayOrder(id, 'pickup');
      
      if (shipdayResponse) {
        setOrder(updatedOrder);
        toast.success("Collection has been scheduled and shipment created successfully");
      } else {
        setOrder(updatedOrder);
        toast.warning("Collection scheduled but failed to create shipment in Shipday");
      }
    } catch (error) {
      console.error("Error scheduling pickup:", error);
      toast.error(`Failed to schedule pickup: ${error instanceof Error ? error.message : "Unknown error"}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAdminScheduleDelivery = async () => {
    if (!id || !deliveryDatePicker) {
      toast.error("Please select delivery date");
      return;
    }

    try {
      setIsSubmitting(true);
      
      // Create date preserving the selected date without timezone shifts
      const deliveryDateTime = new Date(deliveryDatePicker.getFullYear(), deliveryDatePicker.getMonth(), deliveryDatePicker.getDate());
      const [deliveryHours, deliveryMinutes] = deliveryTime.split(':').map(Number);
      deliveryDateTime.setHours(deliveryHours, deliveryMinutes, 0);
      
      // Preserve existing pickup date if available
      let pickupDateTime = undefined;
      if (order?.scheduledPickupDate) {
        pickupDateTime = new Date(order.scheduledPickupDate);
      }
      
      const updatedOrder = await updateOrderSchedule(
        id,
        pickupDateTime, // Preserve existing pickup
        deliveryDateTime
      );
      
      if (!updatedOrder) {
        throw new Error("Failed to update order schedule");
      }
      
      const shipdayResponse = await createShipdayOrder(id, 'delivery');
      
      if (shipdayResponse) {
        setOrder(updatedOrder);
        toast.success("Delivery has been scheduled and shipment created successfully");
      } else {
        setOrder(updatedOrder);
        toast.warning("Delivery scheduled but failed to create shipment in Shipday");
      }
    } catch (error) {
      console.error("Error scheduling delivery:", error);
      toast.error(`Failed to schedule delivery: ${error instanceof Error ? error.message : "Unknown error"}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  /**
   * Flag the bike as physically collected and, if the buyer still hasn't given
   * delivery dates, ask them for them (deferred while the bike is in the workshop).
   */
  const handleMarkCollected = async () => {
    if (!id) return;
    if (order?.orderCollected) {
      toast.info("This bike is already marked as collected");
      return;
    }

    try {
      setStatusUpdating(true);

      const updated = await markOrderCollected(id);
      if (!updated) throw new Error("Couldn't mark the bike as collected");

      setOrder(updated);
      setSelectedStatus('collected');

      const receiverDatesSet =
        !!updated.receiverConfirmedAt ||
        (Array.isArray(updated.deliveryDate) && updated.deliveryDate.length > 0);

      if (receiverDatesSet) {
        toast.success("Bike marked as collected");
      } else {
        const blocked = await isReceiverAvailabilityBlockedByInspection(id);
        if (blocked) {
          toast.success("Bike marked as collected. Delivery dates email deferred until inspection is complete.");
        } else {
          await resendReceiverAvailabilityEmail(id);
          toast.success("Bike marked as collected. Delivery dates email sent to the receiver.");
        }
      }
    } catch (error) {
      console.error("Error marking order collected:", error);
      toast.error(`Failed to mark as collected: ${error instanceof Error ? error.message : "Unknown error"}`);
    } finally {
      setStatusUpdating(false);
    }
  };

  /**
   * Reverse a mistaken collection: unset the flag, free any van/bay allocation
   * and smart-revert the status to where the order actually stands.
   */
  const handleMarkNotCollected = async () => {
    if (!id) return;
    if (!order?.orderCollected) {
      toast.info("This bike isn't marked as collected");
      return;
    }

    try {
      setStatusUpdating(true);

      const updated = await markOrderNotCollected(id);
      if (!updated) throw new Error("Couldn't mark the bike as not collected");

      setOrder(updated);
      setSelectedStatus(updated.status);
      toast.success("Bike marked as not collected. Van/bay allocation cleared.");
    } catch (error) {
      console.error("Error marking order not collected:", error);
      toast.error(`Failed to mark as not collected: ${error instanceof Error ? error.message : "Unknown error"}`);
    } finally {
      setStatusUpdating(false);
    }
  };

  const handleStatusChange = async (newStatus: OrderStatus) => {
    if (!id || !newStatus || newStatus === order?.status) return;

    // Picking "Collected" must actually mark the bike as collected, not just relabel it.
    if (newStatus === 'collected') {
      await handleMarkCollected();
      return;
    }

    try {
      setStatusUpdating(true);
      
      
      // Handle cancellation with Shipday deletion and email notifications
      if (newStatus === 'cancelled') {
        // Warn when this job has already been billed so staff issue a credit note.
        const { data: links } = await supabase
          .from('order_invoice_links' as any)
          .select('quickbooks_invoice_number, invoice_date')
          .eq('order_id', id);
        if (links && links.length > 0) {
          const list = (links as any[]).map((l) => `#${l.quickbooks_invoice_number || '?'}${l.invoice_date ? ` (${l.invoice_date})` : ''}`).join(', ');
          const ok = window.confirm(
            `This job has already been invoiced on invoice ${list}.\n\nIf you cancel it, issue a credit note in QuickBooks so the customer isn't charged. Cancel anyway?`
          );
          if (!ok) return;
        }
        // Server-side cancel: deletes every Shipday leg, clears the ids and
        // stamps a cancellation marker so the backfill can't re-create jobs.
        let result = await cancelOrderWithShipday(id);

        if (!result.success) {
          const proceed = window.confirm(
            `${result.error || "Couldn't remove this order from Shipday."}\n\nCancel the order anyway? You'll need to delete the job in Shipday manually.`
          );
          if (!proceed) {
            toast.error(result.error || "Order not cancelled — Shipday cleanup failed");
            return;
          }
          result = await cancelOrderWithShipday(id, true);
          if (!result.success) {
            throw new Error(result.error || "Failed to cancel order");
          }
        }

        // Try to send cancellation emails
        let emailSuccess = false;
        try {
          const emailResults = await sendOrderCancellationEmails(id);
          const emailsSent = Object.values(emailResults).filter(Boolean).length;
          if (emailsSent > 0) {
            emailSuccess = true;
          }
        } catch (emailError) {
          console.error("Error sending cancellation emails:", emailError);
          toast.warning("Failed to send some cancellation emails");
        }

        if (result.order) {
          const mappedOrder = mapDbOrderToOrderType(result.order);
          setOrder(mappedOrder);
        }
        setSelectedStatus(newStatus);

        const parts = ["Order cancelled"];
        if (result.shipdayCleared) parts.push("Shipday jobs removed");
        if (emailSuccess) parts.push("notifications sent");
        toast.success(parts.join(", "));

        if (!result.shipdayCleared) {
          toast.warning("Shipday jobs may still be live — remove them in Shipday");
        }
      } else {
        // Handle other status changes normally
        let updatedOrder;
        
        if (newStatus === 'scheduled_dates_pending') {
          const { data, error } = await supabase
            .from('orders')
            .update({ 
              status: newStatus,
              scheduled_pickup_date: null,
              scheduled_delivery_date: null,
              scheduled_at: null
            })
            .eq('id', id)
            .select()
            .single();
            
          if (error) throw error;
          updatedOrder = data;
        } else {
          updatedOrder = await updateAdminOrderStatus(id, newStatus);
        }
        
        if (updatedOrder) {
          const mappedOrder = mapDbOrderToOrderType(updatedOrder);
          setOrder(mappedOrder);
          setSelectedStatus(newStatus);
          
          toast.success(`Status updated to ${newStatus}`);
        }
      }
    } catch (error) {
      console.error("Error updating status:", error);
      toast.error(`Failed to update status: ${error instanceof Error ? error.message : "Unknown error"}`);
    } finally {
      setStatusUpdating(false);
    }
  };

  const handleResendSenderEmail = async () => {
    if (!id) return;
    
    try {
      setIsResendingEmail(prev => ({ ...prev, sender: true }));
      const success = await resendSenderAvailabilityEmail(id);
      
      if (success) {
        toast.success("Email resent to sender successfully");
      } else {
        toast.error("Failed to resend email to sender");
      }
    } catch (error) {
      console.error("Error resending sender email:", error);
      toast.error(`Failed to resend email: ${error instanceof Error ? error.message : "Unknown error"}`);
    } finally {
      setIsResendingEmail(prev => ({ ...prev, sender: false }));
    }
  };

  const handleResendReceiverEmail = async () => {
    if (!id) return;
    
    try {
      setIsResendingEmail(prev => ({ ...prev, receiver: true }));

      const blocked = await isReceiverAvailabilityBlockedByInspection(id);
      if (blocked) {
        toast.error("Cannot send availability email: bike is awaiting inspection or repair. It will be sent automatically once inspection is complete.");
        return;
      }

      const success = await resendReceiverAvailabilityEmail(id);
      
      if (success) {
        toast.success("Email resent to receiver successfully");
      } else if (wasHeldForRepairPayment(id)) {
        toast.error("Not sent: the customer's repair invoice hasn't been paid yet. Delivery dates will be requested automatically once it's paid.");
      } else {
        toast.error("Failed to resend email to receiver");
      }
    } catch (error) {
      console.error("Error resending receiver email:", error);
      toast.error(`Failed to resend email: ${error instanceof Error ? error.message : "Unknown error"}`);
    } finally {
      setIsResendingEmail(prev => ({ ...prev, receiver: false }));
    }
  };

  // Only block the page on first load; background reloads must not tear down open pop-ups
  if (loading && (!order || order.id !== id)) {
    return (
      <Layout>
        <div className="flex items-center justify-center min-h-[60vh]">
          <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-primary"></div>
        </div>
      </Layout>
    );
  }

  if (error || !order) {
    return (
      <Layout>
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
          <h2 className="text-xl font-semibold text-red-600">{error || "Order not found"}</h2>
          <Button asChild>
            <Link to="/dashboard">
              <ArrowLeft className="mr-2" />
              Return to Dashboard
            </Link>
          </Button>
        </div>
      </Layout>
    );
  }

  const itemName = `${order.bikeBrand || ""} ${order.bikeModel || ""}`.trim() || "Bike";

  const handleCreateReturn = async () => {
    if (!order || creatingReturn) return;
    setCreatingReturn(true);
    try {
      const returnData: CreateOrderFormData = {
        sender: {
          name: order.receiver.name,
          email: order.receiver.email,
          phone: order.receiver.phone,
          address: { ...order.receiver.address },
        },
        receiver: {
          name: order.sender.name,
          email: order.sender.email,
          phone: order.sender.phone,
          address: { ...order.sender.address },
        },
        bikes: order.bikes || [{ brand: order.bikeBrand || '', model: order.bikeModel || '', type: order.bikeType || '' }],
        bikeQuantity: order.bikeQuantity || 1,
        bikeBrand: order.bikeBrand,
        bikeModel: order.bikeModel,
        bikeType: order.bikeType,
        customerOrderNumber: order.customerOrderNumber ? `${order.customerOrderNumber}-RETURN` : undefined,
        needsPaymentOnCollection: false,
        isBikeSwap: false,
        isEbayOrder: false,
        needsInspection: false,
      };
      const newOrder = await createOrder(returnData);
      toast.success("Return order created", {
        action: {
          label: "View Order",
          onClick: () => navigate(`/order/${newOrder.id}`),
        },
      });
    } catch (err) {
      console.error("Error creating return order:", err);
      toast.error("Failed to create return order");
    } finally {
      setCreatingReturn(false);
    }
  };

  // Allow delivery scheduling when status is "collected"
  const canSchedule = (
    order.status === 'scheduled_dates_pending' ||
    order.status === 'pending_approval' ||
    order.status === 'receiver_availability_confirmed' ||
    order.status === 'collected'
  ) && (
    // For collected orders, we don't require available dates since we'll use direct date picker
    order.status === 'collected' || 
    (Array.isArray(order.pickupDate) && order.pickupDate.length > 0 &&
    Array.isArray(order.deliveryDate) && order.deliveryDate.length > 0)
  );

  const isScheduled = order.status === 'scheduled' || order.status === 'shipped' || order.status === 'delivered';

  const needsSenderConfirmation = order.status === 'created' || order.status === 'sender_availability_pending';
  const needsReceiverConfirmation = order.status === 'sender_availability_confirmed' || order.status === 'receiver_availability_pending';
  
  const showAdminControls = true;
  const isAdmin = hasRole(userProfile, 'admin');
  const canViewInvoices = isAdmin || hasRole(userProfile, 'cs_agent');
  const canViewDriverPhotos = ['admin', 'cs_agent', 'route_planner', 'loader', 'mechanic', 'project_manager'].some((r) => hasRole(userProfile, r as any));
  const isAdminOrRoutePlanner = hasRole(userProfile, 'admin') || hasRole(userProfile, 'route_planner');
  
  const handleRefreshOrder = async () => {
    if (!id) return;
    try {
      const fetchedOrder = await getOrderById(id);
      if (fetchedOrder) {
        setOrder(fetchedOrder);
      }
    } catch (err) {
      console.error("Error refreshing order:", err);
    }
  };

  return (
    <Layout>
      <div className="container px-4 py-6 md:px-6 space-y-6">
        <OrderHeader 
          status={order.status}
          statusUpdating={statusUpdating}
          selectedStatus={selectedStatus}
          onStatusChange={handleStatusChange}
          customerName={bookingCustomer?.name}
          customerEmail={bookingCustomer?.email}
          orderCollected={order.orderCollected}
          onMarkCollected={handleMarkCollected}
          onMarkNotCollected={handleMarkNotCollected}
        />
        <ChangeOrderOwner
          orderId={order.id}
          currentOwnerId={(order as any).user_id}
          currentOwnerName={bookingCustomer?.name || bookingCustomer?.email}
          bookedById={(order as any).booked_by_id}
          bookedByName={(order as any).booked_by_name}
          mayBeInvoiced={order.status === 'delivered'}
          isAdmin={isAdmin}
          onChanged={handleRefreshOrder}
        />
        {canViewInvoices && <OrderInvoiceLinks orderId={order.id} canInvoice={isAdmin} />}


        <Card>
          <CardHeader>
            <CardTitle className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
              <div className="flex items-start min-w-0 flex-1">
                <Package className="mr-2 shrink-0" />
                <span className="min-w-0 break-words">{itemName} {order.customerOrderNumber ? `(${order.customerOrderNumber})` : ''}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <IomBadges order={order} />
                {(order as any).guaranteed_delivery && (
                  <Badge className="bg-green-600 hover:bg-green-600 text-white">
                    {(order as any).guaranteed_delivery_date
                      ? `Guaranteed ${new Date(`${(order as any).guaranteed_delivery_date}T12:00:00`).toLocaleDateString("en-GB", { timeZone: "Europe/London", day: "2-digit", month: "short" })}`
                      : "Guaranteed date"}
                  </Badge>
                )}


                <Button 
                  variant="default" 
                  size="sm" 
                  onClick={handleCreateReturn}
                  disabled={creatingReturn}
                >
                  <RotateCcw className={`mr-2 h-4 w-4 ${creatingReturn ? 'animate-spin' : ''}`} />
                  {creatingReturn ? "Creating..." : "Return"}
                </Button>
                <Button 
                  variant="secondary" 
                  size="sm" 
                  onClick={() => generateSingleOrderLabel(order)}
                >
                  <Printer className="mr-2 h-4 w-4" />
                  Print Label
                </Button>
                <EmailResendButtons 
                  needsSenderConfirmation={needsSenderConfirmation}
                  needsReceiverConfirmation={needsReceiverConfirmation}
                  isResendingSender={isResendingEmail.sender}
                  isResendingReceiver={isResendingEmail.receiver}
                  onResendSenderEmail={handleResendSenderEmail}
                  onResendReceiverEmail={handleResendReceiverEmail}
                />
              </div>
            </CardTitle>
            <CardDescription>
              Created on {safeFormat(order.createdAt, "PPP")}
            </CardDescription>
            <CardDescription>
              Last Updated: {safeFormat(order.updatedAt, "PPP 'at' p")}
            </CardDescription>
            {order.returnedToSellerAt && (
              <CardDescription className="text-status-waiting">
                Customer declined all repairs — bike returned to seller on{" "}
                {safeFormat(order.returnedToSellerAt, "PPP")}
              </CardDescription>
            )}
            {order.returnedFromOrderId && (
              <CardDescription>
                Return job —{" "}
                <Link
                  to={`/orders/${order.returnedFromOrderId}`}
                  className="underline underline-offset-2"
                >
                  view the original job
                </Link>
              </CardDescription>
            )}
          </CardHeader>
          
          <CardContent className="space-y-4">
            {order.trackingNumber && (
              <div className="bg-muted p-3 rounded-md">
                <p className="font-medium">Tracking Number: {order.trackingNumber}</p>
              </div>
            )}
            
            <div className="space-y-4">
              {/* Scheduled Dates Display */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h3 className="text-lg font-semibold">Collection Date</h3>
                    <EmailDeliveryStatus orderId={id} side="sender" emailType="timeslot" />
                  </div>
                  {order.scheduledPickupDate ? (
                    <div className="bg-muted p-3 rounded-md">
                      <p className="font-medium">
                        Scheduled: {safeFormat(new Date(order.scheduledPickupDate), "PPP")}
                      </p>
                      {order.pickupTimeslot && (
                        <p className="text-sm text-muted-foreground">
                          Time: {formatTimeslotWindow(order.pickupTimeslot)}
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="bg-muted/50 p-3 rounded-md">
                      <p className="text-muted-foreground">No collection date scheduled</p>
                    </div>
                  )}
                </div>
                
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h3 className="text-lg font-semibold">Delivery Date</h3>
                    <EmailDeliveryStatus orderId={id} side="receiver" emailType="timeslot" />
                  </div>
                  {order.scheduledDeliveryDate ? (
                    <div className="bg-muted p-3 rounded-md">
                      <p className="font-medium">
                        Scheduled: {safeFormat(new Date(order.scheduledDeliveryDate), "PPP")}
                      </p>
                      {order.deliveryTimeslot && (
                        <p className="text-sm text-muted-foreground">
                          Time: {formatTimeslotWindow(order.deliveryTimeslot)}
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="bg-muted/50 p-3 rounded-md">
                      <p className="text-muted-foreground">No delivery date scheduled</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Driver Assignment Display */}
              {isAdminOrRoutePlanner && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-1">
                    <h3 className="text-sm font-medium flex items-center gap-1.5">
                      <Truck className="h-4 w-4" />
                      Collection Driver
                    </h3>
                    <div className="bg-muted p-3 rounded-md">
                      <p className={order.collection_driver_name ? "font-medium" : "text-muted-foreground"}>
                        {order.collection_driver_name || "Not assigned"}
                      </p>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-sm font-medium flex items-center gap-1.5">
                      <Truck className="h-4 w-4" />
                      Delivery Driver
                    </h3>
                    <div className="bg-muted p-3 rounded-md">
                      <p className={order.delivery_driver_name ? "font-medium" : "text-muted-foreground"}>
                        {order.delivery_driver_name || "Not assigned"}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Sender and Receiver Selected Dates */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h3 className="text-lg font-semibold">Sender Availability</h3>
                    <EmailDeliveryStatus orderId={id} side="sender" emailType="sender_availability" />
                  </div>
                  {order.pickupDate && Array.isArray(order.pickupDate) && order.pickupDate.length > 0 ? (
                    <div className="bg-blue-50 dark:bg-blue-950/30 p-3 rounded-md border border-blue-200 dark:border-blue-800">
                      <p className="font-medium text-blue-900 dark:text-blue-100">
                        {order.senderConfirmedAt ? 'Confirmed' : 'Selected'} Dates:
                      </p>
                      <div className="text-sm text-blue-800 dark:text-blue-200 space-y-1">
                        {order.pickupDate.map((date, index) => (
                          <div key={index}>
                            {safeFormat(new Date(date), "PPP")}
                          </div>
                        ))}
                      </div>
                      {order.senderConfirmedAt && (
                        <p className="text-xs text-blue-600 dark:text-blue-300 mt-2">
                          Confirmed on {safeFormat(order.senderConfirmedAt, "PPP 'at' p")}
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="bg-muted/50 p-3 rounded-md">
                      <p className="text-muted-foreground">No sender availability provided</p>
                    </div>
                  )}
                  {isAdminOrRoutePlanner && (
                    <Button onClick={() => setEditDatesSide('sender')} variant="outline" size="sm" className="w-full">
                      Edit Sender Dates
                    </Button>
                  )}
                  {isAdminOrRoutePlanner && (
                    <Button 
                      onClick={handleResetSenderAvailability}
                      variant="outline"
                      size="sm"
                      className="w-full border-status-waiting/40 text-status-waiting hover:bg-status-waiting/10 dark:border-status-waiting/40 dark:text-status-waiting dark:hover:bg-status-waiting/20"
                      disabled={isSubmitting || !order.pickupDate || !Array.isArray(order.pickupDate) || order.pickupDate.length === 0}
                    >
                      Reset Sender Availability
                    </Button>
                  )}
                  {isAdminOrRoutePlanner && (
                    <Button 
                      onClick={handleResendSenderEmail}
                      variant="outline"
                      size="sm"
                      className="w-full"
                      disabled={isResendingEmail.sender}
                    >
                      {isResendingEmail.sender ? "Sending..." : "Resend Sender Availability Email"}
                    </Button>
                  )}
                  {isAdminOrRoutePlanner && (
                    <Button
                      onClick={() => {
                        const link = `${window.location.origin}/sender-availability/${id}`;
                        navigator.clipboard.writeText(link);
                        toast.success("Sender availability link copied");
                      }}
                      variant="outline"
                      size="sm"
                      className="w-full"
                    >
                      Copy Sender Availability Link
                    </Button>
                  )}
                </div>
                
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h3 className="text-lg font-semibold">Receiver Availability</h3>
                    <EmailDeliveryStatus orderId={id} side="receiver" emailType="receiver_availability" />
                  </div>
                  {order.deliveryDate && Array.isArray(order.deliveryDate) && order.deliveryDate.length > 0 ? (
                    <div className="bg-green-50 dark:bg-green-950/30 p-3 rounded-md border border-green-200 dark:border-green-800">
                      <p className="font-medium text-green-900 dark:text-green-100">
                        {order.receiverConfirmedAt ? 'Confirmed' : 'Selected'} Dates:
                      </p>
                      <div className="text-sm text-green-800 dark:text-green-200 space-y-1">
                        {order.deliveryDate.map((date, index) => (
                          <div key={index}>
                            {safeFormat(new Date(date), "PPP")}
                          </div>
                        ))}
                      </div>
                      {order.receiverConfirmedAt && (
                        <p className="text-xs text-green-600 dark:text-green-300 mt-2">
                          Confirmed on {safeFormat(order.receiverConfirmedAt, "PPP 'at' p")}
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="bg-muted/50 p-3 rounded-md">
                      <p className="text-muted-foreground">No receiver availability provided</p>
                    </div>
                  )}
                  {isAdminOrRoutePlanner && (
                    <Button onClick={() => setEditDatesSide('receiver')} variant="outline" size="sm" className="w-full">
                      Edit Receiver Dates
                    </Button>
                  )}
                  {isAdminOrRoutePlanner && (
                    <Button 
                      onClick={handleResetReceiverAvailability}
                      variant="outline"
                      size="sm"
                      className="w-full border-status-waiting/40 text-status-waiting hover:bg-status-waiting/10 dark:border-status-waiting/40 dark:text-status-waiting dark:hover:bg-status-waiting/20"
                      disabled={isSubmitting || !order.deliveryDate || !Array.isArray(order.deliveryDate) || order.deliveryDate.length === 0}
                    >
                      Reset Receiver Availability
                    </Button>
                  )}
                  {isAdminOrRoutePlanner && (
                    <Button 
                      onClick={handleResendReceiverEmail}
                      variant="outline"
                      size="sm"
                      className="w-full"
                      disabled={isResendingEmail.receiver}
                    >
                      {isResendingEmail.receiver ? "Sending..." : "Resend Receiver Availability Email"}
                    </Button>
                  )}
                  {isAdminOrRoutePlanner && (
                    <Button
                      onClick={() => {
                        const link = `${window.location.origin}/receiver-availability/${id}`;
                        navigator.clipboard.writeText(link);
                        toast.success("Receiver availability link copied");
                      }}
                      variant="outline"
                      size="sm"
                      className="w-full"
                    >
                      Copy Receiver Availability Link
                    </Button>
                  )}
                </div>
              </div>

              {editDatesSide && id && (
                <EditAvailabilityDialog
                  open={!!editDatesSide}
                  onOpenChange={(o) => { if (!o) setEditDatesSide(null); }}
                  orderId={id}
                  side={editDatesSide}
                  currentDates={editDatesSide === 'sender' ? order.pickupDate : order.deliveryDate}
                  currentStatus={order.status}
                  onSaved={async () => {
                    const updated = await getOrderById(id);
                    if (updated) setOrder(updated);
                  }}
                />
              )}

              <SchedulingButtons
                orderId={id as string}
                onSchedulePickup={handleSchedulePickup}
                onScheduleDelivery={handleScheduleDelivery}
                onScheduleBoth={handleScheduleOrder}
                isSubmitting={isSubmitting}
                isScheduled={isScheduled}
                pickupDateSelected={!!selectedPickupDate}
                deliveryDateSelected={!!selectedDeliveryDate}
                status={order.status}
                pickupDatePicker={pickupDatePicker}
                deliveryDatePicker={deliveryDatePicker}
                setPickupDatePicker={setPickupDatePicker}
                setDeliveryDatePicker={setDeliveryDatePicker}
                pickupTime={pickupTime}
                deliveryTime={deliveryTime}
                setPickupTime={setPickupTime}
                setDeliveryTime={setDeliveryTime}
              />
              
              {/* Admin Control Buttons */}
              <div className="flex flex-col gap-2 mt-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <Button 
                    onClick={() => {
                      console.log("=== SET COLLECTION DATE BUTTON CLICKED ===");
                      console.log("selectedPickupDate:", selectedPickupDate);
                      console.log("pickupDatePicker:", pickupDatePicker);
                      console.log("order.scheduledPickupDate:", order?.scheduledPickupDate);
                      handleSetCollectionDate();
                    }}
                    disabled={isSubmitting}
                    variant="secondary"
                    className="w-full"
                  >
                    {isSubmitting ? "Setting Collection Date..." : "Set Collection Date"}
                  </Button>
                  <Button 
                    onClick={handleSetDeliveryDate}
                    disabled={isSubmitting}
                    variant="secondary"
                    className="w-full"
                  >
                    {isSubmitting ? "Setting Delivery Date..." : "Set Delivery Date"}
                  </Button>
                </div>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <Button 
                    onClick={handleResetPickupDate}
                    variant="destructive"
                    size="sm"
                    className="w-full"
                  >
                    Reset Collection Date
                  </Button>
                  <Button 
                    onClick={handleResetDeliveryDate}
                    variant="destructive"
                    size="sm"
                    className="w-full"
                  >
                    Reset Delivery Date
                  </Button>
                </div>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <Button 
                    onClick={handleAddPickupToShipday}
                    disabled={isSubmitting}
                    variant="outline"
                    className="w-full"
                  >
                    {isSubmitting ? "Adding..." : "Add Collection to Shipday"}
                  </Button>
                  <Button 
                    onClick={handleAddDeliveryToShipday}
                    disabled={isSubmitting}
                    variant="outline"
                    className="w-full"
                  >
                    {isSubmitting ? "Adding..." : "Add Delivery to Shipday"}
                  </Button>
                </div>
                
              </div>
            </div>
            
            <Separator className="my-6" />
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-6">
                <ItemDetails order={order} onRefresh={handleRefreshOrder} />
                <StorageLocation order={order} />
              </div>
              <div className="space-y-3">
                {canEditTracking(getRoles(userProfile)) && (
                  <div className="flex flex-wrap justify-end gap-2">
                    <TrackingStepEditor order={order} onUpdate={handleRefreshOrder} />
                    {isAdmin && <AdminTrackingEditor order={order} onUpdate={handleRefreshOrder} />}
                  </div>
                )}
                <TrackingTimeline order={order} />
              </div>

            </div>

            {canViewInvoices && (
              <>
                <Separator className="my-6" />
                <OrderServicesPanel order={order as any} onRefresh={handleRefreshOrder} inspectionOnly={!isAdmin} />
              </>
            )}
            
            {/* Editable Notes & Instructions - admin/route_planner only */}
            {isAdminOrRoutePlanner && (
              <>
                <Separator className="my-6" />
                <EditableNotesSection order={order} onUpdate={handleRefreshOrder} />
              </>
            )}
            
            <Separator className="my-6" />
            
            <div className="grid grid-cols-1 gap-8 xl:grid-cols-2">
              <div className="space-y-4">
                {isAdminOrRoutePlanner ? (
                  <AdminContactEditor 
                    type="sender"
                    contact={order.sender}
                    notes={order.senderNotes}
                    orderId={order.id}
                    onUpdate={handleRefreshOrder}
                  />
                ) : (
                  <ContactDetails 
                    type="sender"
                    contact={order.sender}
                    notes={order.senderNotes}
                    orderId={order.id}
                  />
                )}
                <AltLocationDetails type="sender" alt={order.senderAltLocation} />
                {canEditWorkAddress(getRoles(userProfile)) && (
                  <div className="flex justify-end">
                    <WorkAddressEditor
                      orderId={order.id}
                      side="sender"
                      alt={order.senderAltLocation}
                      offeredDates={order.pickupDate}
                      onUpdate={handleRefreshOrder}
                    />
                  </div>
                )}
                <TimeslotSelection 
                  type="sender"
                  orderId={order.id}
                  order={order}
                />
              </div>
              
              <div className="space-y-4">
                {isAdminOrRoutePlanner ? (
                  <AdminContactEditor 
                    type="receiver"
                    contact={order.receiver}
                    notes={order.receiverNotes}
                    orderId={order.id}
                    onUpdate={handleRefreshOrder}
                  />
                ) : (
                  <ContactDetails 
                    type="receiver"
                    contact={order.receiver}
                    notes={order.receiverNotes}
                    orderId={order.id}
                  />
                )}
                <AltLocationDetails type="receiver" alt={order.receiverAltLocation} />
                {canEditWorkAddress(getRoles(userProfile)) && (
                  <div className="flex justify-end">
                    <WorkAddressEditor
                      orderId={order.id}
                      side="receiver"
                      alt={order.receiverAltLocation}
                      offeredDates={order.deliveryDate}
                      onUpdate={handleRefreshOrder}
                    />
                  </div>
                )}
                {order.isBoxMyBike && <BoxBuyerCard buyer={order.boxBuyer} />}
                <TimeslotSelection 
                  type="receiver"
                  orderId={order.id}
                  order={order}
                />
              </div>
            </div>
            


            
            <Separator className="my-6" />

            <OrderTasksPanel orderId={order.id} />

            {isAdmin && (
              <>
                <Separator className="my-6" />
                <CustomerUpdatesCard orderId={order.id} />
              </>
            )}

            {canViewDriverPhotos && (
              <>
                <Separator className="my-6" />
                <DriverPhotosSection orderId={order.id} canDelete={isAdmin} />
              </>
            )}

            {(isAdminOrRoutePlanner || hasRole(userProfile, 'cs_agent')) && <div className="mt-6 space-y-6"><FailedVisitSection orderId={order.id} /><StopRecordSection orderId={order.id} /></div>}

            <Separator className="my-6" />

            <OrderComments orderId={order.id} />

          </CardContent>
          <CardFooter className="flex flex-wrap justify-between gap-3">
            <Button asChild>
              <Link to="/dashboard">
                <ArrowLeft className="mr-2" />
                Return to Dashboard
              </Link>
            </Button>
            {isAdmin && order.status === 'cancelled' && (
              <Button
                variant="outline"
                disabled={removingFromShipday}
                onClick={async () => {
                  setRemovingFromShipday(true);
                  try {
                    const result = await cancelOrderWithShipday(order.id, true);
                    if (result.success && result.shipdayCleared) {
                      toast.success("Shipday jobs removed");
                    } else {
                      toast.error(result.error || "Some Shipday jobs could not be removed");
                    }
                  } catch (err: any) {
                    toast.error(err?.message || "Failed to remove Shipday jobs");
                  } finally {
                    setRemovingFromShipday(false);
                  }
                }}
              >
                {removingFromShipday ? "Removing..." : "Remove from Shipday"}
              </Button>
            )}
            {isAdmin && (
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="destructive" disabled={deleting}>
                    <Trash2 className="mr-2 h-4 w-4" />
                    {deleting ? "Deleting..." : "Delete Order"}
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Delete this order?</AlertDialogTitle>
                    <AlertDialogDescription>
                      This will permanently delete the order from the portal and remove its Shipday jobs.
                      Cancellation emails will NOT be sent. This action cannot be undone.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
                    <AlertDialogAction
                      disabled={deleting}
                      onClick={async (e) => {
                        e.preventDefault();
                        if (!order) return;
                        setDeleting(true);
                        try {
                          try {
                            await deleteShipdayJobs(order.id);
                          } catch (shipErr) {
                            console.error("Shipday deletion failed:", shipErr);
                            toast.warning("Shipday cleanup failed, continuing with order deletion");
                          }
                          const { error: delErr } = await supabase
                            .from('orders')
                            .delete()
                            .eq('id', order.id);
                          if (delErr) throw delErr;
                          toast.success("Order deleted");
                          navigate("/dashboard");
                        } catch (err: any) {
                          console.error("Failed to delete order:", err);
                          toast.error(err?.message || "Failed to delete order");
                          setDeleting(false);
                        }
                      }}
                    >
                      Delete
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            )}
          </CardFooter>

        </Card>
      </div>
    </Layout>
  );
};

export default OrderDetail;
