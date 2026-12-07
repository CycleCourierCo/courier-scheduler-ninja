
import { useState, useEffect, useMemo, FormEvent } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { getPublicOrder } from "@/services/fetchOrderService";
import { Order } from "@/types/order";
import { format, addDays, startOfDay } from "date-fns";
import { isTodayOrEarlier } from "@/lib/availabilityDates";
import { fetchHolidayDates } from "@/services/holidayService";
import { fetchAllowedFridayDates } from "@/services/allowedFridaysService";
import { AltLocation, parseAltLocation } from "@/lib/altLocation";

type AvailabilityType = 'sender' | 'receiver';

interface UseAvailabilityProps {
  type: AvailabilityType;
  updateFunction: (
    id: string,
    dates: Date[],
    notes: string,
    postcode?: string | null,
    altLocation?: AltLocation | null,
    minDates?: number
  ) => Promise<Order | null>;
  getMinDate: () => Date;
  isAlreadyConfirmed: (order: Order | null) => boolean;
  /**
   * How many dates the customer must pick. Inbound Northern Ireland collections
   * ask for a single day; everything else keeps the usual 7-day window.
   * Can depend on the loaded order.
   */
  requiredDates?: number | ((order: Order | null) => number);
}


export const useAvailability = ({
  type,
  updateFunction,
  getMinDate,
  isAlreadyConfirmed,
  requiredDates: requiredDatesOption = 7
}: UseAvailabilityProps) => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [dates, setDates] = useState<Date[]>([]);
  const [notes, setNotes] = useState<string>("");
  const [postcode, setPostcode] = useState<string>("");
  const [altLocation, setAltLocation] = useState<AltLocation | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [minDate, setMinDate] = useState<Date>(getMinDate());
  const [hasAttemptedLoad, setHasAttemptedLoad] = useState(false);
  const [holidayDates, setHolidayDates] = useState<string[]>([]);
  const [allowedFridayDates, setAllowedFridayDates] = useState<string[]>([]);
  const [isConfirmed, setIsConfirmed] = useState(false);
  const [confirmedDates, setConfirmedDates] = useState<string[]>([]);
  const [confirmedNotes, setConfirmedNotes] = useState<string>("");
  const [hasInspectionBuffer, setHasInspectionBuffer] = useState(false);

  const requiredDates =
    typeof requiredDatesOption === "function" ? requiredDatesOption(order) : requiredDatesOption;

  // Fetch holiday + allowed Friday dates on mount
  useEffect(() => {
    fetchHolidayDates().then(setHolidayDates).catch(() => {});
    fetchAllowedFridayDates().then(setAllowedFridayDates).catch(() => {});
  }, []);

  // Inbound Northern Ireland collections pick a single day: the ferry partner
  // books any weekday, so Monday-Friday is allowed and weekends are not.
  const singleDayMode = requiredDates === 1;

  // This function will be used to check if a date should be disabled
  const isDateDisabled = (date: Date): boolean => {
    // Customers cannot pick today or earlier (UK time)
    if (isTodayOrEarlier(date)) {
      return true;
    }
    
    // Build YYYY-MM-DD once
    const dateStr = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

    if (singleDayMode) {
      // Weekends are never available for the ferry partner collection
      if (date.getDay() === 0 || date.getDay() === 6) {
        return true;
      }
    } else if (date.getDay() === 5 && !allowedFridayDates.includes(dateStr)) {
      // Disable Fridays (day 5) UNLESS this specific Friday is in the allow list
      return true;
    }

    // Disable holiday dates
    if (holidayDates.includes(dateStr)) {
      return true;
    }
    
    
    // For receiver, also disable dates before the earliest sender date
    if (type === 'receiver' && minDate) {
      const minDateCopy = new Date(minDate);
      minDateCopy.setHours(0, 0, 0, 0);
      
      if (date < minDateCopy) {
        return true;
      }
    }
    
    return false;
  };

  useEffect(() => {
    let isMounted = true;
    
    const loadOrder = async () => {
      if (!id || hasAttemptedLoad) {
        return;
      }

      try {
        setIsLoading(true);
        console.log(`Loading order with ID: ${id}, URL path: ${window.location.pathname}`);
        
        const fetchedOrder = await getPublicOrder(id);
        
        // Prevent state updates if component unmounted
        if (!isMounted) return;
        
        setHasAttemptedLoad(true);
        
        if (!fetchedOrder) {
          console.error("Order not found with ID:", id);
          setError("Order not found. The link may be invalid or expired.");
          setIsLoading(false);
          return;
        }

        console.log("Order loaded successfully:", fetchedOrder.id, "Status:", fetchedOrder.status);
        if (String(fetchedOrder.status) === 'cancelled') {
          setError("This order has been cancelled, so dates can't be added. If you think this is a mistake or want to rebook, please contact Cycle Courier Co.");
          setIsLoading(false);
          return;
        }
        setOrder(fetchedOrder);

        // For receiver availability, set the minimum date to the earliest sender date if available
        if (type === 'receiver' && fetchedOrder.pickupDate) {
          try {
            console.log("Processing pickup dates for receiver:", fetchedOrder.pickupDate);
            
            if (Array.isArray(fetchedOrder.pickupDate) && fetchedOrder.pickupDate.length > 0) {
              // Filter valid dates and convert to Date objects
              const senderDates = fetchedOrder.pickupDate
                .filter(dateString => dateString && typeof dateString === 'string')
                .map(dateString => {
                  try {
                    return new Date(dateString as string);
                  } catch (e) {
                    console.error("Invalid date format:", dateString);
                    return null;
                  }
                })
                .filter(date => date instanceof Date && !isNaN(date.getTime())) as Date[];
              
              if (senderDates.length > 0) {
                // Get earliest date
                const earliestSenderDate = new Date(Math.min(...senderDates.map(date => date.getTime())));
                console.log("Earliest sender date found:", earliestSenderDate.toISOString());
                
                // If this order needs inspection, add a 3-day service buffer
                if (fetchedOrder.needsInspection) {
                  const bufferedDate = addDays(earliestSenderDate, 3);
                  console.log("Inspection buffer applied. New min date:", bufferedDate.toISOString());
                  setMinDate(bufferedDate);
                  setHasInspectionBuffer(true);
                } else {
                  setMinDate(earliestSenderDate);
                  setHasInspectionBuffer(false);
                }
              } else {
                console.log("No valid sender dates found, using default minimum date");
                setMinDate(getMinDate());
              }
            } else {
              console.log("Pickup date is not an array or is empty, using default minimum date");
              setMinDate(getMinDate());
            }
          } catch (err) {
            console.error("Error setting minimum date based on sender availability:", err);
            // Fall back to default minimum date
            setMinDate(getMinDate());
          }
        } else {
          // Use the default minimum date for sender
          setMinDate(getMinDate());
        }

        // Check if the availability is already confirmed
        if (isAlreadyConfirmed(fetchedOrder)) {
          const alreadyConfirmedDates = type === 'sender' 
            ? fetchedOrder.pickupDate 
            : fetchedOrder.deliveryDate;
          
          setIsConfirmed(true);
          if (Array.isArray(alreadyConfirmedDates)) {
            setConfirmedDates(alreadyConfirmedDates.filter(d => d && typeof d === 'string') as string[]);
          }
          const noteValue = type === 'sender' ? fetchedOrder.senderNotes : fetchedOrder.receiverNotes;
          if (noteValue) setConfirmedNotes(noteValue);
        }
        
        // Initialize any previously saved alternate location details
        const savedAlt = parseAltLocation(
          (fetchedOrder as any)?.[type === 'sender' ? 'senderAltLocation' : 'receiverAltLocation'] ??
          (fetchedOrder as any)?.[type === 'sender' ? 'sender_alt_location' : 'receiver_alt_location']
        );
        if (savedAlt) setAltLocation(savedAlt);

        // Initialize notes from the order if available
        if (type === 'sender' && fetchedOrder.senderNotes) {
          setNotes(fetchedOrder.senderNotes);
        } else if (type === 'receiver' && fetchedOrder.receiverNotes) {
          setNotes(fetchedOrder.receiverNotes);
        }
      } catch (err) {
        if (!isMounted) return;
        console.error("Error loading order:", err);
        setError("Failed to load order details. Please try again later.");
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    loadOrder();
    
    // Cleanup function to prevent state updates after unmount
    return () => {
      isMounted = false;
    };
  }, [id, type, isAlreadyConfirmed, hasAttemptedLoad, getMinDate]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (!id) {
      setError("Order ID is missing");
      toast.error("Missing order identifier. Please try again with a valid link.");
      return;
    }

    // Pre-filter: remove disallowed dates before submission
    const validDates = dates.filter(date => {
      const dateStr = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      if (singleDayMode) {
        if (date.getDay() === 0 || date.getDay() === 6) return false;
      } else if (date.getDay() === 5 && !allowedFridayDates.includes(dateStr)) {
        return false;
      }
      if (holidayDates.includes(dateStr)) return false;
      return true;
    });

    const removedCount = dates.length - validDates.length;
    if (removedCount > 0) {
      toast.warning(
        singleDayMode
          ? `${removedCount} invalid date(s) (weekends/holidays) were removed from your selection.`
          : `${removedCount} invalid date(s) (Fridays/holidays) were removed from your selection.`
      );
    }

    if (validDates.length < requiredDates) {
      toast.error(
        requiredDates === 1
          ? "Please pick a weekday collection day that isn't a holiday."
          : `Please select at least ${requiredDates} valid dates. You currently have ${validDates.length} valid date(s).`
      );
      return;
    }

    if (!postcode || postcode.trim().length === 0) {
      toast.error(`Please enter the ${type === 'sender' ? 'pickup' : 'delivery'} postcode to confirm your identity.`);
      return;
    }

    try {
      setIsSubmitting(true);
      console.log(`Submitting ${type} availability for order: ${id}`);
      
      const updatedOrder = await updateFunction(id, validDates, notes, postcode, altLocation, requiredDates);


      if (updatedOrder) {
        toast.success("Your availability has been updated successfully!");
        setTimeout(() => {
          navigate("/");
        }, 2000);
      } else {
        throw new Error(`Failed to update ${type} availability`);
      }
    } catch (err) {
      console.error(`Error updating ${type} availability:`, err);
      toast.error(`Failed to update your availability. Please try again.`);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Dynamically calculate calendar end date to guarantee 14 selectable days.
  // Single-day (inbound NI) collections are capped to the next two calendar weeks.
  const calendarEndDate = useMemo(() => {
    const today = startOfDay(new Date());
    const start = minDate && startOfDay(minDate) > today ? startOfDay(minDate) : today;
    if (requiredDates === 1) {
      return addDays(start, 14);
    }
    let validDays = 0;
    let checkDate = new Date(start);
    let guard = 0;
    while (validDays < 14 && guard < 365) {
      checkDate = addDays(checkDate, 1);
      guard++;
      if (!isDateDisabled(checkDate)) {
        validDays++;
      }
    }
    return checkDate;
  }, [holidayDates, allowedFridayDates, minDate, requiredDates]);


  return {
    dates,
    setDates,
    notes,
    setNotes,
    postcode,
    setPostcode,
    altLocation,
    setAltLocation,
    isLoading,


    isSubmitting,
    order,
    error,
    minDate,
    navigate,
    handleSubmit,
    isDateDisabled,
    calendarEndDate,
    isConfirmed,
    confirmedDates,
    confirmedNotes,
    hasInspectionBuffer,
    requiredDates
  };
};

