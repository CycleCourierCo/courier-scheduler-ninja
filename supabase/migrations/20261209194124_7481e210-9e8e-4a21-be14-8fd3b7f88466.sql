ALTER TABLE public.workshop_messages
  ADD COLUMN cs_conversation_id uuid REFERENCES public.cs_conversations(id) ON DELETE SET NULL;

CREATE INDEX workshop_messages_conversation_idx
  ON public.workshop_messages (cs_conversation_id, created_at DESC)
  WHERE cs_conversation_id IS NOT NULL;

-- Link messages already sent to the WhatsApp chat they went out on.
UPDATE public.workshop_messages wm
   SET cs_conversation_id = m.conversation_id
  FROM public.cs_messages m
 WHERE wm.channel = 'whatsapp' AND wm.status = 'sent' AND wm.cs_conversation_id IS NULL
   AND m.direction = 'out'
   AND m.body_text = '[Workshop: ' || wm.sent_by_name || '] ' || wm.body
   AND m.created_at BETWEEN wm.created_at - interval '1 minute' AND wm.created_at + interval '1 minute';

-- Bring in replies that already arrived straight after a workshop message.
INSERT INTO public.workshop_messages
  (inspection_id, order_id, recipient_kind, recipient_name, body, channel, status, direction,
   provider_message_id, cs_conversation_id, created_at, read_at)
SELECT wm.inspection_id, wm.order_id, wm.recipient_kind, wm.recipient_name, left(i.body_text, 4000),
       'whatsapp', 'sent', 'in', i.external_id, i.conversation_id, i.created_at,
       CASE WHEN i.body_text LIKE 'Reacted %' THEN i.created_at END
  FROM public.cs_messages i
  JOIN LATERAL (
    SELECT o.body_text, o.created_at FROM public.cs_messages o
     WHERE o.conversation_id = i.conversation_id AND o.direction = 'out' AND o.created_at < i.created_at
     ORDER BY o.created_at DESC LIMIT 1
  ) lo ON true
  JOIN LATERAL (
    SELECT w.inspection_id, w.order_id, w.recipient_kind, w.recipient_name FROM public.workshop_messages w
     WHERE w.cs_conversation_id = i.conversation_id AND w.direction = 'out' AND w.created_at < i.created_at
     ORDER BY w.created_at DESC LIMIT 1
  ) wm ON true
 WHERE i.direction = 'in'
   AND i.conversation_id IN (SELECT cs_conversation_id FROM public.workshop_messages WHERE cs_conversation_id IS NOT NULL)
   AND lo.body_text LIKE '[Workshop: %'
   AND i.created_at < lo.created_at + interval '7 days';