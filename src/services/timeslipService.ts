import { supabase } from "@/integrations/supabase/client";
import { Timeslip, JobLocation, CustomAddon } from "@/types/timeslip";

const PAGE_SIZE = 1000;

// Fetch all rows from a query builder by paging with .range() — Supabase caps
// a single request at 1,000 rows, so unpaginated queries silently truncate.
async function fetchAllPages<T>(buildQuery: (from: number, to: number) => any): Promise<T[]> {
  const all: T[] = [];
  let from = 0;
  while (true) {
    const { data, error } = await buildQuery(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    const rows = (data || []) as T[];
    all.push(...rows);
    if (rows.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }
  return all;
}

export const timeslipService = {
  // Get all timeslips (admin only)
  async getAllTimeslips(filters?: {
    status?: 'draft' | 'approved' | 'rejected';
    driverId?: string;
    dateFrom?: string;
    dateTo?: string;
    noMileage?: boolean;
    noVehicle?: boolean;
  }) {
    const buildQuery = (from: number, to: number) => {
      let query = supabase
        .from('timeslips')
        .select('*, driver:profiles!timeslips_driver_id_fkey(*), vehicle:vehicles(id, registration, make)')
        .order('date', { ascending: false })
        .range(from, to);

      if (filters?.status) {
        query = query.eq('status', filters.status);
      }

      if (filters?.driverId) {
        query = query.eq('driver_id', filters.driverId);
      }

      if (filters?.dateFrom) {
        query = query.gte('date', filters.dateFrom);
      }

      if (filters?.dateTo) {
        query = query.lte('date', filters.dateTo);
      }

      if (filters?.noMileage) {
        query = query.or('mileage.is.null,mileage.eq.0');
      }

      if (filters?.noVehicle) {
        query = query.is('vehicle_id', null);
      }

      return query;
    };

    const data = await fetchAllPages<any>(buildQuery);
    return data.map(item => ({
      ...item,
      job_locations: (item.job_locations as any as JobLocation[]) || [],
      custom_addons: (item.custom_addons as any as CustomAddon[]) || []
    })) as Timeslip[];
  },

  // Get driver's approved timeslips
  async getDriverTimeslips(driverId: string) {
    const data = await fetchAllPages<any>((from, to) =>
      supabase
        .from('timeslips')
        .select('*, driver:profiles!timeslips_driver_id_fkey(*)')
        .eq('driver_id', driverId)
        .eq('status', 'approved')
        .order('date', { ascending: false })
        .range(from, to)
    );

    return data.map(item => ({
      ...item,
      job_locations: (item.job_locations as any as JobLocation[]) || [],
      custom_addons: (item.custom_addons as any as CustomAddon[]) || []
    })) as Timeslip[];
  },

  // Generate timeslips for a date
  async generateTimeslips(date: string, driverId?: string) {
    const { data, error } = await supabase.functions.invoke('generate-timeslips', {
      body: driverId ? { date, driverId } : { date }
    });
    
    if (error) throw error;
    return data;
  },

  // Manually create a timeslip
  async createTimeslip(input: {
    driver_id: string;
    date: string;
    status: 'draft' | 'approved' | 'rejected';
    driving_hours: number;
    total_stops: number;
    stop_hours: number;
    lunch_hours: number;
    hourly_rate: number;
    van_allowance: number;
    mileage: number | null;
    vehicle_id: string | null;
    custom_addons: CustomAddon[];
    custom_addon_hours: number;
    admin_notes: string | null;
    route_links?: string[];
    saved_route_id?: string | null;
  }) {
    const { data: { user } } = await supabase.auth.getUser();
    const payload: any = {
      ...input,
      route_links: input.route_links ?? [],
      job_locations: [],
    };
    if (input.status === 'approved') {
      payload.approved_at = new Date().toISOString();
      payload.approved_by = user?.id ?? null;
    }
    const { data, error } = await supabase
      .from('timeslips')
      .insert(payload)
      .select()
      .single();
    if (error) throw error;
    return {
      ...data,
      job_locations: (data.job_locations as any as JobLocation[]) || [],
      custom_addons: (data.custom_addons as any as CustomAddon[]) || [],
    } as Timeslip;
  },

  // Update timeslip
  async updateTimeslip(id: string, updates: Partial<Timeslip>) {
    const updateData: any = { ...updates };
    if (updateData.job_locations) {
      delete updateData.job_locations;
    }
    
    const { data, error } = await supabase
      .from('timeslips')
      .update(updateData)
      .eq('id', id)
      .select()
      .single();
    
    if (error) throw error;
    return {
      ...data,
      job_locations: (data.job_locations as any as JobLocation[]) || [],
      custom_addons: (data.custom_addons as any as CustomAddon[]) || []
    } as Timeslip;
  },

  // Bulk assign vehicle to timeslips for a driver in a date range
  async bulkAssignVehicle(params: {
    driverId: string;
    vehicleId: string;
    dateFrom: string;
    dateTo: string;
    onlyEmpty?: boolean;
  }) {
    let query = supabase
      .from('timeslips')
      .update({ vehicle_id: params.vehicleId })
      .eq('driver_id', params.driverId)
      .eq('is_training', false)
      .gte('date', params.dateFrom)
      .lte('date', params.dateTo);
    if (params.onlyEmpty) query = query.is('vehicle_id', null);
    const { data, error } = await query.select('id');
    if (error) throw error;
    return data?.length || 0;
  },

  // Approve timeslip
  async approveTimeslip(id: string, adminNotes?: string) {
    const { data: { user } } = await supabase.auth.getUser();

    // Approve the timeslip
    const { data, error } = await supabase
      .from('timeslips')
      .update({
        status: 'approved',
        approved_at: new Date().toISOString(),
        approved_by: user?.id,
        admin_notes: adminNotes || null
      })
      .eq('id', id)
      .select()
      .single();
    
    if (error) throw error;
    

    

    
    return {
      ...data,
      job_locations: (data.job_locations as any as JobLocation[]) || [],
      custom_addons: (data.custom_addons as any as CustomAddon[]) || []
    } as Timeslip;
  },

  // Reject timeslip
  async rejectTimeslip(id: string, adminNotes: string) {
    const { data, error } = await supabase
      .from('timeslips')
      .update({
        status: 'rejected',
        admin_notes: adminNotes
      })
      .eq('id', id)
      .select()
      .single();
    
    if (error) throw error;
    return {
      ...data,
      job_locations: (data.job_locations as any as JobLocation[]) || [],
      custom_addons: (data.custom_addons as any as CustomAddon[]) || []
    } as Timeslip;
  },

  // Delete timeslip
  async deleteTimeslip(id: string) {
    const { error } = await supabase
      .from('timeslips')
      .delete()
      .eq('id', id);
    
    if (error) throw error;
  }
};

