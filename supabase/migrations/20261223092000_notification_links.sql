-- Every notification opens the exact page where the thing it announces can be seen, done, corrected or approved.
-- When the code that writes a notification gives no link, one is computed from what the notification is about and
-- from who receives it (the seller lands on the order to ship, the buyer on its tracking, the courier on the course…).

CREATE OR REPLACE FUNCTION public.notification_link(p_user uuid, p_type text, d jsonb) RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v text; o record; dr record; pa record; tr record; j record;
  uuid_re text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  has text[] := ARRAY(SELECT k FROM jsonb_object_keys(CASE WHEN jsonb_typeof(d) = 'object' THEN d ELSE '{}'::jsonb END) k WHERE d ->> k ~ uuid_re OR k IN ('link', 'ticket'));
BEGIN
  IF jsonb_typeof(d) = 'object' AND left(COALESCE(d ->> 'link', ''), 1) = '/' AND left(d ->> 'link', 2) <> '//' THEN RETURN d ->> 'link'; END IF;

  -- Courses: the courier goes to the course, the sender of a parcel to its shipment.
  IF 'delivery_id' = ANY (has) THEN
    SELECT id, driver_id, seller_id, buyer_id, parcel_id, order_id INTO dr FROM delivery_requests WHERE id = (d ->> 'delivery_id')::uuid;
    IF p_type = 'delivery_request' OR (dr.id IS NOT NULL AND dr.driver_id = p_user) THEN RETURN '/dashboard?espace=livreur&course=' || (d ->> 'delivery_id'); END IF;
    IF dr.parcel_id IS NOT NULL AND (d ->> 'order_id') IS NULL THEN
      RETURN CASE WHEN dr.seller_id = p_user AND EXISTS (SELECT 1 FROM house_couriers WHERE owner_id = p_user) AND p_type = 'team' THEN '/mes-livreurs'
                  ELSE '/expeditions?colis=' || dr.parcel_id END;
    END IF;
  END IF;
  IF 'parcel_id' = ANY (has) AND (d ->> 'order_id') IS NULL THEN RETURN '/expeditions?colis=' || (d ->> 'parcel_id'); END IF;

  -- Orders: the seller (or a shop member) prepares and ships, the buyer follows.
  IF 'order_id' = ANY (has) THEN
    SELECT id, seller_id, buyer_id, service_id INTO o FROM orders WHERE id = (d ->> 'order_id')::uuid;
    IF o.id IS NOT NULL THEN
      IF o.buyer_id = p_user THEN
        RETURN '/dashboard?espace=acheteur&onglet=' || CASE WHEN p_type IN ('delivery', 'delivery_request') THEN 'suivi' ELSE 'commandes' END || '&commande=' || o.id;
      END IF;
      RETURN '/dashboard?espace=' || CASE WHEN o.service_id IS NOT NULL THEN 'prestataire&onglet=etapes' ELSE 'vendeur&onglet=commandes' END || '&commande=' || o.id;
    END IF;
  END IF;

  IF 'trip_id' = ANY (has) THEN
    SELECT id, rider_id, provider_id, driver_id INTO tr FROM mobility_trips WHERE id = (d ->> 'trip_id')::uuid;
    IF tr.id IS NOT NULL AND p_user IN (tr.provider_id, tr.driver_id) THEN RETURN '/transport/chauffeur?course=' || tr.id; END IF;
    RETURN '/transport/mes-trajets?trajet=' || (d ->> 'trip_id');
  END IF;
  IF 'interview_id' = ANY (has) THEN RETURN '/entretien/' || (d ->> 'interview_id'); END IF;
  IF 'application_id' = ANY (has) OR 'job_id' = ANY (has) THEN
    BEGIN
      SELECT id, employer_id INTO j FROM jobs WHERE id = (d ->> 'job_id')::uuid;
    EXCEPTION WHEN OTHERS THEN j := NULL;
    END;
    IF j.id IS NOT NULL AND j.employer_id = p_user THEN RETURN '/dashboard?espace=recruteur&onglet=pipeline&offre=' || j.id; END IF;
    RETURN '/dashboard?espace=freelance&onglet=candidatures';
  END IF;
  IF 'quote_id' = ANY (has) THEN RETURN '/devis/' || (d ->> 'quote_id'); END IF;
  IF 'conversation_id' = ANY (has) THEN RETURN '/messages?conversation=' || (d ->> 'conversation_id'); END IF;
  IF 'invoice_id' = ANY (has) THEN RETURN '/facture/' || (d ->> 'invoice_id'); END IF;
  IF 'dispute_id' = ANY (has) THEN RETURN '/disputes?litige=' || (d ->> 'dispute_id'); END IF;
  IF 'booking_id' = ANY (has) THEN RETURN '/bookings'; END IF;
  IF 'savings_id' = ANY (has) THEN RETURN '/savings'; END IF;
  IF 'group_buy_id' = ANY (has) OR 'offer_id' = ANY (has) THEN
    RETURN CASE WHEN (d ->> 'product_id') ~ uuid_re THEN '/product/' || (d ->> 'product_id') ELSE '/offers' END;
  END IF;
  IF 'product_id' = ANY (has) THEN RETURN '/product/' || (d ->> 'product_id'); END IF;
  IF 'visit_id' = ANY (has) OR 'deal_id' = ANY (has) OR 'stay_id' = ANY (has) THEN
    RETURN CASE WHEN public.has_role(p_user, 'immobilier') THEN '/immobilier/gestion' ELSE '/immobilier/mon-espace' END;
  END IF;
  IF 'vehicle_id' = ANY (has) THEN RETURN '/transport/conduire'; END IF;
  IF 'bill_id' = ANY (has) THEN RETURN '/restaurants/commandes'; END IF;
  IF 'shop_id' = ANY (has) THEN RETURN '/shop/manage'; END IF;
  IF 'company_id' = ANY (has) THEN RETURN '/entreprise'; END IF;
  IF 'data_request_id' = ANY (has) THEN RETURN '/confidentialite'; END IF;
  IF 'ticket_id' = ANY (has) OR 'ticket' = ANY (has) THEN RETURN '/tickets'; END IF;
  IF 'payment_id' = ANY (has) OR 'checkout_id' = ANY (has) OR 'fedapay_id' = ANY (has) THEN RETURN '/wallet'; END IF;

  RETURN CASE
    WHEN p_type IN ('wallet', 'payment', 'payout', 'withdrawal', 'refund') THEN '/wallet'
    WHEN p_type IN ('security', 'login', 'mfa') THEN '/securite'
    WHEN p_type LIKE 'kyc%' THEN '/verifier'
    WHEN p_type = 'message' THEN '/messages'
    WHEN p_type IN ('promotion', 'offer') THEN '/offers'
    WHEN p_type = 'follow' THEN '/dashboard?espace=vendeur'
    WHEN p_type = 'team' THEN '/mes-livreurs'
    WHEN p_type IN ('delivery', 'delivery_request') THEN CASE WHEN public.has_role(p_user, 'driver') THEN '/dashboard?espace=livreur' ELSE '/dashboard?espace=acheteur&onglet=suivi' END
    WHEN p_type IN ('order', 'review') THEN CASE WHEN public.has_role(p_user, 'seller') THEN '/dashboard?espace=vendeur&onglet=commandes' ELSE '/dashboard?espace=acheteur&onglet=commandes' END
    WHEN p_type = 'admin_alert' THEN '/admin'
    ELSE '/dashboard?onglet=notifications'
  END;
END $$;
REVOKE EXECUTE ON FUNCTION public.notification_link(uuid, text, jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.fill_notification_link() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  BEGIN
    IF NEW.data IS NULL OR jsonb_typeof(NEW.data) <> 'object' THEN NEW.data := '{}'::jsonb; END IF;
    NEW.data := NEW.data || jsonb_build_object('link', public.notification_link(NEW.user_id, NEW.type, NEW.data));
  EXCEPTION WHEN OTHERS THEN
    NULL; -- a link must never stop a notification
  END;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.fill_notification_link() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS a_fill_link ON public.notifications;
CREATE TRIGGER a_fill_link BEFORE INSERT ON public.notifications FOR EACH ROW EXECUTE FUNCTION public.fill_notification_link();

-- Notifications already sent get their link too.
UPDATE public.notifications SET data = CASE WHEN jsonb_typeof(data) = 'object' THEN data ELSE '{}'::jsonb END
  || jsonb_build_object('link', public.notification_link(user_id, type, data))
WHERE data IS NULL OR jsonb_typeof(data) <> 'object' OR left(COALESCE(data ->> 'link', ''), 1) <> '/';

-- Old courier links pointed at /driver-dashboard, which now opens the Livreur space directly.
UPDATE public.notifications SET data = jsonb_set(data, '{link}', to_jsonb(replace(replace(data ->> 'link', '/driver-dashboard?course=', '/dashboard?espace=livreur&course='), '/driver-dashboard', '/dashboard?espace=livreur')))
WHERE jsonb_typeof(data) = 'object' AND data ->> 'link' LIKE '/driver-dashboard%';
