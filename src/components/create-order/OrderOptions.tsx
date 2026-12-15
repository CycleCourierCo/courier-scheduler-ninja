import React from "react";
import { FormField, FormItem, FormLabel, FormControl, FormDescription, FormMessage } from "@/components/ui/form";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Control, useWatch, useFormContext } from "react-hook-form";
import { CreateOrderFormData } from "@/types/order";

import { BOOKING_BIKE_TYPES } from "@/constants/bikePricing";
export const BIKE_TYPES = BOOKING_BIKE_TYPES;

interface OrderOptionsProps {
  control: Control<CreateOrderFormData>;
}

const OrderOptions: React.FC<OrderOptionsProps> = ({ control }) => {
  const { clearErrors, setValue } = useFormContext<CreateOrderFormData>();

  const needsPaymentOnCollection = useWatch({
    control,
    name: "needsPaymentOnCollection",
  });

  const needsPaymentOnDelivery = useWatch({
    control,
    name: "needsPaymentOnDelivery",
  });

  const isEbayOrder = useWatch({
    control,
    name: "isEbayOrder",
  });
  const isBikeSwap = useWatch({
    control,
    name: "isBikeSwap",
  });

  const needsInspection = useWatch({
    control,
    name: "needsInspection",
  });

  const isBoxMyBike = useWatch({
    control,
    name: "isBoxMyBike" as any,
  });

  // Clear eBay collection code when toggle is turned off
  React.useEffect(() => {
    if (!isEbayOrder) {
      setValue("collectionCode", "");
      clearErrors("collectionCode");
    }
  }, [isEbayOrder, setValue, clearErrors]);

  // Clear payment phone when toggle is turned off
  React.useEffect(() => {
    if (!needsPaymentOnCollection) {
      setValue("paymentCollectionPhone", "");
      clearErrors("paymentCollectionPhone");
    }
  }, [needsPaymentOnCollection, setValue, clearErrors]);

  // Clear the pay-on-delivery phone when the toggle is turned off
  React.useEffect(() => {
    if (!needsPaymentOnDelivery) {
      setValue("paymentDeliveryPhone", "");
      clearErrors("paymentDeliveryPhone");
    }
  }, [needsPaymentOnDelivery, setValue, clearErrors]);

  // Clear part exchange fields when toggle is turned off
  React.useEffect(() => {
    if (!isBikeSwap) {
      setValue("partExchangeBikeBrand", "");
      setValue("partExchangeBikeModel", "");
      setValue("partExchangeBikeType", "");
      setValue("partExchangeBikeValue", "");
      clearErrors("partExchangeBikeBrand");
      clearErrors("partExchangeBikeModel");
      clearErrors("partExchangeBikeType");
      clearErrors("partExchangeBikeValue");
    }
  }, [isBikeSwap, setValue, clearErrors]);

  return (
    <div>
      <h3 className="text-lg font-medium mb-4">Order Options</h3>
      <div className="space-y-4">
        <FormField
          control={control}
          name="isEbayOrder"
          render={({ field }) => (
            <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
              <div className="space-y-0.5">
                <FormLabel className="text-base">
                  eBay Order
                </FormLabel>
                <FormDescription>
                  Toggle if this is an eBay order requiring a collection code.
                </FormDescription>
              </div>
              <FormControl>
                <Switch
                  checked={field.value}
                  onCheckedChange={field.onChange}
                />
              </FormControl>
            </FormItem>
          )}
        />

        {isEbayOrder && (
          <FormField
            control={control}
            name="collectionCode"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Collection Code *</FormLabel>
                <FormControl>
                  <Input placeholder="Enter eBay collection code" {...field} />
                </FormControl>
                <FormDescription>
                  This code will be added to the delivery instructions for the driver.
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
        )}

        <FormField
          control={control}
          name="needsPaymentOnCollection"
          render={({ field }) => (
            <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
              <div className="space-y-0.5">
                <FormLabel className="text-base">
                  Payment Required on Collection
                </FormLabel>
                <FormDescription>
                  Toggle if payment needs to be collected when the bike is picked up.
                </FormDescription>
              </div>
              <FormControl>
                <Switch
                  checked={field.value}
                  onCheckedChange={field.onChange}
                />
              </FormControl>
            </FormItem>
          )}
        />

        {needsPaymentOnCollection && (
          <FormField
            control={control}
            name="paymentCollectionPhone"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Payment Collection Phone Number *</FormLabel>
                <FormControl>
                  <Input placeholder="Enter phone number" {...field} />
                </FormControl>
                <FormDescription>
                  Phone number for the driver to call to process payment on collection.
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
        )}

        <FormField
          control={control}
          name="needsPaymentOnDelivery"
          render={({ field }) => (
            <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
              <div className="space-y-0.5">
                <FormLabel className="text-base">Pay on Delivery</FormLabel>
                <FormDescription>
                  Toggle if the bike must be paid for before it is handed over. The buyer pays the seller directly; our driver never takes money.
                </FormDescription>
              </div>
              <FormControl>
                <Switch checked={!!field.value} onCheckedChange={field.onChange} />
              </FormControl>
            </FormItem>
          )}
        />

        {needsPaymentOnDelivery && (
          <FormField
            control={control}
            name="paymentDeliveryPhone"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Pay on Delivery Phone Number *</FormLabel>
                <FormControl>
                  <Input type="tel" autoComplete="off" placeholder="Enter phone number" {...field} value={field.value ?? ""} />
                </FormControl>
                <FormDescription>
                  The driver calls this number and needs a clear yes that the bike has been paid for before handing it over.
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
        )}

        <FormField
          control={control}
          name="isBikeSwap"
          render={({ field }) => (
            <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
              <div className="space-y-0.5">
                <FormLabel className="text-base">
                  Part Exchange
                </FormLabel>
                <FormDescription>
                  Toggle if this order is a part exchange (collecting a bike and delivering another back).
                </FormDescription>
              </div>
              <FormControl>
                <Switch
                  checked={field.value}
                  onCheckedChange={field.onChange}
                />
              </FormControl>
            </FormItem>
          )}
        />

        {isBikeSwap && (
          <div className="space-y-4">
            <FormField
              control={control}
              name="partExchangeBikeBrand"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Part Exchange Bike Brand *</FormLabel>
                  <FormControl>
                    <Input placeholder="Enter the bike brand to be part exchanged" {...field} />
                  </FormControl>
                  <FormDescription>
                    The bike brand that will be collected from the receiver and delivered back to the sender.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={control}
              name="partExchangeBikeModel"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Part Exchange Bike Model *</FormLabel>
                  <FormControl>
                    <Input placeholder="Enter the bike model to be part exchanged" {...field} />
                  </FormControl>
                  <FormDescription>
                    The bike model that will be collected from the receiver and delivered back to the sender.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={control}
              name="partExchangeBikeType"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Part Exchange Bike Type *</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value || ""}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Select bike type" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {BIKE_TYPES.map((type) => (
                        <SelectItem key={type} value={type}>
                          {type}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormDescription>
                    The bike type that will be collected from the receiver and delivered back to the sender.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={control}
              name="partExchangeBikeValue"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Part Exchange Bike Value (£)</FormLabel>
                  <FormControl>
                    <Input type="number" placeholder="e.g. 1500" {...field} />
                  </FormControl>
                  <FormDescription>
                    The estimated value of the part exchange bike.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
        )}

        <FormField
          control={control}
          name="needsInspection"
          render={({ field }) => (
            <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
              <div className="space-y-0.5">
                <FormLabel className="text-base">
                  Workshop inspection
                </FormLabel>
                <FormDescription>
                  Add an inspection before delivery.
                </FormDescription>
              </div>
              <FormControl>
                <Switch
                  checked={field.value}
                  onCheckedChange={field.onChange}
                />
              </FormControl>
            </FormItem>
          )}
        />

        {needsInspection && (
          <FormField
            control={control}
            name="inspectionType"
            render={({ field }) => (
              <FormItem className="rounded-lg border p-4">
                <FormLabel className="text-base">Choose a workshop option</FormLabel>
                <FormControl>
                  <RadioGroup value={field.value} onValueChange={field.onChange} className="mt-3 grid gap-3 sm:grid-cols-2">
                    <label className="flex cursor-pointer items-start gap-3 rounded-md border p-3">
                      <RadioGroupItem value="inspection_only" className="mt-1" />
                      <span><span className="block font-medium">Inspection only</span><span className="block text-sm text-muted-foreground">Receive the report, then choose any repairs or a full service.</span></span>
                    </label>
                    <label className="flex cursor-pointer items-start gap-3 rounded-md border p-3">
                      <RadioGroupItem value="inspection_and_service" className="mt-1" />
                      <span><span className="block font-medium">Inspection and service</span><span className="block text-sm text-muted-foreground">The inspection and full service are booked together.</span></span>
                    </label>
                  </RadioGroup>
                </FormControl>
              </FormItem>
            )}
          />
        )}

        <FormField
          control={control}
          name={"isBoxMyBike" as any}
          render={({ field }) => (
            <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
              <div className="space-y-0.5">
                <FormLabel className="text-base">
                  Box My Bike
                </FormLabel>
                <FormDescription>
                  We collect the bike, box it at our depot ready for international shipping, and hand it off to your 3rd-party courier.
                </FormDescription>
              </div>
              <FormControl>
                <Switch
                  checked={!!field.value}
                  onCheckedChange={field.onChange}
                />
              </FormControl>
            </FormItem>
          )}
        />
        <FormField
          control={control}
          name={"isWarehouseStorage" as any}
          render={({ field }) => (
            <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
              <div className="space-y-0.5">
                <FormLabel className="text-base">
                  Store at our warehouse
                </FormLabel>
                <FormDescription>
                  We collect the bike and keep it in our Birmingham warehouse. Book it out for delivery later from My Stock.
                </FormDescription>
              </div>
              <FormControl>
                <Switch
                  checked={!!field.value}
                  onCheckedChange={field.onChange}
                />
              </FormControl>
            </FormItem>
          )}
        />
      </div>
    </div>
  );
};

export default OrderOptions;
