import React, { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { UserProfile, UserRole, DEFAULT_OPENING_HOURS } from "@/types/user";
import { DriverAvailabilityTab } from "./DriverAvailabilityTab";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import OpeningHoursEditor from "./OpeningHoursEditor";
import DriverLicenceTab from "./DriverLicenceTab";
import { listVehicles, type Vehicle } from "@/services/vehicleService";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { ExternalLink } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { hasRole } from "@/lib/roles";

/** Admin-only switch that moves one driver onto the in-house driver app. Saves straight away. */
function InhouseAppSwitch({ user }: { user: UserProfile }) {
  const { userProfile } = useAuth();
  const [on, setOn] = useState(!!user.uses_inhouse_app);
  const [saving, setSaving] = useState(false);
  useEffect(() => { setOn(!!user.uses_inhouse_app); }, [user.id, user.uses_inhouse_app]);
  if (!hasRole(userProfile, "admin")) return null;
  const save = async (next: boolean) => {
    setSaving(true);
    const { data, error } = await (supabase as any).from("profiles").update({ uses_inhouse_app: next }).eq("id", user.id).select("uses_inhouse_app").maybeSingle();
    setSaving(false);
    if (error || data?.uses_inhouse_app !== next) {
      toast.error(/Shipday number/i.test(error?.message ?? "") ? error!.message : "Couldn't change the driver app setting. Try again.");
      return;
    }
    setOn(next);
    user.uses_inhouse_app = next;
    toast.success(next ? "This driver now uses the new driver app" : "This driver is back on Shipday only");
  };
  return (
    <div className="flex items-center justify-between gap-3 rounded-md border p-3 min-w-0 sm:col-span-2">
      <div className="min-w-0">
        <Label htmlFor="edit-inhouse-app" className="cursor-pointer">Uses the new driver app</Label>
        <p className="text-sm text-muted-foreground">Start shift in the yard, loading list and loader sign-off before stops unlock. Saves straight away.</p>
      </div>
      <Switch id="edit-inhouse-app" checked={on} disabled={saving} onCheckedChange={save} />
    </div>
  );
}

interface EditUserDialogProps {
  user: UserProfile | null;
  isOpen: boolean;
  onClose: () => void;
  onSave: (userId: string, updates: Partial<UserProfile>) => Promise<void>;
  roles?: UserRole[];
}

export const EditUserDialog: React.FC<EditUserDialogProps> = ({
  user,
  isOpen,
  onClose,
  onSave,
  roles,
}) => {
  const [formData, setFormData] = useState<Partial<UserProfile>>({});
  const [saving, setSaving] = useState(false);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [creatingQbCustomer, setCreatingQbCustomer] = useState(false);

  useEffect(() => {
    listVehicles().then(setVehicles).catch(() => setVehicles([]));
  }, []);

  useEffect(() => {
    if (user) {
      setFormData({
        name: user.name,
        email: user.email,
        phone: user.phone,
        company_name: user.company_name,
        website: user.website,
        accounts_email: user.accounts_email,
        address_line_1: user.address_line_1,
        address_line_2: user.address_line_2,
        city: user.city,
        postal_code: user.postal_code,
        account_status: user.account_status,
        special_rate_code: user.special_rate_code,
        special_rate_price: user.special_rate_price,
        large_bike_rate_code: user.large_bike_rate_code ?? null,
        large_bike_rate_price: user.large_bike_rate_price ?? null,
        opening_hours: user.opening_hours || DEFAULT_OPENING_HOURS,
        is_test_account: user.is_test_account,
        show_sender_on_label: user.show_sender_on_label ?? false,
        hourly_rate: user.hourly_rate,
        pay_type: user.pay_type ?? 'hourly',
        per_mile_rate: user.per_mile_rate ?? null,
        workshop_hourly_rate: user.workshop_hourly_rate,
        uses_own_van: user.uses_own_van,
        van_allowance: user.van_allowance,
        is_active: user.is_active,
        available_hours: user.available_hours,
        shipday_driver_id: user.shipday_driver_id,
        shipday_driver_name: user.shipday_driver_name,
        default_vehicle_id: user.default_vehicle_id,
        quickbooks_customer_id: user.quickbooks_customer_id,
        licence_front_path: user.licence_front_path ?? null,
        licence_back_path: user.licence_back_path ?? null,
        licence_check_code_path: user.licence_check_code_path ?? null,
        licence_number: user.licence_number ?? null,
        licence_expiry: user.licence_expiry ?? null,
        licence_updated_at: user.licence_updated_at ?? null,
      });
    }
  }, [user]);

  const handleSave = async () => {
    if (!user) return;

    setSaving(true);
    try {
      const newEmail = formData.email?.trim().toLowerCase();
      // Always sync: the shown email can differ from the real sign-in email.
      if (newEmail) {
        const { data, error } = await supabase.functions.invoke('update-user-email', {
          body: { userId: user.id, email: newEmail },
        });
        if (error) {
          let bodyMsg: string | undefined;
          try {
            const ctx: any = (error as any)?.context;
            if (ctx && typeof ctx.json === 'function') {
              const parsed = await ctx.json();
              if (parsed?.error) bodyMsg = String(parsed.error);
            }
          } catch { /* ignore */ }
          throw new Error(bodyMsg || error.message);
        }
        if (data?.error) throw new Error(String(data.error));
        toast.success('Login email updated — they now sign in with the new address.');
      }
      await onSave(user.id, formData);
      onClose();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save changes');
    } finally {
      setSaving(false);
    }
  };

  if (!user) return null;

  const handleCreateQuickBooksCustomer = async () => {
    if (!user) return;
    const qbEmail = formData.accounts_email?.trim() || formData.email?.trim();
    if (!qbEmail) {
      toast.error('Profile must have an email or accounts email before syncing to QuickBooks');
      return;
    }
    setCreatingQbCustomer(true);
    try {
      const { data, error } = await supabase.functions.invoke('create-quickbooks-customer', {
        body: { userId: user.id },
      });
      if (error) {
        // Extract structured `error` field from the edge function's JSON body.
        let bodyMsg: string | undefined;
        try {
          const ctx: any = (error as any)?.context;
          if (ctx && typeof ctx.json === 'function') {
            const parsed = await ctx.json();
            if (parsed?.error) bodyMsg = String(parsed.error);
          }
        } catch { /* ignore */ }
        throw new Error(bodyMsg || error.message);
      }
      const customerId = (data as any)?.customerId;
      if (!customerId) throw new Error('No customer ID returned');
      setFormData(prev => ({ ...prev, quickbooks_customer_id: customerId }));
      toast.success(
        (data as any)?.alreadyExisted
          ? 'Linked existing QuickBooks customer'
          : 'Created customer in QuickBooks'
      );
    } catch (err: any) {
      console.error('Failed to create QB customer:', err);
      toast.error(err?.message || 'Failed to create QuickBooks customer');
    } finally {
      setCreatingQbCustomer(false);
    }
  };


  const isDriver = (roles?.includes('driver')) || user.role === 'driver';
  const isMechanic = (roles?.includes('mechanic')) || user.role === 'mechanic';
  const isBusiness = user.is_business;

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="w-[95vw] max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit User Profile</DialogTitle>
          <DialogDescription>
            Update user information and settings
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="basic" className="w-full">
          <TabsList className="flex w-full h-auto flex-nowrap justify-start gap-1 overflow-x-auto">
            <TabsTrigger value="basic" className="shrink-0 px-3 sm:flex-1">Basic</TabsTrigger>
            {isBusiness && <TabsTrigger value="business" className="shrink-0 px-3 sm:flex-1">Business</TabsTrigger>}
            <TabsTrigger value="address" className="shrink-0 px-3 sm:flex-1">Address</TabsTrigger>
            {isDriver && <TabsTrigger value="driver" className="shrink-0 px-3 sm:flex-1">Driver</TabsTrigger>}
            {isDriver && <TabsTrigger value="availability" className="shrink-0 px-3 sm:flex-1">Availability</TabsTrigger>}
            {isDriver && <TabsTrigger value="licence" className="shrink-0 px-3 sm:flex-1">Licence</TabsTrigger>}
            {(isMechanic || isDriver) && <TabsTrigger value="pay" className="shrink-0 px-3 sm:flex-1">Pay</TabsTrigger>}
          </TabsList>


          <TabsContent value="basic" className="space-y-4 mt-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2 min-w-0">
                <Label htmlFor="edit-name">Name</Label>
                <Input
                  id="edit-name"
                  value={formData.name || ''}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                />
              </div>
              <div className="space-y-2 min-w-0">
                <Label htmlFor="edit-email">Email</Label>
                <Input
                  id="edit-email"
                  type="email"
                  value={formData.email || ''}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                />
                <p className="text-xs text-muted-foreground">This is the email they sign in with.</p>
              </div>
              <div className="space-y-2 min-w-0">
                <Label htmlFor="edit-phone">Phone</Label>
                <Input
                  id="edit-phone"
                  value={formData.phone || ''}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                />
              </div>
              <div className="space-y-2 min-w-0">
                <Label htmlFor="edit-status">Account Status</Label>
                <Select 
                  value={formData.account_status || 'pending'} 
                  onValueChange={(value) => setFormData({ ...formData, account_status: value as any })}
                >
                  <SelectTrigger id="edit-status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pending">Pending</SelectItem>
                    <SelectItem value="approved">Approved</SelectItem>
                    <SelectItem value="rejected">Rejected</SelectItem>
                    <SelectItem value="suspended">Suspended</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </TabsContent>

          {isBusiness && (
            <TabsContent value="business" className="space-y-4 mt-4">
              <div className="flex items-center justify-between rounded-md border p-3 bg-muted/30">
                <div className="space-y-0.5">
                  <div className="text-sm font-medium">QuickBooks Customer</div>
                  <div className="text-xs text-muted-foreground">
                    {formData.quickbooks_customer_id
                      ? `Linked (ID: ${formData.quickbooks_customer_id})`
                      : 'Not linked to QuickBooks yet.'}
                  </div>
                </div>
                {formData.quickbooks_customer_id ? (
                  <Button asChild variant="outline" size="sm">
                    <a
                      href={`https://app.qbo.intuit.com/app/customerdetail?nameId=${formData.quickbooks_customer_id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      View in QuickBooks
                      <ExternalLink className="ml-1 h-3.5 w-3.5" />
                    </a>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleCreateQuickBooksCustomer}
                    disabled={creatingQbCustomer || !(formData.accounts_email?.trim() || formData.email?.trim())}
                    title={!(formData.accounts_email?.trim() || formData.email?.trim()) ? 'Email or accounts email required' : undefined}
                  >
                    {creatingQbCustomer ? 'Creating...' : 'Create customer in QuickBooks'}
                  </Button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

                <div className="space-y-2 min-w-0">
                  <Label htmlFor="edit-company">Company Name</Label>
                  <Input
                    id="edit-company"
                    value={formData.company_name || ''}
                    onChange={(e) => setFormData({ ...formData, company_name: e.target.value })}
                  />
                </div>
                <div className="space-y-2 min-w-0">
                  <Label htmlFor="edit-website">Website</Label>
                  <Input
                    id="edit-website"
                    value={formData.website || ''}
                    onChange={(e) => setFormData({ ...formData, website: e.target.value })}
                  />
                </div>
                <div className="space-y-2 min-w-0 sm:col-span-2">
                  <Label htmlFor="edit-accounts-email">Accounts Email</Label>
                  <Input
                    id="edit-accounts-email"
                    type="email"
                    value={formData.accounts_email || ''}
                    onChange={(e) => setFormData({ ...formData, accounts_email: e.target.value })}
                  />
                </div>
                <div className="space-y-2 min-w-0 sm:col-span-2">
                  <Label htmlFor="edit-special-rate-code">Special Rate Code</Label>
                  <Input
                    id="edit-special-rate-code"
                    placeholder="e.g., CONTRACT-001"
                    value={formData.special_rate_code || ''}
                    onChange={(e) => setFormData({ ...formData, special_rate_code: e.target.value || null })}
                  />
                  <p className="text-xs text-muted-foreground">
                    If set, all bikes will be invoiced using: "Collection and Delivery within England and Wales - Special Rate - {'{code}'}"
                  </p>
                </div>
                <div className="space-y-2 min-w-0 sm:col-span-2">
                  <Label htmlFor="edit-large-bike-rate-code">Big Bike Rate Code</Label>
                  <Input
                    id="edit-large-bike-rate-code"
                    placeholder="e.g., CONTRACT-001-BIG"
                    value={formData.large_bike_rate_code || ''}
                    onChange={(e) => setFormData({ ...formData, large_bike_rate_code: e.target.value || null })}
                  />
                  <p className="text-xs text-muted-foreground">
                    Optional. Used only for jobs ticked as "Charge big-bike rate", invoiced using: "Collection and Delivery within England and Wales - Special Rate - {'{code}'}"
                  </p>
                </div>
                <div className="space-y-2 min-w-0 sm:col-span-2">
                  <Label htmlFor="edit-special-rate-price">Special Rate Price (£ per delivery)</Label>
                  <Input
                    id="edit-special-rate-price"
                    type="number"
                    step="0.01"
                    placeholder="e.g., 45.00"
                    value={formData.special_rate_price ?? ''}
                    onChange={(e) => setFormData({ ...formData, special_rate_price: e.target.value ? parseFloat(e.target.value) : null })}
                  />
                  <p className="text-xs text-muted-foreground">
                    If set, this price per delivery will be used in profitability calculations instead of the standard bike-type pricing.
                  </p>
                </div>
                <div className="space-y-2 min-w-0 sm:col-span-2">
                  <Label htmlFor="edit-large-bike-rate-price">Big Bike Rate Price (£ per delivery)</Label>
                  <Input
                    id="edit-large-bike-rate-price"
                    type="number"
                    step="0.01"
                    placeholder="e.g., 150.00"
                    value={formData.large_bike_rate_price ?? ''}
                    onChange={(e) => setFormData({ ...formData, large_bike_rate_price: e.target.value ? parseFloat(e.target.value) : null })}
                  />
                  <p className="text-xs text-muted-foreground">
                    Optional. Used in profitability calculations for jobs ticked as "Charge big-bike rate" instead of the special rate price.
                  </p>
                </div>
                <div className="sm:col-span-2">
                  <OpeningHoursEditor
                    value={formData.opening_hours || DEFAULT_OPENING_HOURS}
                    onChange={(hours) => setFormData({ ...formData, opening_hours: hours })}
                  />
                </div>
                <div className="sm:col-span-2 flex items-center space-x-2 pt-2 border-t">
                  <Switch
                    id="edit-test-account"
                    checked={formData.is_test_account || false}
                    onCheckedChange={(checked) => setFormData({ ...formData, is_test_account: checked })}
                  />
                  <div>
                    <Label htmlFor="edit-test-account">Test Account</Label>
                    <p className="text-xs text-muted-foreground">
                      Disables Shipday sync and email sending for this account
                    </p>
                  </div>
                </div>
                <div className="sm:col-span-2 flex items-center space-x-2 pt-2 border-t">
                  <Switch
                    id="edit-show-sender-on-label"
                    checked={formData.show_sender_on_label || false}
                    onCheckedChange={(checked) => setFormData({ ...formData, show_sender_on_label: checked })}
                  />
                  <div>
                    <Label htmlFor="edit-show-sender-on-label">Show sender name on labels</Label>
                    <p className="text-xs text-muted-foreground">
                      Prints a "FROM" line with the sender's name on labels for this account's orders
                    </p>
                  </div>
                </div>

              </div>
            </TabsContent>
          )}

          <TabsContent value="address" className="space-y-4 mt-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2 min-w-0 sm:col-span-2">
                <Label htmlFor="edit-address1">Address Line 1</Label>
                <Input
                  id="edit-address1"
                  value={formData.address_line_1 || ''}
                  onChange={(e) => setFormData({ ...formData, address_line_1: e.target.value })}
                />
              </div>
              <div className="space-y-2 min-w-0 sm:col-span-2">
                <Label htmlFor="edit-address2">Address Line 2</Label>
                <Input
                  id="edit-address2"
                  value={formData.address_line_2 || ''}
                  onChange={(e) => setFormData({ ...formData, address_line_2: e.target.value })}
                />
              </div>
              <div className="space-y-2 min-w-0">
                <Label htmlFor="edit-city">City</Label>
                <Input
                  id="edit-city"
                  value={formData.city || ''}
                  onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                />
              </div>
              <div className="space-y-2 min-w-0">
                <Label htmlFor="edit-postal">Postal Code</Label>
                <Input
                  id="edit-postal"
                  value={formData.postal_code || ''}
                  onChange={(e) => setFormData({ ...formData, postal_code: e.target.value })}
                />
              </div>
            </div>
          </TabsContent>

          {isMechanic && (
            <TabsContent value="pay" className="space-y-4 mt-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2 min-w-0">
                  <Label htmlFor="edit-workshop-rate">Workshop Hourly Rate (£)</Label>
                  <Input
                    id="edit-workshop-rate"
                    type="number"
                    step="0.01"
                    value={formData.workshop_hourly_rate ?? ''}
                    onChange={(e) => setFormData({ ...formData, workshop_hourly_rate: e.target.value === '' ? null : parseFloat(e.target.value) })}
                  />
                  <p className="text-xs text-muted-foreground">
                    Used for mechanic clock-ins and workshop timeslips. If empty, the driver hourly rate is used, then £11.00/hr.
                  </p>
                </div>
              </div>
            </TabsContent>
          )}

          {isDriver && (
            <TabsContent value="driver" className="space-y-4 mt-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2 min-w-0">
                  <Label>Pay Type</Label>
                  <Select
                    value={formData.pay_type ?? 'hourly'}
                    onValueChange={(v) => setFormData({ ...formData, pay_type: v as 'hourly' | 'per_mile' })}
                  >
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="hourly">Hourly</SelectItem>
                      <SelectItem value="per_mile">Per mile</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {formData.pay_type === 'per_mile' ? (
                  <div className="space-y-2 min-w-0">
                    <Label htmlFor="edit-per-mile-rate">Per-mile Rate (£)</Label>
                    <Input
                      id="edit-per-mile-rate"
                      className="w-full"
                      type="number"
                      step="0.01"
                      min="0"
                      value={formData.per_mile_rate ?? ''}
                      onChange={(e) => setFormData({ ...formData, per_mile_rate: e.target.value === '' ? null : parseFloat(e.target.value) })}
                    />
                  </div>
                ) : (
                <div className="space-y-2 min-w-0">
                  <Label htmlFor="edit-hourly-rate">Driver Hourly Rate (£)</Label>
                  <Input
                    id="edit-hourly-rate"
                    className="w-full"
                    type="number"
                    step="0.01"
                    value={formData.hourly_rate || ''}
                    onChange={(e) => setFormData({ ...formData, hourly_rate: parseFloat(e.target.value) || 0 })}
                  />
                </div>
                )}
                <div className="space-y-2 min-w-0">
                  <Label htmlFor="edit-van-allowance">Van Allowance (£)</Label>
                  <Input
                    id="edit-van-allowance"
                    className="w-full"
                    type="number"
                    step="0.01"
                    value={formData.van_allowance || ''}
                    onChange={(e) => setFormData({ ...formData, van_allowance: parseFloat(e.target.value) || 0 })}
                  />
                </div>
                <div className="space-y-2 min-w-0">
                  <Label htmlFor="edit-available-hours">Available Hours/Day</Label>
                  <Input
                    id="edit-available-hours"
                    className="w-full"
                    type="number"
                    value={formData.available_hours || ''}
                    onChange={(e) => setFormData({ ...formData, available_hours: parseInt(e.target.value) || 0 })}
                  />
                </div>
                <div className="space-y-2 min-w-0">
                  <Label htmlFor="edit-shipday-id">Shipday Driver ID</Label>
                  <Input
                    id="edit-shipday-id"
                    className="w-full"
                    value={formData.shipday_driver_id || ''}
                    onChange={(e) => setFormData({ ...formData, shipday_driver_id: e.target.value })}
                  />
                </div>
                <div className="space-y-2 min-w-0 sm:col-span-2">
                  <Label htmlFor="edit-shipday-name">Shipday Driver Name</Label>
                  <Input
                    id="edit-shipday-name"
                    className="w-full"
                    placeholder="e.g., Hass, Maj, Sal"
                    value={formData.shipday_driver_name || ''}
                    onChange={(e) => setFormData({ ...formData, shipday_driver_name: e.target.value })}
                  />
                </div>
                <div className="space-y-2 min-w-0 sm:col-span-2">
                  <Label htmlFor="edit-default-vehicle">Default Vehicle</Label>
                  <Select
                    value={formData.default_vehicle_id ?? 'none'}
                    onValueChange={(value) => setFormData({ ...formData, default_vehicle_id: value === 'none' ? null : value })}
                  >
                    <SelectTrigger id="edit-default-vehicle" className="w-full">
                      <SelectValue placeholder="None" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None</SelectItem>
                      {vehicles.map((v) => (
                        <SelectItem key={v.id} value={v.id}>
                          {v.registration}{v.make ? ` — ${v.make}` : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    Auto-assigned to new timeslips generated for this driver.
                  </p>
                </div>
                <div className="flex items-center justify-between gap-3 rounded-md border p-3 min-w-0 sm:col-span-2">
                  <Label htmlFor="edit-uses-van" className="cursor-pointer">Uses Own Van</Label>
                  <Switch
                    id="edit-uses-van"
                    checked={formData.uses_own_van || false}
                    onCheckedChange={(checked) => setFormData({ ...formData, uses_own_van: checked })}
                  />
                </div>
                <div className="flex items-center justify-between gap-3 rounded-md border p-3 min-w-0 sm:col-span-2">
                  <Label htmlFor="edit-is-active" className="cursor-pointer">Active</Label>
                  <Switch
                    id="edit-is-active"
                    checked={formData.is_active !== false}
                    onCheckedChange={(checked) => setFormData({ ...formData, is_active: checked })}
                  />
                </div>
                <InhouseAppSwitch user={user} />
              </div>
            </TabsContent>
          )}


          {isDriver && (
            <TabsContent value="availability" className="space-y-4 mt-4">
              <DriverAvailabilityTab userId={user.id} />
            </TabsContent>
          )}

          {isDriver && (
            <TabsContent value="licence" className="space-y-4 mt-4">
              <DriverLicenceTab
                userId={user.id}
                formData={formData}
                onChange={(updates) => setFormData((prev) => ({ ...prev, ...updates }))}
              />
            </TabsContent>
          )}
        </Tabs>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? 'Saving...' : 'Save Changes'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
