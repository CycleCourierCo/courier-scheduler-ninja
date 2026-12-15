import React from "react";
import { payOnDeliveryError } from "@/lib/payOnDelivery";
import { useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { Bike, PackageCheck, Truck, User } from "lucide-react";
import { cn } from "@/lib/utils";
import DashboardHeader from "@/components/DashboardHeader";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from "@/components/ui/form";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import Layout from "@/components/Layout";
import ContactForm from "@/components/ContactForm";
import AddressForm from "@/components/AddressForm";
import { createOrder } from "@/services/orderService";
import { CreateOrderFormData } from "@/types/order";
import OrderDetails from "@/components/create-order/OrderDetails";
import OrderOptions from "@/components/create-order/OrderOptions";
import DeliveryInstructions from "@/components/create-order/DeliveryInstructions";
import { ContactSelector } from "@/components/create-order/ContactSelector";
import { Contact } from "@/services/contactService";
import { Input } from "@/components/ui/input";
import { DEPOT_RECEIVER } from "@/constants/depot";
import { hasRole } from "@/lib/roles";
import CustomerAccountPicker, { PickedAccount } from "@/components/orders/CustomerAccountPicker";


const UK_PHONE_REGEX = /^\+44[0-9]{10}$/; // Validates +44 followed by 10 digits
const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

// Custom phone validation with specific error messages
const phoneValidation = z
  .string()
  .min(1, "Phone number is required")
  .refine((val) => val.startsWith('+44'), {
    message: "Phone number must start with +44",
  })
  .refine((val) => {
    if (!val.startsWith('+44')) return true;
    const digits = val.substring(3);
    return !digits.startsWith('0');
  }, {
    message: "Remove the leading 0 after +44 (e.g. +447123456789, not +440712...)",
  })
  .refine((val) => {
    if (!val.startsWith('+44')) return true;
    const digits = val.substring(3).replace(/\D/g, '');
    return digits.length <= 10;
  }, {
    message: "Phone number is too long — must be +44 followed by exactly 10 digits",
  })
  .refine((val) => {
    if (!val.startsWith('+44')) return true;
    const digits = val.substring(3).replace(/\D/g, '');
    return digits.length >= 10;
  }, {
    message: "Phone number is too short — must be +44 followed by exactly 10 digits",
  });

const addressSchema = z.object({
  street: z.string().min(2, "Street address is required"),
  city: z.string().min(2, "City is required"),
  state: z.string().min(1, "County is required"),
  zipCode: z.string().min(1, "Zip code is required"),
  country: z.string().min(2, "Country is required"),
  region: z.string().optional(),
  lat: z.number().optional(),
  lon: z.number().optional(),
});

const contactSchema = z.object({
  name: z.string().min(2, "Name is required"),
  email: z.string().regex(EMAIL_REGEX, "Invalid email format"),
  phone: phoneValidation,
  address: addressSchema,
});

const orderSchema = z.object({
  sender: contactSchema,
  // Receiver is auto-populated to depot when isBoxMyBike is true, so relax validation
  receiver: z.object({
    name: z.string().optional(),
    email: z.string().optional(),
    phone: z.string().optional(),
    address: z.object({
      street: z.string().optional(),
      city: z.string().optional(),
      state: z.string().optional(),
      zipCode: z.string().optional(),
      country: z.string().optional(),
      region: z.string().optional(),
      lat: z.number().optional(),
      lon: z.number().optional(),
    }),
  }),

  bikeQuantity: z.number().min(1).max(8),
  bikes: z.array(z.object({
    brand: z.string().min(1, "Bike brand is required"),
    model: z.string().min(1, "Bike model is required"),
    type: z.string().min(1, "Bike type is required"),
    value: z.string().min(1, "Bike value is required"),
  })),
  customerOrderNumber: z.string().optional(),
  needsPaymentOnCollection: z.boolean().default(false),
  paymentCollectionPhone: z.string().optional(),
  needsPaymentOnDelivery: z.boolean().default(false),
  paymentDeliveryPhone: z.string().optional(),
  isBikeSwap: z.boolean().default(false),
  partExchangeBikeBrand: z.string().optional(),
  partExchangeBikeModel: z.string().optional(),
  partExchangeBikeType: z.string().optional(),
  partExchangeBikeValue: z.string().optional(),
  isEbayOrder: z.boolean().default(false),
  collectionCode: z.string().optional(),
  deliveryInstructions: z.string().optional(),
  needsInspection: z.boolean().default(false),
  inspectionType: z.enum(["inspection_only", "inspection_and_service"]).default("inspection_and_service"),
  isBoxMyBike: z.boolean().default(false),
  isWarehouseStorage: z.boolean().default(false),
  boxBuyer: z.object({
    name: z.string().optional(),
    email: z.string().optional(),
    phone: z.string().optional(),
  }).optional(),
  // Legacy fields for backward compatibility
  bikeBrand: z.string().optional(),
  bikeModel: z.string().optional(),
}).superRefine((data, ctx) => {
  // Box My Bike: the delivery address is our depot, so we capture the end buyer
  // separately in order to keep them updated.
  if (data.isBoxMyBike) {
    const b = data.boxBuyer;
    if (!b?.name || b.name.trim().length < 2) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Buyer name is required", path: ["boxBuyer", "name"] });
    }
    if (!b?.email || !EMAIL_REGEX.test(b.email)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Valid buyer email is required", path: ["boxBuyer", "email"] });
    }
    if (!b?.phone || !/^\+44[0-9]{10}$/.test(b.phone)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Phone number must be +44 followed by 10 digits", path: ["boxBuyer", "phone"] });
    }
  }

  // Validate receiver only when NOT Box My Bike (depot is auto-filled in that case)
  if (!data.isBoxMyBike && !data.isWarehouseStorage) {
    const r = data.receiver;
    if (!r?.name || r.name.length < 2) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Name is required", path: ["receiver", "name"] });
    }
    if (!r?.email || !EMAIL_REGEX.test(r.email)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Invalid email format", path: ["receiver", "email"] });
    }
    if (!r?.phone || !/^\+44[0-9]{10}$/.test(r.phone)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Phone number must be +44 followed by 10 digits", path: ["receiver", "phone"] });
    }
    if (!r?.address?.street) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Street address is required", path: ["receiver", "address", "street"] });
    if (!r?.address?.city) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "City is required", path: ["receiver", "address", "city"] });
    if (!r?.address?.state) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "County is required", path: ["receiver", "address", "state"] });
    if (!r?.address?.zipCode) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Postcode is required", path: ["receiver", "address", "zipCode"] });
    if (!r?.address?.country) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Country is required", path: ["receiver", "address", "country"] });
  }

  // Check eBay collection code
  if (data.isEbayOrder && !data.collectionCode?.trim()) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Collection code is required for eBay orders",
      path: ["collectionCode"],
    });
  }
  
  // Check payment collection phone
  if (data.needsPaymentOnCollection && !data.paymentCollectionPhone?.trim()) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Payment collection phone number is required",
      path: ["paymentCollectionPhone"],
    });
  }
  
  // Pay on delivery: ticking it makes the phone number required
  const payOnDeliveryProblem = payOnDeliveryError(!!data.needsPaymentOnDelivery, data.paymentDeliveryPhone);
  if (payOnDeliveryProblem) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: payOnDeliveryProblem, path: ["paymentDeliveryPhone"] });
  }

  // Check part exchange bike details
  if (data.isBikeSwap) {
    if (!data.partExchangeBikeBrand?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Part exchange bike brand is required",
        path: ["partExchangeBikeBrand"],
      });
    }
    if (!data.partExchangeBikeModel?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Part exchange bike model is required",
        path: ["partExchangeBikeModel"],
      });
    }
    if (!data.partExchangeBikeType?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Part exchange bike type is required",
        path: ["partExchangeBikeType"],
      });
    }
  }
});

const CreateOrder = () => {
  const navigate = useNavigate();
  const { userProfile, user } = useAuth();
  const [activeTab, setActiveTab] = React.useState("details");
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const isAdmin = hasRole(userProfile, 'admin');
  const canBookForOthers = isAdmin || hasRole(userProfile, 'cs_agent' as any);
  const [bookFor, setBookFor] = React.useState<PickedAccount | null>(null);
  const contactBookUserId = bookFor?.id || (isAdmin ? null : user?.id ?? null);

  const form = useForm<CreateOrderFormData>({
    resolver: zodResolver(orderSchema),
    mode: "onChange", // Trigger validation on change for immediate feedback
    defaultValues: {
      sender: {
        name: "",
        email: "",
        phone: "+44",
        address: {
          street: "",
          city: "",
          state: "",
          zipCode: "",
          country: "",
          lat: undefined,
          lon: undefined,
        },
      },
      receiver: {
        name: "",
        email: "",
        phone: "+44",
        address: {
          street: "",
          city: "",
          state: "",
          zipCode: "",
          country: "",
          lat: undefined,
          lon: undefined,
        },
      },
      bikeQuantity: 1,
      bikes: [{ brand: "", model: "", type: "", value: "" }],
      customerOrderNumber: "",
      needsPaymentOnCollection: false,
      paymentCollectionPhone: "",
      needsPaymentOnDelivery: false,
      paymentDeliveryPhone: "",
      isBikeSwap: false,
      partExchangeBikeBrand: "",
      partExchangeBikeModel: "",
      partExchangeBikeType: "",
      partExchangeBikeValue: "",
      isEbayOrder: false,
      collectionCode: "",
      deliveryInstructions: "",
      needsInspection: false,
      inspectionType: "inspection_and_service",
      isBoxMyBike: false,
      isWarehouseStorage: false,
      boxBuyer: { name: "", email: "", phone: "+44" },
      // Legacy fields for backward compatibility
      bikeBrand: "",
      bikeModel: "",
    },
  });

  const isBoxMyBikeRaw = form.watch("isBoxMyBike");
  const isWarehouseStorage = form.watch("isWarehouseStorage");
  // Both options deliver to our depot, so the receiver is auto-filled and hidden.
  const isBoxMyBike = isBoxMyBikeRaw || isWarehouseStorage;

  // Auto-fill receiver with depot when Box My Bike toggled on; clear when toggled off
  React.useEffect(() => {
    if (isBoxMyBike) {
      form.setValue("receiver", DEPOT_RECEIVER as any, { shouldValidate: true });
      if (activeTab === "receiver") setActiveTab("sender");
    } else {
      // Only reset if receiver still matches depot (avoid clobbering user edits)
      const current = form.getValues("receiver");
      if (current?.email === DEPOT_RECEIVER.email && current?.address?.zipCode === DEPOT_RECEIVER.address.zipCode) {
        form.setValue("receiver", {
          name: "",
          email: "",
          phone: "+44",
          address: { street: "", city: "", state: "", zipCode: "", country: "", lat: undefined, lon: undefined },
        } as any, { shouldValidate: true });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isBoxMyBike]);

  const detailsFields = form.watch([
    "bikeQuantity",
    "bikes",
    "isEbayOrder",
    "collectionCode",
    "needsPaymentOnCollection",
    "paymentCollectionPhone",
    "needsPaymentOnDelivery",
    "paymentDeliveryPhone",
    "isBikeSwap",
    "partExchangeBikeBrand",
    "partExchangeBikeModel",
    "partExchangeBikeType"
  ]);
  const senderFields = form.watch([
    "sender.name", 
    "sender.email", 
    "sender.phone", 
    "sender.address.street",
    "sender.address.city",
    "sender.address.state",
    "sender.address.zipCode",
    "sender.address.country"
  ]);
  const receiverFields = form.watch([
    "receiver.name", 
    "receiver.email", 
    "receiver.phone", 
    "receiver.address.street",
    "receiver.address.city",
    "receiver.address.state",
    "receiver.address.zipCode",
    "receiver.address.country"
  ]);

  const isDetailsValid = React.useMemo(() => {
    const bikeQuantity = form.getValues("bikeQuantity");
    const bikes = form.getValues("bikes") || [];
    const bikesValid = bikeQuantity >= 1 && bikes.length === bikeQuantity && 
           bikes.every(bike => bike && bike.brand && bike.model && bike.type && bike.value &&
                              bike.brand.trim() !== '' && bike.model.trim() !== '' && bike.type.trim() !== '' && bike.value.trim() !== '');
    
    // Check conditional field requirements
    const isEbayOrder = form.getValues("isEbayOrder");
    const collectionCode = form.getValues("collectionCode");
    const needsPaymentOnCollection = form.getValues("needsPaymentOnCollection");
    const paymentCollectionPhone = form.getValues("paymentCollectionPhone");
    const isBikeSwap = form.getValues("isBikeSwap");
    const partExchangeBikeBrand = form.getValues("partExchangeBikeBrand");
    const partExchangeBikeModel = form.getValues("partExchangeBikeModel");
    const partExchangeBikeType = form.getValues("partExchangeBikeType");
    
    // eBay validation
    const ebayValid = !isEbayOrder || (collectionCode && collectionCode.trim() !== '');
    
    // Payment collection validation
    const paymentValid = (!needsPaymentOnCollection || (paymentCollectionPhone && paymentCollectionPhone.trim() !== ''))
      && !payOnDeliveryError(!!form.getValues("needsPaymentOnDelivery"), form.getValues("paymentDeliveryPhone"));
    
    // Part exchange validation
    const swapValid = !isBikeSwap || (
      partExchangeBikeBrand && partExchangeBikeBrand.trim() !== '' &&
      partExchangeBikeModel && partExchangeBikeModel.trim() !== '' &&
      partExchangeBikeType && partExchangeBikeType.trim() !== ''
    );
    
    return bikesValid && ebayValid && paymentValid && swapValid;
  }, [detailsFields, form]);

  const isSenderValid = React.useMemo(() => {
    const allFieldsFilled = senderFields.every(field => field && String(field).trim() !== '');
    
    const senderEmail = form.getValues("sender.email");
    const senderPhone = form.getValues("sender.phone");
    
    const isEmailValid = EMAIL_REGEX.test(senderEmail);
    const isPhoneValid = UK_PHONE_REGEX.test(senderPhone);
    
    return allFieldsFilled && isEmailValid && isPhoneValid;
  }, [senderFields, form]);

  const isReceiverValid = React.useMemo(() => {
    const allFieldsFilled = receiverFields.every(field => field && String(field).trim() !== '');
    
    const receiverEmail = form.getValues("receiver.email");
    const receiverPhone = form.getValues("receiver.phone");
    
    const isEmailValid = EMAIL_REGEX.test(receiverEmail);
    const isPhoneValid = UK_PHONE_REGEX.test(receiverPhone);
    
    return allFieldsFilled && isEmailValid && isPhoneValid;
  }, [receiverFields, form]);

  const onSubmit = async (data: CreateOrderFormData) => {
    setIsSubmitting(true);
    try {
      // Transform the new format to include legacy fields for backward compatibility
      let deliveryInstructions = data.deliveryInstructions || '';
      
      // Add bike details when multiple bikes
      if (data.bikes && data.bikes.length > 1) {
        const bikeList = data.bikes
          .map((bike, index) => `${index + 1}. ${bike.brand} ${bike.model} (${bike.type})`)
          .join('\n');
        deliveryInstructions += `\n\nBikes to collect:\n${bikeList}`;
      }
      
      // Add collection code for eBay orders
      if (data.isEbayOrder && data.collectionCode) {
        deliveryInstructions += `\n\nCollection code: ${data.collectionCode}`;
      }
      
      // Add payment collection message when required
      if (data.needsPaymentOnCollection && data.paymentCollectionPhone) {
        deliveryInstructions += `\n\nPayment required when collecting, please call ${data.paymentCollectionPhone}`;
      }
      
      // Pay on delivery: shown to the driver before the bike is handed over
      if (data.needsPaymentOnDelivery && data.paymentDeliveryPhone) {
        deliveryInstructions += `\n\nDo not hand over until payment is confirmed, please call ${data.paymentDeliveryPhone}`;
      }

      const transformedData = {
        ...data,
        bikeBrand: data.bikes.length > 1 ? 'Multiple bikes' : (data.bikes[0]?.brand || ''),
        bikeModel: data.bikes.length > 1 ? `${data.bikes.length} bikes` : (data.bikes[0]?.model || ''),
        bikeType: data.bikes.length > 1 ? 'Multiple types' : (data.bikes[0]?.type || ''),
        bikeQuantity: data.bikeQuantity,
        deliveryInstructions: deliveryInstructions.trim(),
      };
      
      const order = await createOrder({ ...transformedData, onBehalfOfUserId: bookFor?.id } as any);
      toast.success("Order created successfully!");

      // Business accounts go straight to setting collection availability — only when they are the sender
      const isBusinessAccount = Boolean(userProfile?.is_business) || hasRole(userProfile, 'b2b_customer');
      const norm = (v?: string | null) => (v || "").trim().toLowerCase();
      const orderSenderEmail = norm(data.sender?.email);
      const isSenderOnOrder =
        !!orderSenderEmail &&
        (orderSenderEmail === norm(userProfile?.email) ||
          orderSenderEmail === norm((userProfile as any)?.accounts_email));

      if (!bookFor && isBusinessAccount && isSenderOnOrder && order?.id) {
        toast.info("Set your collection availability now — no need to wait for the email.");
        navigate(`/sender-availability/${order.id}`);
      } else {
        navigate(`/dashboard`);
      }

    } catch (error) {
      console.error("Error creating order:", error);
      toast.error("Failed to create order. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleNextToSender = () => {
    if (isDetailsValid) {
      setActiveTab("sender");
    } else {
      toast.error("Please complete all required fields in Bike Details.");
    }
  };

  const handleNextToReceiver = () => {
    if (isSenderValid) {
      setActiveTab("receiver");
      return;
    }
    
    const senderPhone = form.getValues("sender.phone");
    const senderEmail = form.getValues("sender.email");
    const senderName = form.getValues("sender.name");
    const address = form.getValues("sender.address");
    
    if (!senderName || senderName.trim().length < 2) {
      toast.error("Please enter the sender's full name.");
    } else if (!senderEmail || !EMAIL_REGEX.test(senderEmail)) {
      toast.error("Please enter a valid email address for the sender.");
    } else if (!senderPhone || senderPhone.trim() === '') {
      toast.error("Please enter the sender's phone number.");
    } else if (senderPhone.startsWith('+44') && senderPhone.substring(3).startsWith('0')) {
      toast.error("Remove the leading 0 after +44 (e.g. +447123456789, not +440712...)");
    } else if (senderPhone.startsWith('+44') && senderPhone.substring(3).replace(/\D/g, '').length > 10) {
      toast.error("Phone number is too long — must be +44 followed by exactly 10 digits.");
    } else if (senderPhone.startsWith('+44') && senderPhone.substring(3).replace(/\D/g, '').length < 10) {
      toast.error("Phone number is too short — must be +44 followed by exactly 10 digits.");
    } else if (!senderPhone.startsWith('+44')) {
      toast.error("Phone number must start with +44.");
    } else if (!address?.street || !address?.city || !address?.state || !address?.zipCode) {
      toast.error("Please complete the sender's address (street, city, county, and postcode are required).");
    } else {
      toast.error("Please fill in all required fields in Collection Information.");
    }
  };

  const fillMyDetails = (prefix: "sender" | "receiver") => {
    if (!userProfile) {
      toast.error("Profile information not available. Please complete your profile first.");
      navigate("/profile");
      return;
    }

    // Check if essential profile data is missing
    const missingFields = [];
    if (!userProfile.name) missingFields.push("name");
    if (!userProfile.email) missingFields.push("email");
    if (!userProfile.phone) missingFields.push("phone");
    if (!userProfile.address_line_1) missingFields.push("address");

    if (missingFields.length > 0) {
      toast.error(`Please complete your profile first. Missing: ${missingFields.join(", ")}`);
      navigate("/profile");
      return;
    }

    // Format phone number to ensure +44 prefix
    let formattedPhone = userProfile.phone || "";
    if (formattedPhone && !formattedPhone.startsWith("+44")) {
      // Remove any leading zeros and add +44
      formattedPhone = formattedPhone.replace(/^0+/, "");
      formattedPhone = `+44${formattedPhone}`;
    }

    // Fill contact information
    form.setValue(`${prefix}.name`, userProfile.name);
    form.setValue(`${prefix}.email`, userProfile.email);
    form.setValue(`${prefix}.phone`, formattedPhone);

    // Fill address information
    form.setValue(`${prefix}.address.street`, userProfile.address_line_1);
    form.setValue(`${prefix}.address.city`, userProfile.city || "");
    form.setValue(`${prefix}.address.state`, userProfile.county || userProfile.address_line_2 || "");
    form.setValue(`${prefix}.address.zipCode`, userProfile.postal_code || "");
    form.setValue(`${prefix}.address.country`, userProfile.country || "United Kingdom");
    
    // Set coordinates if available
    if (userProfile.latitude && userProfile.longitude) {
      form.setValue(`${prefix}.address.lat`, userProfile.latitude);
      form.setValue(`${prefix}.address.lon`, userProfile.longitude);
    }

    toast.success("Details filled from your profile");
  };

  const fillFromContact = (contact: Contact, prefix: "sender" | "receiver") => {
    // Format phone number to ensure +44 prefix
    let formattedPhone = contact.phone || "+44";
    if (formattedPhone && !formattedPhone.startsWith("+44")) {
      formattedPhone = formattedPhone.replace(/^0+/, "");
      formattedPhone = `+44${formattedPhone}`;
    }

    // Fill contact information
    form.setValue(`${prefix}.name`, contact.name || "");
    form.setValue(`${prefix}.email`, contact.email || "");
    form.setValue(`${prefix}.phone`, formattedPhone);

    // Fill address information
    form.setValue(`${prefix}.address.street`, contact.street || "");
    form.setValue(`${prefix}.address.city`, contact.city || "");
    form.setValue(`${prefix}.address.state`, contact.state || "");
    form.setValue(`${prefix}.address.zipCode`, contact.postal_code || "");
    form.setValue(`${prefix}.address.country`, contact.country || "United Kingdom");
    
    // Set coordinates if available
    if (contact.lat && contact.lon) {
      form.setValue(`${prefix}.address.lat`, contact.lat);
      form.setValue(`${prefix}.address.lon`, contact.lon);
    }

    toast.success(`Filled from ${contact.name}`);
  };

  return (
    <Layout>
      <div className="mx-auto max-w-5xl px-4 sm:px-6">
        <DashboardHeader>
          <div>
            <h1>Create new order</h1>
            <p className="text-muted-foreground">Add the bike, collection contact and delivery contact.</p>
          </div>
        </DashboardHeader>
        <Card>
          <CardHeader>
            <CardTitle>Order Details</CardTitle>
            <CardDescription>
              Enter the order information to create a new courier order.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {canBookForOthers && (
              <div className="mb-6 space-y-2">
                <label className="text-sm font-medium">Book for account</label>
                <CustomerAccountPicker
                  value={bookFor}
                  onChange={setBookFor}
                  emptyLabel="Leave empty to book under your own account."
                />
              </div>
            )}
            <Form {...form}>
              <form onKeyDown={(e) => {
                // Phone keyboard Enter/Go must never submit the booking or jump steps.
                const t = e.target as HTMLElement;
                if (e.key === "Enter" && t.tagName === "INPUT") {
                  e.preventDefault();
                  const fields = Array.from(e.currentTarget.querySelectorAll<HTMLElement>("input:not([type=hidden]):not([disabled]), textarea, button[role=combobox]")).filter((el) => el.offsetParent !== null);
                  fields[fields.indexOf(t) + 1]?.focus();
                }
              }} onSubmit={form.handleSubmit(onSubmit, (errors) => {
                // Handle validation errors with user feedback
                console.log("Form validation errors:", errors);
                
                // Check which tab has errors and navigate there
                const hasDetailsErrors = errors.bikes || errors.bikeQuantity || errors.isEbayOrder || 
                  errors.collectionCode || errors.needsPaymentOnCollection || 
                  errors.paymentCollectionPhone || errors.paymentDeliveryPhone || errors.isBikeSwap || 
                  errors.partExchangeBikeBrand || errors.partExchangeBikeModel || errors.partExchangeBikeType;
                
                const hasSenderErrors = errors.sender;
                const hasReceiverErrors = errors.receiver;
                
                if (hasDetailsErrors) {
                  setActiveTab("details");
                  toast.error("Please complete all required fields in Bike Details.");
                } else if (hasSenderErrors) {
                  setActiveTab("sender");
                  toast.error("Please complete all required fields in Collection Information.");
                } else if (hasReceiverErrors) {
                  setActiveTab("receiver");
                  toast.error("Please complete all required fields in Delivery Information.");
                } else {
                  // Generic error for any other validation failure
                  const firstErrorKey = Object.keys(errors)[0];
                  const firstError = errors[firstErrorKey as keyof typeof errors];
                  const errorMessage = typeof firstError === 'object' && firstError && 'message' in firstError 
                    ? String(firstError.message) 
                    : "Please complete all required fields.";
                  toast.error(errorMessage);
                }
              })} className="space-y-6">
                <Tabs value={activeTab} onValueChange={(value) => {
                  if (value === "sender" && !isDetailsValid) {
                    toast.error("Please complete Bike Details first.");
                    return;
                  }
                  if (value === "receiver" && (!isDetailsValid || !isSenderValid)) {
                    toast.error("Please complete previous steps first.");
                    return;
                  }
                  setActiveTab(value);
                }} className="flex flex-col lg:flex-row gap-6">
                  <div className="w-full shrink-0 space-y-4 lg:w-64">
                    <h3 className="text-base font-medium mb-2">Order Steps</h3>
                    <TabsList orientation="vertical" className="w-full border bg-muted/60">
                      <TabsTrigger 
                        value="details" 
                        className="justify-start text-left"
                        icon={<Bike className="h-4 w-4" />}
                      >
                        Bike Details
                      </TabsTrigger>
                      <TabsTrigger 
                        value="sender" 
                        className={cn("justify-start text-left", !isDetailsValid && "opacity-50")}
                        icon={<PackageCheck className="h-4 w-4" />}
                      >
                        Collection Information
                      </TabsTrigger>
                      {!isBoxMyBike && (
                        <TabsTrigger 
                          value="receiver" 
                          className={cn("justify-start text-left", (!isSenderValid || !isDetailsValid) && "opacity-50")}
                          icon={<Truck className="h-4 w-4" />}
                        >
                          Delivery Information
                        </TabsTrigger>
                      )}
                    </TabsList>
                    
                    <div className="text-sm text-muted-foreground pt-4 hidden lg:block">
                      <p>Complete all steps to create your bicycle courier order.</p>
                    </div>
                  </div>

                  <div className="flex-1 min-w-0 overflow-hidden">
                    <TabsContent value="details" className="space-y-6 mt-0">
                      <OrderDetails control={form.control} />
                      <OrderOptions control={form.control} />
                      {isBoxMyBikeRaw && (
                        <div className="space-y-4 rounded-md border p-4">
                          <div>
                            <h3 className="text-lg font-medium">Buyer Details</h3>
                            <p className="text-sm text-muted-foreground">
                              The bike is delivered to our depot for boxing, so tell us who the boxed bike
                              is ultimately going to. We'll keep them updated by email.
                            </p>
                          </div>
                          <div className="grid gap-4 sm:grid-cols-3">
                            <FormField
                              control={form.control}
                              name="boxBuyer.name"
                              render={({ field }) => (
                                <FormItem>
                                  <FormLabel>Buyer name</FormLabel>
                                  <FormControl>
                                    <Input placeholder="Full name" {...field} value={field.value || ""} />
                                  </FormControl>
                                  <FormMessage />
                                </FormItem>
                              )}
                            />
                            <FormField
                              control={form.control}
                              name="boxBuyer.email"
                              render={({ field }) => (
                                <FormItem>
                                  <FormLabel>Buyer email</FormLabel>
                                  <FormControl>
                                    <Input type="email" placeholder="buyer@example.com" {...field} value={field.value || ""} />
                                  </FormControl>
                                  <FormMessage />
                                </FormItem>
                              )}
                            />
                            <FormField
                              control={form.control}
                              name="boxBuyer.phone"
                              render={({ field }) => (
                                <FormItem>
                                  <FormLabel>Buyer phone</FormLabel>
                                  <FormControl>
                                    <Input placeholder="+447123456789" {...field} value={field.value || ""} />
                                  </FormControl>
                                  <FormMessage />
                                </FormItem>
                              )}
                            />
                          </div>
                        </div>
                      )}
                      <DeliveryInstructions control={form.control} />

                      <div className="flex justify-end">
                         <Button 
                          type="button" 
                          onClick={handleNextToSender}
                        >
                          Next: Collection Information
                        </Button>
                      </div>
                    </TabsContent>

                    <TabsContent value="sender" className="space-y-6 mt-0">
                      <div className="overflow-hidden">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
                          <h3 className="text-lg font-medium">Collection Contact Information</h3>
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => fillMyDetails("sender")}
                            className="flex w-full items-center gap-2 sm:w-auto"
                          >
                            <User className="h-4 w-4" />
                            Fill in my details
                          </Button>
                        </div>
                        <div className="mb-4">
                          <ContactSelector
                            userId={contactBookUserId}
                            onSelect={(contact) => fillFromContact(contact, "sender")}
                            placeholder="Select from address book..."
                          />
                        </div>
                        <ContactForm control={form.control} prefix="sender" />
                      </div>

                      <div>
                        <h3 className="text-lg font-medium mb-4">Collection Address</h3>
                        <AddressForm 
                          control={form.control} 
                          prefix="sender.address" 
                          setValue={form.setValue}
                        />
                      </div>

                      <div className="flex flex-col sm:flex-row gap-3 sm:justify-between">
                        <Button 
                          type="button" 
                          variant="outline" 
                          onClick={() => setActiveTab("details")}
                          className="w-full sm:w-auto"
                        >
                          Back to Order Details
                        </Button>
                        {isBoxMyBike ? (
                          <Button 
                            type="submit"
                            className="w-full sm:w-auto"
                            disabled={isSubmitting}
                          >
                            {isSubmitting ? "Creating Order..." : isWarehouseStorage ? "Book Warehouse Storage" : "Book Box My Bike"}
                          </Button>
                        ) : (
                          <Button 
                            type="button" 
                            onClick={handleNextToReceiver}
                              className="w-full sm:w-auto"
                          >
                            Next: Delivery Information
                          </Button>
                        )}
                      </div>
                    </TabsContent>

                    {!isBoxMyBike && (<TabsContent value="receiver" className="space-y-6 mt-0">
                      <div className="overflow-hidden">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
                          <h3 className="text-lg font-medium">Delivery Contact Information</h3>
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => fillMyDetails("receiver")}
                            className="flex w-full items-center gap-2 sm:w-auto"
                          >
                            <User className="h-4 w-4" />
                            Fill in my details
                          </Button>
                        </div>
                        <div className="mb-4">
                          <ContactSelector
                            userId={contactBookUserId}
                            onSelect={(contact) => fillFromContact(contact, "receiver")}
                            placeholder="Select from address book..."
                          />
                        </div>
                        <ContactForm control={form.control} prefix="receiver" />
                      </div>

                      <div>
                        <h3 className="text-lg font-medium mb-4">Delivery Address</h3>
                        <AddressForm 
                          control={form.control} 
                          prefix="receiver.address" 
                          setValue={form.setValue}
                        />
                      </div>

                      <div className="flex flex-col sm:flex-row gap-3 sm:justify-between">
                        <Button 
                          type="button" 
                          variant="outline" 
                          onClick={() => setActiveTab("sender")}
                          className="w-full sm:w-auto"
                        >
                          Back to Collection Information
                        </Button>
                        <Button 
                          type="submit" 
                          className="w-full sm:w-auto"
                          disabled={isSubmitting}
                        >
                          {isSubmitting ? "Creating Order..." : "Create Order"}
                        </Button>
                      </div>
                    </TabsContent>)}
                  </div>
                </Tabs>
              </form>
            </Form>
          </CardContent>
        </Card>
      </div>
    </Layout>
  );
};

export default CreateOrder;
