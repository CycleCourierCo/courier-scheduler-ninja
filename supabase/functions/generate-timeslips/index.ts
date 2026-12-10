import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { Resend } from 'npm:resend@4.0.0';
import { requireAdminOrCronAuth, createAuthErrorResponse } from '../_shared/auth.ts';
import { trackResend } from "../_shared/integrationLog.ts";
import { pickTimeslipVehicle } from "../_shared/timeslipVehicle.ts";
import { loadingHours } from "../_shared/loadingPay.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface GenerateTimeslipsRequest {
  date: string; // YYYY-MM-DD format
  driverId?: string; // optional: only generate for this driver's profile id
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface JobInfo {
  orderId: string;
  trackingNumber: string;
  address: string;
  postcode: string;
  lat: number | null;
  lng: number | null;
  confirmedAt: string;
  bikeQuantity: number;
}

interface DriverJobs {
  driverName: string;
  jobs: JobInfo[];
}

interface DatabaseQueryResponse {
  date: string;
  collections: DriverJobs[];
  deliveries: DriverJobs[];
  totalCollections: number;
  totalDeliveries: number;
}

interface JobLocation {
  lat: number;
  lng: number;
  type: 'pickup' | 'delivery';
  address: string;
  postcode: string;
  confirmedAt: string;
  order_id: string;
}

const handler = async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  // Require admin or cron authentication
  const authResult = await requireAdminOrCronAuth(req);
  if (!authResult.success) {
    return createAuthErrorResponse(authResult.error!, authResult.status!);
  }
  console.log(`Authorized via: ${authResult.authType}`, {
    timestamp: new Date().toISOString(),
    userId: authResult.userId || 'cron',
  });

  const startTime = Date.now();
  
  try {
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    const { date, driverId: rawDriverId }: GenerateTimeslipsRequest = await req.json();
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return new Response(JSON.stringify({ error: 'A valid date (YYYY-MM-DD) is required' }), {
        status: 400, headers: { 'Content-Type': 'application/json', ...corsHeaders },
      });
    }
    if (rawDriverId && !UUID_RE.test(rawDriverId)) {
      return new Response(JSON.stringify({ error: 'Invalid driver' }), {
        status: 400, headers: { 'Content-Type': 'application/json', ...corsHeaders },
      });
    }
    const onlyDriverId = rawDriverId || null;
    const authHeader = req.headers.get('Authorization');
    const cronSecret = req.headers.get('X-Cron-Secret');
    
    console.log('=== GENERATE TIMESLIPS STARTED ===');
    console.log('Timestamp:', new Date().toISOString());
    console.log('Request date:', date);
    console.log('Data source: Database (collection_confirmation_sent_at, delivery_confirmation_sent_at)');

    // Query database for completed jobs on this date
    // Pass the original auth header to the nested function call
    const { data: databaseData, error: dbError } = await supabaseClient.functions.invoke(
      'query-database-completed-jobs',
      {
        body: { date },
        headers: {
          ...(authHeader ? { Authorization: authHeader } : {}),
          ...(cronSecret ? { 'X-Cron-Secret': cronSecret } : {})
        }
      }
    );

    if (dbError) {
      console.error('❌ Error querying database:', dbError);
      throw dbError;
    }

    const queryResult = databaseData as DatabaseQueryResponse;

    if (!queryResult || (queryResult.totalCollections === 0 && queryResult.totalDeliveries === 0)) {
      console.log('⚠️ No completed jobs found in database for this date');
      
      // Log the run
      await supabaseClient.from('timeslip_generation_logs').insert({
        run_date: date,
        status: 'success',
        timeslips_created: 0,
        drivers_processed: 0,
        execution_duration_ms: Date.now() - startTime
      });
      
      return new Response(
        JSON.stringify({ 
          success: true, 
          message: 'No completed jobs found for this date',
          count: 0,
          timeslips: []
        }),
        { 
          status: 200, 
          headers: { 'Content-Type': 'application/json', ...corsHeaders } 
        }
      );
    }

    console.log(`📊 Database query result: ${queryResult.totalCollections} collections, ${queryResult.totalDeliveries} deliveries`);

    // Build a map of all unique driver names with their jobs
    const driverJobsMap: Map<string, { collections: JobInfo[], deliveries: JobInfo[] }> = new Map();

    // Add collections
    for (const driverData of queryResult.collections) {
      if (!driverJobsMap.has(driverData.driverName)) {
        driverJobsMap.set(driverData.driverName, { collections: [], deliveries: [] });
      }
      driverJobsMap.get(driverData.driverName)!.collections = driverData.jobs;
    }

    // Add deliveries
    for (const driverData of queryResult.deliveries) {
      if (!driverJobsMap.has(driverData.driverName)) {
        driverJobsMap.set(driverData.driverName, { collections: [], deliveries: [] });
      }
      driverJobsMap.get(driverData.driverName)!.deliveries = driverData.jobs;
    }

    console.log(`📋 Unique drivers found: ${driverJobsMap.size}`);

    // Fetch all user_ids that have the 'driver' role (may be a secondary role)
    const { data: driverRoleRows, error: driverRolesError } = await supabaseClient
      .from('user_roles')
      .select('user_id')
      .eq('role', 'driver');
    if (driverRolesError) {
      console.warn(`⚠️ Error loading driver user_roles: ${driverRolesError.message}`);
    }
    const driverIds = (driverRoleRows ?? []).map((r: { user_id: string }) => r.user_id);
    console.log(`👥 Users with driver role: ${driverIds.length}`);

    const createdTimeslips = [];
    let matchedDrivers = 0;
    const warnings: string[] = [];
    const depotCoords = "52.4707965,-1.8749747"; // Depot coordinates

    // Process each driver
    let driverIndex = 0;
    for (const [driverName, jobs] of driverJobsMap) {
      driverIndex++;
      console.log(`\n[Driver ${driverIndex}/${driverJobsMap.size}] Processing: ${driverName}`);
      console.log(`  └─ ${jobs.collections.length} collections, ${jobs.deliveries.length} deliveries`);

      // Look up driver by shipday_driver_name first, then by name
      let driver = null;

      // Try shipday_driver_name match (restricted to users with the driver role)
      const { data: driverByShipdayName, error: shipdayNameError } = await supabaseClient
        .from('profiles')
        .select('*')
        .ilike('shipday_driver_name', `%${driverName}%`)
        .in('id', driverIds)
        .limit(1);

      if (shipdayNameError) {
        console.warn(`  ⚠️ Error looking up by shipday_driver_name: ${shipdayNameError.message}`);
      } else if (driverByShipdayName && driverByShipdayName.length > 0) {
        driver = driverByShipdayName[0];
        console.log(`  ✅ Found driver by shipday_driver_name: ${driver.name} (ID: ${driver.id.substring(0, 8)}...)`);
      }

      // Fallback: try name match (restricted to users with the driver role)
      if (!driver) {
        const { data: driverByName, error: nameError } = await supabaseClient
          .from('profiles')
          .select('*')
          .ilike('name', `%${driverName}%`)
          .in('id', driverIds)
          .limit(1);

        if (nameError) {
          console.warn(`  ⚠️ Error looking up by name: ${nameError.message}`);
        } else if (driverByName && driverByName.length > 0) {
          driver = driverByName[0];
          console.log(`  ✅ Found driver by name: ${driver.name} (ID: ${driver.id.substring(0, 8)}...)`);
        }
      }


      if (!driver) {
        // A single-driver run ignores everyone else, including unmatched names
        if (onlyDriverId) continue;
        const warning = `Driver not found in database: ${driverName}`;
        console.warn(`  ⚠️ ${warning}`);
        warnings.push(warning);
        continue;
      }

      if (onlyDriverId && driver.id !== onlyDriverId) {
        continue;
      }
      matchedDrivers++;

      // Build all stops from collections and deliveries
      const allStops: JobLocation[] = [];

      // Add collection stops (pickup type)
      for (const job of jobs.collections) {
        if (job.lat && job.lng) {
          allStops.push({
            lat: job.lat,
            lng: job.lng,
            type: 'pickup',
            address: job.address,
            postcode: job.postcode,
            confirmedAt: job.confirmedAt,
            order_id: job.trackingNumber || job.orderId
          });
        }
      }

      // Add delivery stops
      for (const job of jobs.deliveries) {
        if (job.lat && job.lng) {
          allStops.push({
            lat: job.lat,
            lng: job.lng,
            type: 'delivery',
            address: job.address,
            postcode: job.postcode,
            confirmedAt: job.confirmedAt,
            order_id: job.trackingNumber || job.orderId
          });
        }
      }

      // Calculate total jobs (sum of bike_quantity from all jobs)
      const totalJobs = 
        jobs.collections.reduce((sum, job) => sum + job.bikeQuantity, 0) +
        jobs.deliveries.reduce((sum, job) => sum + job.bikeQuantity, 0);

      console.log(`  └─ Total jobs (bike_quantity sum): ${totalJobs}`);

      // Sort stops by confirmation time (chronological)
      allStops.sort((a, b) => new Date(a.confirmedAt).getTime() - new Date(b.confirmedAt).getTime());

      // Remove duplicate locations while preserving order
      const uniqueStops = allStops.filter((stop, index, self) => {
        const key = `${stop.lat.toFixed(5)},${stop.lng.toFixed(5)}`;
        const firstIndex = self.findIndex(s => `${s.lat.toFixed(5)},${s.lng.toFixed(5)}` === key);
        return index === firstIndex;
      });

      // Calculate total stops excluding depot coordinates
      const totalStops = uniqueStops.filter(stop => {
        const coords = `${stop.lat},${stop.lng}`;
        return coords !== depotCoords;
      }).length;
      const stopHours = Math.round((totalStops * 10 / 60) * 100) / 100; // 10 mins per stop

      // Generate route links (handle 10+ stops by splitting into chained routes)
      const routeLinks: string[] = [];
      const stopCoords = uniqueStops.map(s => `${s.lat},${s.lng}`);
      const maxWaypoints = 9; // Google Maps practical limit (10th waypoint often not rendered)

      if (stopCoords.length === 0) {
        // No stops, no route
      } else if (stopCoords.length <= maxWaypoints) {
        // Single route: depot -> all stops -> depot
        const waypoints = stopCoords.join('|');
        routeLinks.push(
          `https://www.google.com/maps/dir/?api=1&origin=${depotCoords}&destination=${depotCoords}&waypoints=${waypoints}&travelmode=driving`
        );
      } else {
        // Multiple routes needed - chain them together
        // Each route can have: origin + up to 10 waypoints + destination = 12 points total
        // But we want continuity, so last stop of route N = origin of route N+1
        
        let currentIndex = 0;
        let routeNumber = 0;
        
        while (currentIndex < stopCoords.length) {
          routeNumber++;
          const isFirstRoute = routeNumber === 1;
          const remainingStops = stopCoords.length - currentIndex;
          
          // Determine how many stops to include in this route
          // Google Maps allows: origin + up to 10 waypoints + destination
          // So waypoints must NEVER exceed maxWaypoints (10)
          
          // Check if this is the last route:
          // - Last route if remaining stops fit as waypoints (destination = depot)
          const isLastRoute = remainingStops <= maxWaypoints;
          
          // Origin: depot for first route, previous stop otherwise
          const origin = isFirstRoute ? depotCoords : stopCoords[currentIndex - 1];
          
          let waypoints: string[];
          let destination: string;
          let stopsConsumed: number;
          
          if (isLastRoute) {
            // Last route: all remaining stops become waypoints, destination is depot
            waypoints = stopCoords.slice(currentIndex);
            destination = depotCoords;
            stopsConsumed = remainingStops;
          } else {
            // Not last route: take maxWaypoints stops
            // First (maxWaypoints - 1) are waypoints, last one is destination
            // This ensures waypoints never exceeds maxWaypoints - 1 = 9
            const chunk = stopCoords.slice(currentIndex, currentIndex + maxWaypoints);
            waypoints = chunk.slice(0, -1); // All but last (9 waypoints max)
            destination = chunk[chunk.length - 1]; // Last stop is destination
            stopsConsumed = maxWaypoints;
          }
          
          if (waypoints.length > 0) {
            routeLinks.push(
              `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${destination}&waypoints=${waypoints.join('|')}&travelmode=driving`
            );
          } else {
            // Edge case: only origin and destination, no waypoints
            routeLinks.push(
              `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${destination}&travelmode=driving`
            );
          }
          
          currentIndex += stopsConsumed;
        }
      }

      // Never overwrite an approved timeslip
      const { data: existingSlip } = await supabaseClient
        .from('timeslips')
        .select('id, status, vehicle_id')
        .eq('driver_id', driver.id)
        .eq('date', date)
        .eq('is_training', false)
        .maybeSingle();
      if (existingSlip?.status === 'approved') {
        warnings.push(`Skipped ${driverName}: timeslip already approved`);
        continue;
      }

      // Van: the route assignment for this driver on this day wins, then a van
      // already set on an existing draft, then the profile's default van.
      // (Using the default van blindly could grab another driver's route.)
      const { data: assignment } = await supabaseClient
        .from('saved_route_assignments')
        .select('vehicle_id')
        .eq('driver_id', driver.id)
        .eq('route_date', date)
        .not('vehicle_id', 'is', null)
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      const vehicleId = pickTimeslipVehicle({
        assignedVehicleId: assignment?.vehicle_id,
        existingVehicleId: existingSlip?.vehicle_id,
        defaultVehicleId: driver.default_vehicle_id,
      });

      // Loading pay follows the loader's on-time mark for this driver and day.
      const { data: loadingMark } = await supabaseClient
        .from('driver_loading_attendance')
        .select('on_time')
        .eq('driver_id', driver.id)
        .eq('date', date)
        .maybeSingle();

      // Create the day's timeslip, or update the existing one. Training timeslips are separate
      // rows (a trainer may have one beside their own), so this never matches or overwrites them.
      const slipValues = {
          driver_id: driver.id,
          date: date,
          status: 'draft',
          driving_hours: 6.00,
          stop_hours: stopHours,
          lunch_hours: loadingHours(loadingMark?.on_time),
          hourly_rate: driver.hourly_rate || 11.00,
          van_allowance: driver.uses_own_van ? (driver.van_allowance || 0.00) : 0.00,
          mileage: (driver.van_allowance || 0) > 0 ? 160 : null,
          vehicle_id: vehicleId,
          total_stops: totalStops,
          total_jobs: totalJobs > 0 ? totalJobs : null,
          route_links: routeLinks,
          job_locations: uniqueStops,
          custom_addons: [],
          custom_addon_hours: 0
        };
      const slipWrite = existingSlip?.id
        ? supabaseClient.from('timeslips').update(slipValues).eq('id', existingSlip.id)
        : supabaseClient.from('timeslips').insert(slipValues);
      const { data: timeslip, error: timeslipError } = await slipWrite
        .select()
        .single();

      if (timeslipError) {
        const warning = `Database error creating timeslip for ${driverName}: ${timeslipError.message}`;
        console.error(`  ❌ ${warning}`);
        warnings.push(warning);
        continue;
      }

      createdTimeslips.push(timeslip);
      const totalPay = timeslip.total_pay || 0;
      console.log(`  ✅ Created/updated draft timeslip:`);
      console.log(`     - Collections: ${jobs.collections.length}, Deliveries: ${jobs.deliveries.length}`);
      console.log(`     - Stops: ${totalStops}, Stop Hours: ${stopHours.toFixed(2)}h`);
      console.log(`     - Total Jobs: ${totalJobs}, Total Pay: £${totalPay.toFixed(2)}`);
    }

    const driversCount = onlyDriverId ? matchedDrivers : driverJobsMap.size;
    if (onlyDriverId && matchedDrivers === 0) {
      warnings.push('The selected driver had no completed jobs on this date');
    }

    // Send email notification
    console.log('\n📧 Sending email notification...');
    const executionTime = Date.now() - startTime;
    const status = createdTimeslips.length > 0 ? (warnings.length > 0 ? 'partial' : 'success') : 'failed';
    
    try {
      const resend = trackResend(new Resend(Deno.env.get('RESEND_API_KEY')), "timeslip email");
      
      // Fetch driver details for the email
      const driverDetails = createdTimeslips.length > 0 ? await Promise.all(
        createdTimeslips.map(async (timeslip) => {
          const { data: driver } = await supabaseClient
            .from('profiles')
            .select('name')
            .eq('id', timeslip.driver_id)
            .single();
          
          return {
            name: driver?.name || 'Unknown Driver',
            stops: timeslip.total_stops,
            totalJobs: timeslip.total_jobs,
            stopHours: timeslip.stop_hours,
            totalPay: timeslip.total_pay
          };
        })
      ) : [];

      // Determine email subject based on outcome
      let subject = '';
      if (createdTimeslips.length === 0 && driversCount > 0) {
        subject = `❌ Timeslip Generation Failed - ${date}`;
      } else if (warnings.length > 0) {
        subject = `⚠️ Timeslips Generated - ${date} (${createdTimeslips.length} created, ${warnings.length} warnings)`;
      } else {
        subject = `✅ Timeslips Generated - ${date} (${createdTimeslips.length} timeslips)`;
      }

      const emailHtml = `
        <h2>Timeslip Generation Report - ${date}${onlyDriverId ? ' (single driver)' : ''}</h2>
        <p><strong>Execution Time:</strong> ${new Date().toISOString()}</p>
        <p><strong>Duration:</strong> ${(executionTime / 1000).toFixed(2)}s</p>
        <p><strong>Status:</strong> ${status.toUpperCase()}</p>
        <p><strong>Data Source:</strong> Database (collection/delivery confirmation timestamps)</p>
        
        <hr />
        
        <h3>📊 Summary:</h3>
        <ul>
          <li><strong>Total collections:</strong> ${queryResult.totalCollections}</li>
          <li><strong>Total deliveries:</strong> ${queryResult.totalDeliveries}</li>
          <li><strong>Unique drivers:</strong> ${driversCount}</li>
          <li><strong>Timeslips created:</strong> ${createdTimeslips.length}</li>
        </ul>
        
        ${createdTimeslips.length > 0 ? `
          <h3>✅ Created Timeslips:</h3>
          <ul>
            ${driverDetails.map(d => `<li><strong>${d.name}:</strong> ${d.stops} stops, ${d.totalJobs || 0} jobs, ${d.stopHours.toFixed(2)}h, £${d.totalPay.toFixed(2)}</li>`).join('\n')}
          </ul>
        ` : ''}
        
        ${warnings.length > 0 ? `
          <h3>⚠️ Warnings (${warnings.length}):</h3>
          <ul>
            ${warnings.map(w => `<li>${w}</li>`).join('\n')}
          </ul>
        ` : ''}
        
        ${createdTimeslips.length === 0 && driversCount > 0 ? `
          <h3>🚨 Alert: No Timeslips Created</h3>
          <p>The system found ${driversCount} drivers with completed jobs, but created 0 timeslips.</p>
          <p><strong>Possible Issues:</strong></p>
          <ul>
            <li>Driver names don't match database profiles</li>
            <li>Database connection issues</li>
            <li>Data validation failures</li>
          </ul>
          <p>Please check the <a href="https://supabase.com/dashboard/project/axigtrmaxhetyfzjjdve/functions/generate-timeslips/logs">edge function logs</a> for details.</p>
        ` : ''}
        
        <hr />
        <p><small>View all timeslips in your <a href="https://booking.cyclecourierco.com/timeslips">dashboard</a></small></p>
      `;

      await resend.emails.send({
        from: "CCC - Cycle Courier Co. <Ccc@notification.cyclecourierco.com>",
        to: ['info@cyclecourierco.com'],
        subject: subject,
        html: emailHtml,
        reply_to: "Info@cyclecourierco.com",
      });

      console.log('  ✅ Email notification sent to info@cyclecourierco.com');
    } catch (emailError: any) {
      console.error('  ❌ Failed to send email notification:', emailError.message);
      warnings.push(`Email notification failed: ${emailError.message}`);
    }
    
    // Log the run to database
    console.log('\n💾 Logging run to database...');
    try {
      await supabaseClient.from('timeslip_generation_logs').insert({
        run_date: date,
        status: status,
        timeslips_created: createdTimeslips.length,
        drivers_processed: driversCount,
        warnings: warnings.length > 0 ? warnings : null,
        execution_duration_ms: executionTime
      });
      console.log('  ✅ Run logged successfully');
    } catch (logError: any) {
      console.error('  ⚠️ Failed to log run:', logError.message);
    }

    console.log('\n=== GENERATE TIMESLIPS COMPLETED ===');
    console.log(`✅ Created: ${createdTimeslips.length} timeslips`);
    console.log(`⚠️  Warnings: ${warnings.length}`);
    console.log(`⏱️  Execution time: ${executionTime}ms`);
    
    return new Response(
      JSON.stringify({ 
        success: true, 
        message: `Generated ${createdTimeslips.length} draft timeslip${createdTimeslips.length !== 1 ? 's' : ''}`,
        driverMatched: onlyDriverId ? matchedDrivers > 0 : undefined,
        count: createdTimeslips.length,
        timeslips: createdTimeslips,
        warnings: warnings,
        executionTime: executionTime
      }),
      { 
        status: 200, 
        headers: { 'Content-Type': 'application/json', ...corsHeaders } 
      }
    );

  } catch (error: any) {
    const executionTime = Date.now() - startTime;
    console.error('\n=== GENERATE TIMESLIPS FAILED ===');
    console.error('❌ Error:', error.message);
    console.error('⏱️  Execution time:', executionTime, 'ms');
    console.error('Stack:', error.stack);
    
    // Try to log the failure
    try {
      const supabaseClient = createClient(
        Deno.env.get('SUPABASE_URL') ?? '',
        Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
      );
      
      await supabaseClient.from('timeslip_generation_logs').insert({
        run_date: new Date().toISOString().split('T')[0],
        status: 'failed',
        timeslips_created: 0,
        drivers_processed: 0,
        error_message: error.message,
        execution_duration_ms: executionTime
      });
    } catch (logError) {
      console.error('Failed to log error to database:', logError);
    }
    
    return new Response(
      JSON.stringify({ 
        error: error.message || 'Failed to generate timeslips',
        executionTime: executionTime
      }),
      { 
        status: 500, 
        headers: { 'Content-Type': 'application/json', ...corsHeaders } 
      }
    );
  }
};

serve(handler);
