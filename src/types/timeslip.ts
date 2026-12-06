import { UserProfile } from './user';

export interface CustomAddon {
  title: string;
  hours: number;
}

export interface Timeslip {
  id: string;
  driver_id: string;
  date: string; // YYYY-MM-DD
  status: 'draft' | 'approved' | 'rejected';
  
  // Time tracking
  driving_hours: number;
  stop_hours: number;
  lunch_hours: number;
  total_hours: number; // Computed
  
  // Pay calculation
  hourly_rate: number;
  pay_type?: 'hourly' | 'per_mile';
  per_mile_rate?: number | null;
  van_allowance: number;
  total_pay: number; // Computed
  
  // Job details
  total_stops: number;
  route_links: string[];
  job_locations: JobLocation[];
  custom_addons: CustomAddon[];
  custom_addon_hours: number;
  
  // Metadata
  created_at: string;
  updated_at: string;
  approved_at: string | null;
  approved_by: string | null;
  admin_notes: string | null;

  quickbooks_bill_id?: string | null;
  quickbooks_bill_number?: string | null;
  quickbooks_bill_url?: string | null;
  quickbooks_bill_amount?: number | null;
  quickbooks_bill_error?: string | null;

  /** A trainer's extra timeslip for a day spent training another driver. */
  is_training?: boolean;
  trained_driver_id?: string | null;
  training_source_timeslip_id?: string | null;

  
  // Route profitability
  mileage?: number | null;
  total_jobs?: number | null; // Total bikes/jobs (sum of bike_quantity). NULL for historic records.
  vehicle_id?: string | null;
  saved_route_id?: string | null;
  vehicle?: { id: string; registration: string; make?: string | null } | null;
  
  // Joined data
  driver?: UserProfile;
}

export interface JobLocation {
  lat: number;
  lng: number;
  type: 'pickup' | 'delivery';
  postcode?: string;
  order_id: string;
}
