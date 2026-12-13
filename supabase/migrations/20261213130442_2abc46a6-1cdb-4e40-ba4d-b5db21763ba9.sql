CREATE OR REPLACE FUNCTION public.cs_mark_collection_failed(
  p_order_id uuid, p_index integer DEFAULT NULL, p_timestamp text DEFAULT NULL, p_reason text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  o public.orders%ROWTYPE;
  v_te jsonb;
  v_sd jsonb;
  v_updates jsonb;
  v_step jsonb;
  v_old jsonb;
  v_pickup_id text;
  v_reason text := COALESCE(NULLIF(btrim(COALESCE(p_reason, '')), ''), 'Collection attempt failed - rescheduling required');
  v_sender boolean;
  v_receiver boolean;
  v_status public.order_status;
  v_actor text;
  v_changed constant text := 'This tracking has changed. Refresh and try again.';
BEGIN
  IF v_uid IS NULL OR NOT (has_role(v_uid, 'admin'::user_role) OR has_role(v_uid, 'cs_agent'::user_role)) THEN
    RAISE EXCEPTION 'Not permitted to edit tracking' USING ERRCODE = '42501';
  END IF;
  IF length(v_reason) > 300 THEN RAISE EXCEPTION 'Keep the reason under 300 characters'; END IF;

  SELECT * INTO o FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;

  IF o.order_delivered IS TRUE OR o.status::text IN ('delivered', 'delivered_to_ferry', 'collected_by_3p', 'delivered_by_3p') THEN
    RAISE EXCEPTION 'This booking has already been delivered, so its collection cannot be changed to failed';
  END IF;
  IF o.status::text = 'cancelled' THEN
    RAISE EXCEPTION 'This booking is cancelled';
  END IF;
  IF o.box_my_bike_status IS NOT NULL AND o.box_my_bike_status::text NOT IN ('awaiting_depot', 'in_depot_awaiting_boxing') THEN
    RAISE EXCEPTION 'This bike has already been boxed, so its collection cannot be changed to failed';
  END IF;

  v_te := CASE WHEN jsonb_typeof(o.tracking_events) = 'object' THEN o.tracking_events ELSE '{}'::jsonb END;
  v_sd := CASE WHEN jsonb_typeof(v_te -> 'shipday') = 'object' THEN v_te -> 'shipday' ELSE '{}'::jsonb END;
  v_updates := CASE WHEN jsonb_typeof(v_sd -> 'updates') = 'array' THEN v_sd -> 'updates' ELSE '[]'::jsonb END;
  v_pickup_id := COALESCE(NULLIF(v_sd ->> 'pickup_id', ''), o.shipday_pickup_id);

  IF p_index IS NOT NULL THEN
    -- Change the driver's "collected" step itself.
    IF p_index < 0 OR p_index >= jsonb_array_length(v_updates) THEN RAISE EXCEPTION '%', v_changed; END IF;
    v_step := v_updates -> p_index;
    v_old := v_step;
    IF v_step ->> 'timestamp' IS DISTINCT FROM p_timestamp OR v_step ->> 'event' IS DISTINCT FROM 'ORDER_COMPLETED' THEN
      RAISE EXCEPTION '%', v_changed;
    END IF;
    IF NOT (v_step ->> 'leg' = 'pickup'
            OR (v_step ->> 'leg' IS DISTINCT FROM 'delivery' AND v_pickup_id IS NOT NULL AND v_step ->> 'orderId' = v_pickup_id)) THEN
      RAISE EXCEPTION 'Only a collection step can be changed to failed';
    END IF;
    v_step := v_step || jsonb_build_object(
      'event', 'ORDER_FAILED', 'leg', 'pickup', 'description', v_reason,
      'staffEdited', true, 'changedFrom', 'ORDER_COMPLETED');
    v_updates := jsonb_set(v_updates, ARRAY[p_index::text], v_step);
    -- A Shipday catch-up must not put the completed step back.
    v_sd := jsonb_set(v_sd, '{removed_steps}',
      COALESCE(CASE WHEN jsonb_typeof(v_sd -> 'removed_steps') = 'array' THEN v_sd -> 'removed_steps' END, '[]'::jsonb)
        || jsonb_build_array(jsonb_build_object('orderId', v_old ->> 'orderId', 'event', 'ORDER_COMPLETED')), true);
  ELSE
    -- Marked collected with no driver step to change: record the failure as a new step.
    IF NOT (o.order_collected IS TRUE OR o.status::text IN ('collected', 'driver_to_delivery', 'delivery_scheduled', 'in_depot_awaiting_boxing')) THEN
      RAISE EXCEPTION 'This booking is not marked as collected';
    END IF;
    IF EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_updates) u
       WHERE u ->> 'event' = 'ORDER_COMPLETED'
         AND (u ->> 'leg' = 'pickup' OR (u ->> 'leg' IS DISTINCT FROM 'delivery' AND v_pickup_id IS NOT NULL AND u ->> 'orderId' = v_pickup_id))
    ) THEN
      RAISE EXCEPTION '%', v_changed;
    END IF;
    v_updates := v_updates || jsonb_build_array(jsonb_build_object(
      'event', 'ORDER_FAILED', 'leg', 'pickup', 'orderId', v_pickup_id,
      'timestamp', to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'description', v_reason, 'staffEdited', true));
  END IF;

  v_sd := jsonb_set(v_sd, '{updates}', v_updates, true);
  v_sd := jsonb_set(v_sd, '{pickup_id}', 'null'::jsonb, true);
  v_te := jsonb_set(v_te, '{shipday}', v_sd, true);

  -- Same rule as a driver-reported failed collection (shipday-webhook).
  v_sender := jsonb_typeof(o.pickup_date) = 'array' AND jsonb_array_length(o.pickup_date) > 0;
  v_receiver := jsonb_typeof(o.delivery_date) = 'array' AND jsonb_array_length(o.delivery_date) > 0;
  v_status := CASE
    WHEN v_sender AND v_receiver THEN 'scheduled_dates_pending'
    WHEN NOT v_sender THEN 'sender_availability_pending'
    ELSE 'receiver_availability_pending' END::public.order_status;

  UPDATE public.orders SET
    tracking_events = v_te,
    status = v_status,
    order_collected = false,
    collection_confirmation_sent_at = NULL,
    scheduled_pickup_date = NULL,
    pickup_timeslot = NULL,
    shipday_pickup_id = NULL,
    storage_locations = NULL,
    loaded_onto_van = false,
    loaded_onto_van_at = NULL,
    held_by_driver_name = NULL,
    held_by_driver_at = NULL,
    box_my_bike_status = CASE WHEN box_my_bike_status::text = 'in_depot_awaiting_boxing' THEN 'awaiting_depot' ELSE box_my_bike_status END,
    foam_status = CASE WHEN foam_status::text = 'pending_foaming' THEN 'pending_collection'::public.foam_status ELSE foam_status END,
    foam_pending_foaming_at = CASE WHEN foam_status::text = 'pending_foaming' THEN NULL ELSE foam_pending_foaming_at END
  WHERE id = p_order_id;

  SELECT COALESCE(NULLIF(btrim(COALESCE(p.name, '')), ''), p.email, 'Staff') INTO v_actor
    FROM public.profiles p WHERE p.id = v_uid;

  INSERT INTO public.order_comments (order_id, admin_id, admin_name, comment)
  VALUES (p_order_id, v_uid, COALESCE(v_actor, 'Staff'),
    'Tracking edited: changed collected to collection failed. Reason: ' || v_reason
      || '. Before: status ' || o.status::text
      || ', collected ' || COALESCE(o.order_collected::text, 'not set')
      || ', collection date ' || COALESCE(o.scheduled_pickup_date::text, 'none')
      || ', bay ' || COALESCE(o.storage_locations::text, 'none')
      || ', on van ' || COALESCE(o.loaded_onto_van::text, 'false')
      || CASE WHEN v_old IS NOT NULL THEN ', step ' || v_old::text ELSE '' END);

  RETURN v_te;
END;
$$;

REVOKE ALL ON FUNCTION public.cs_mark_collection_failed(uuid, integer, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cs_mark_collection_failed(uuid, integer, text, text) TO authenticated;