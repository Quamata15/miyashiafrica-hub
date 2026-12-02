-- 1. MVP: payments go straight to the seller (no escrow). The escrow (24 h after delivery)
--    stays ready: the admin switches it on in « Paiements & commissions » when it is allowed.
-- 2. Branding: every professional (seller, provider, freelance, recruiter) sets a logo, colours,
--    a document template and footer; invoices, quotes, receipts and tickets use them, with a
--    small "MIYASHI" signature.

-------------------------------------------------------------------------------
-- 1. Direct payment
-------------------------------------------------------------------------------
INSERT INTO public.platform_settings (key, value, description) VALUES
  ('escrow_enabled', 'false', 'Séquestre : l''argent est bloqué jusqu''à la réception (ou 24 h après la livraison). Désactivé : le vendeur est payé dès la commande.')
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.escrow_enabled()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT value FROM platform_settings WHERE key = 'escrow_enabled') = 'true'::jsonb, false)
$$;
GRANT EXECUTE ON FUNCTION public.escrow_enabled() TO anon, authenticated;

-- A payment held for an order is released to the seller at once when the escrow is off.
CREATE OR REPLACE FUNCTION public.release_when_direct() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o orders;
BEGIN
  IF NEW.status <> 'held' OR public.escrow_enabled() THEN RETURN NULL; END IF;
  SELECT * INTO o FROM orders WHERE id = NEW.order_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  UPDATE escrow_transactions SET status = 'released', released_at = now() WHERE id = NEW.id;
  INSERT INTO wallets (user_id) VALUES (o.seller_id) ON CONFLICT (user_id) DO NOTHING;
  UPDATE wallets SET balance = balance + NEW.seller_amount, total_earned = total_earned + NEW.seller_amount, updated_at = now() WHERE user_id = o.seller_id;
  INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
  VALUES (o.seller_id, 'escrow_release', NEW.seller_amount, 'Vente payée #' || left(o.id::text, 8), o.id, 'completed');
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (o.seller_id, 'wallet', 'Paiement reçu 💰',
    NEW.seller_amount || ' FCFA crédités pour la commande #' || left(o.id::text, 8) || ' (commission déduite). Préparez la commande.',
    jsonb_build_object('order_id', o.id));
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS release_when_direct ON public.escrow_transactions;
CREATE TRIGGER release_when_direct AFTER INSERT ON public.escrow_transactions FOR EACH ROW EXECUTE FUNCTION public.release_when_direct();
REVOKE EXECUTE ON FUNCTION public.release_when_direct() FROM PUBLIC, anon, authenticated;

-- Cancelled after a direct payment: the buyer is refunded from the seller's balance.
-- If the seller has already withdrawn the money, the cancellation goes through a dispute.
CREATE OR REPLACE FUNCTION public.refund_direct_cancel() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e escrow_transactions;
BEGIN
  IF NEW.status <> 'cancelled' OR OLD.status = 'cancelled' THEN RETURN NEW; END IF;
  SELECT * INTO e FROM escrow_transactions WHERE order_id = NEW.id AND status = 'released' ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RETURN NEW; END IF;
  UPDATE wallets SET balance = balance - e.seller_amount, total_earned = GREATEST(total_earned - e.seller_amount, 0), updated_at = now()
  WHERE user_id = NEW.seller_id AND balance >= e.seller_amount;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Le vendeur a déjà retiré ce paiement : ouvrez un litige pour être remboursé.';
  END IF;
  INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
  VALUES (NEW.seller_id, 'refund', -e.seller_amount, 'Annulation commande #' || left(NEW.id::text, 8), NEW.id, 'completed');
  UPDATE wallets SET balance = balance + e.total_amount, updated_at = now() WHERE user_id = NEW.buyer_id;
  INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
  VALUES (NEW.buyer_id, 'refund', e.total_amount, 'Remboursement commande annulée #' || left(NEW.id::text, 8), NEW.id, 'completed');
  UPDATE escrow_transactions SET status = 'refunded' WHERE id = e.id;
  NEW.payment_status := 'refunded';
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS refund_direct_cancel ON public.orders;
CREATE TRIGGER refund_direct_cancel BEFORE UPDATE OF status ON public.orders FOR EACH ROW EXECUTE FUNCTION public.refund_direct_cancel();
REVOKE EXECUTE ON FUNCTION public.refund_direct_cancel() FROM PUBLIC, anon, authenticated;

-------------------------------------------------------------------------------
-- 2. Branding of professionals and their documents
-------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brand_profiles (
  user_id uuid PRIMARY KEY,
  display_name text CHECK (display_name IS NULL OR char_length(display_name) <= 80),
  logo_url text CHECK (logo_url IS NULL OR logo_url ~ '^https://'),
  signature_url text CHECK (signature_url IS NULL OR signature_url ~ '^https://'),
  primary_color text NOT NULL DEFAULT '#F5B301' CHECK (primary_color ~ '^#[0-9A-Fa-f]{6}$'),
  accent_color text NOT NULL DEFAULT '#14532D' CHECK (accent_color ~ '^#[0-9A-Fa-f]{6}$'),
  template text NOT NULL DEFAULT 'moderne' CHECK (template IN ('moderne','classique','elegant','compact')),
  font text NOT NULL DEFAULT 'sans' CHECK (font IN ('sans','serif','mono')),
  tagline text CHECK (tagline IS NULL OR char_length(tagline) <= 120),
  address text CHECK (address IS NULL OR char_length(address) <= 200),
  legal_ids text CHECK (legal_ids IS NULL OR char_length(legal_ids) <= 200),       -- RCCM, NIF/IFU…
  doc_footer text CHECK (doc_footer IS NULL OR char_length(doc_footer) <= 400),    -- payment terms, thanks…
  quote_terms text CHECK (quote_terms IS NULL OR char_length(quote_terms) <= 1500),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.brand_profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Brands are public" ON public.brand_profiles;
CREATE POLICY "Brands are public" ON public.brand_profiles FOR SELECT USING (true);
DROP POLICY IF EXISTS "Own brand" ON public.brand_profiles;
CREATE POLICY "Own brand" ON public.brand_profiles FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Free texts follow the contact rule (no phone, e-mail or WhatsApp to take clients off the platform).
DROP TRIGGER IF EXISTS guard_listing_contacts ON public.brand_profiles;
CREATE TRIGGER guard_listing_contacts BEFORE INSERT OR UPDATE ON public.brand_profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_listing_contacts('user_id', 'display_name', 'tagline', 'doc_footer', 'quote_terms');

-- Receipts and tickets carry the professional's id so they can show the brand.
CREATE OR REPLACE FUNCTION public.get_receipt(p_code text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('code', p.receipt_code, 'items', p.items, 'total', p.total, 'payment_method', p.payment_method, 'sold_at', p.sold_at,
    'seller_id', p.seller_id, 'shop', jsonb_build_object('name', s.name, 'slug', s.slug, 'city', s.city, 'vat_number', s.vat_number))
  FROM pos_sales p LEFT JOIN shops s ON s.owner_id = p.seller_id WHERE p.receipt_code = upper(btrim(p_code))
$$;
GRANT EXECUTE ON FUNCTION public.get_receipt(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.track_ticket(p_code text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE t work_tickets; s shops;
BEGIN
  SELECT * INTO t FROM work_tickets WHERE code = upper(btrim(p_code));
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO s FROM shops WHERE owner_id = t.owner_id;
  RETURN jsonb_build_object('code', t.code, 'status', t.status, 'items', t.items, 'total', t.total, 'paid', t.paid, 'due_at', t.due_at,
    'created_at', t.created_at, 'history', t.history, 'owner_id', t.owner_id,
    'shop', jsonb_build_object('name', s.name, 'slug', s.slug, 'city', s.city), 'following', t.client_id = auth.uid());
END $$;
GRANT EXECUTE ON FUNCTION public.track_ticket(text) TO anon, authenticated;
