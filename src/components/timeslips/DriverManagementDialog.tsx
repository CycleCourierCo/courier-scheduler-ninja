import { CardListSkeleton } from "@/components/ui/table-states";
import React, { useState } from 'react';
import FleetVehicleWarnings from "@/components/fleet/FleetVehicleWarnings";
import { UserProfile } from '@/types/user';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Edit, Save, X } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { listVehicles } from '@/services/vehicleService';
import { toast } from 'sonner';

interface DriverManagementDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

const DriverManagementDialog: React.FC<DriverManagementDialogProps> = ({
  isOpen,
  onClose,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<Partial<UserProfile>>({});
  const queryClient = useQueryClient();

  const { data: drivers, isLoading } = useQuery({
    queryKey: ['drivers'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('role', 'driver')
        .order('name', { ascending: true });
      if (error) throw error;
      return data;
    },
    enabled: isOpen,
  });

  const { data: vehicles } = useQuery({
    queryKey: ['vehicles-for-driver-defaults'],
    queryFn: listVehicles,
    enabled: isOpen,
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, updates }: { id: string; updates: Partial<UserProfile> }) => {
      const { data, error } = await supabase
        .from('profiles')
        .update(updates)
        .eq('id', id)
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['drivers'] });
      toast.success('Driver updated successfully');
      setEditingId(null);
    },
    onError: () => {
      toast.error('Failed to update driver');
    },
  });

  const handleEdit = (driver: UserProfile) => {
    setEditingId(driver.id);
    setEditForm(driver);
  };

  const handleSave = () => {
    if (editingId && editForm) {
      updateMutation.mutate({ id: editingId, updates: editForm });
    }
  };

  const handleCancel = () => {
    setEditingId(null);
    setEditForm({});
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-4xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Manage Drivers</DialogTitle>
        </DialogHeader>

        {isLoading ? (
          <CardListSkeleton rows={3} label="Loading drivers" />
        ) : (
          <div className="space-y-4">
            {drivers?.map((driver) => (
              <Card key={driver.id}>
                <CardHeader>
                  <CardTitle className="flex items-center justify-between">
                    <span>{driver.name}</span>
                    {editingId === driver.id ? (
                      <div className="flex gap-2">
                        <Button size="sm" onClick={handleSave}>
                          <Save className="h-4 w-4 mr-1" />
                          Save
                        </Button>
                        <Button size="sm" variant="outline" onClick={handleCancel}>
                          <X className="h-4 w-4 mr-1" />
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <Button size="sm" variant="outline" onClick={() => handleEdit(driver)}>
                        <Edit className="h-4 w-4 mr-1" />
                        Edit
                      </Button>
                    )}
                  </CardTitle>
                </CardHeader>

                <CardContent>
                  {editingId === driver.id ? (
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <Label htmlFor={`email-${driver.id}`}>Email</Label>
                        <Input
                          id={`email-${driver.id}`}
                          value={editForm.email || ''}
                          onChange={(e) =>
                            setEditForm({ ...editForm, email: e.target.value })
                          }
                        />
                      </div>
                      <div>
                        <Label htmlFor={`phone-${driver.id}`}>Phone</Label>
                        <Input
                          id={`phone-${driver.id}`}
                          value={editForm.phone || ''}
                          onChange={(e) =>
                            setEditForm({ ...editForm, phone: e.target.value })
                          }
                        />
                      </div>
                      <div>
                        <Label htmlFor={`hourly_rate-${driver.id}`}>Hourly Rate (£)</Label>
                        <Input
                          id={`hourly_rate-${driver.id}`}
                          type="number"
                          step="0.01"
                          value={editForm.hourly_rate ?? 11}
                          onChange={(e) =>
                            setEditForm({
                              ...editForm,
                              hourly_rate: parseFloat(e.target.value),
                            })
                          }
                        />
                      </div>
                      <div>
                        <Label htmlFor={`van_allowance-${driver.id}`}>Van Allowance (£)</Label>
                        <Input
                          id={`van_allowance-${driver.id}`}
                          type="number"
                          step="0.01"
                          value={editForm.van_allowance ?? 0}
                          onChange={(e) =>
                            setEditForm({
                              ...editForm,
                              van_allowance: parseFloat(e.target.value),
                            })
                          }
                        />
                      </div>
                      <div className="flex items-center space-x-2">
                        <Switch
                          id={`uses_own_van-${driver.id}`}
                          checked={editForm.uses_own_van || false}
                          onCheckedChange={(checked) =>
                            setEditForm({ ...editForm, uses_own_van: checked })
                          }
                        />
                        <Label htmlFor={`uses_own_van-${driver.id}`}>Uses Own Van</Label>
                      </div>
                      <div className="flex items-center space-x-2">
                        <Switch
                          id={`is_active-${driver.id}`}
                          checked={editForm.is_active !== false}
                          onCheckedChange={(checked) =>
                            setEditForm({ ...editForm, is_active: checked })
                          }
                        />
                        <Label htmlFor={`is_active-${driver.id}`}>Active</Label>
                      </div>
                      <div className="col-span-2">
                        <Label htmlFor={`default_vehicle-${driver.id}`}>Default Vehicle</Label>
                        <Select
                          value={(editForm as any).default_vehicle_id ?? 'none'}
                          onValueChange={(value) =>
                            setEditForm({ ...editForm, default_vehicle_id: value === 'none' ? null : value } as any)
                          }
                        >
                          <SelectTrigger id={`default_vehicle-${driver.id}`}>
                            <SelectValue placeholder="No default vehicle" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">No default vehicle</SelectItem>
                            {vehicles?.map((v) => (
                              <SelectItem key={v.id} value={v.id}>
                                {v.registration}{v.make ? ` — ${v.make}` : ''}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FleetVehicleWarnings vehicleIds={[(editForm as any).default_vehicle_id]} context="driver_default_vehicle" />
                        <p className="text-xs text-muted-foreground mt-1">
                          Auto-assigned to new timeslips generated for this driver.
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-4 text-sm">
                      <div>
                        <span className="text-muted-foreground">Email:</span>{' '}
                        {driver.email || 'N/A'}
                      </div>
                      <div>
                        <span className="text-muted-foreground">Phone:</span>{' '}
                        {driver.phone || 'N/A'}
                      </div>
                      <div>
                        <span className="text-muted-foreground">Hourly Rate:</span>{' '}
                        £{(driver.hourly_rate ?? 11).toFixed(2)}/h
                      </div>
                      <div>
                        <span className="text-muted-foreground">Van Allowance:</span>{' '}
                        £{(driver.van_allowance ?? 0).toFixed(2)}
                      </div>
                      <div>
                        <span className="text-muted-foreground">Uses Own Van:</span>{' '}
                        {driver.uses_own_van ? 'Yes' : 'No'}
                      </div>
                      <div>
                        <span className="text-muted-foreground">Status:</span>{' '}
                        {driver.is_active ? 'Active' : 'Inactive'}
                      </div>
                      <div className="col-span-2">
                        <span className="text-muted-foreground">Default Vehicle:</span>{' '}
                        {(() => {
                          const v = vehicles?.find((x) => x.id === (driver as any).default_vehicle_id);
                          return v ? `${v.registration}${v.make ? ` — ${v.make}` : ''}` : 'None';
                        })()}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default DriverManagementDialog;
