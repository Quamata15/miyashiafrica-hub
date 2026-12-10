-- Platform batch: company accounts (rides and rentals on a monthly invoice), statements, transport fraud signals,
-- transport promo codes and loyalty points, unified disputes with a 48 h alert.

INSERT INTO public.platform_settings (key, value, description) VALUES
  ('loyalty_point_value', '1', 'Fidélité : valeur d''un point en FCFA quand il est converti en solde'),
  ('loyalty_min_redeem', '500', 'Fidélité : nombre minimum de points à convertir'),
  ('loyalty_monthly_budget', '500000', 'Fidélité : budget mensuel maximum des points convertis (FCFA, toute la plateforme)'),
  ('company_payment_days', '15', 'Comptes entreprises : délai de paiement de la facture mensuelle (jours)')
ON CONFLICT (key) DO NOTHING;

-- New wallet movement types in the double-entry ledger (existing ones unchanged).
CREATE OR REPLACE FUNCTION public.ledger_counterparty(p_type text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT CASE p_type
    WHEN 'deposit' THEN 'external:fedapay'
    WHEN 'purchase' THEN 'escrow'
    WHEN 'escrow_release' THEN 'escrow'
    WHEN 'refund' THEN 'escrow'
    WHEN 'savings' THEN 'hold:savings'
    WHEN 'group_buy' THEN 'hold:group_buy'
    WHEN 'commission' THEN 'platform_revenue'
    WHEN 'withdrawal' THEN 'payout_pending'
    WHEN 'boost' THEN 'platform_revenue'
    WHEN 'subscription' THEN 'platform_revenue'
    WHEN 'bill' THEN 'payout:bills'
    WHEN 'bill_refund' THEN 'payout:bills'
    WHEN 'agent_bonus' THEN 'marketing'
    WHEN 'referral_bonus' THEN 'marketing'
    WHEN 'promo_credit' THEN 'marketing'
    WHEN 'loyalty_reward' THEN 'marketing'
    WHEN 'company_billing' THEN 'receivable:companies'
    WHEN 'company_invoice' THEN 'receivable:companies'
    ELSE 'adjustment' END
$$;

-- ============================================================================
-- 7. Company accounts
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(name) BETWEEN 2 AND 120),
  tax_id text CHECK (tax_id IS NULL OR length(tax_id) <= 40),
  city text CHECK (city IS NULL OR length(city) <= 80),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','suspended')),
  credit_limit numeric NOT NULL DEFAULT 0 CHECK (credit_limit >= 0),
  review_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS companies_owner_idx ON public.companies (owner_id);

CREATE TABLE IF NOT EXISTS public.company_members (
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'employee' CHECK (role IN ('owner','manager','employee')),
  monthly_cap numeric CHECK (monthly_cap IS NULL OR monthly_cap >= 0),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, user_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS company_members_one_company ON public.company_members (user_id) WHERE active;

CREATE TABLE IF NOT EXISTS public.company_invites (
  token text PRIMARY KEY,
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'employee' CHECK (role IN ('manager','employee')),
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  used_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS company_invites_company_idx ON public.company_invites (company_id);

CREATE TABLE IF NOT EXISTS public.company_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  number text NOT NULL DEFAULT 'ENT-' || upper(substr(md5(gen_random_uuid()::text), 1, 8)),
  period date NOT NULL,
  amount numeric NOT NULL DEFAULT 0 CHECK (amount >= 0),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','issued','paid')),
  issued_at timestamptz, due_at timestamptz, paid_at timestamptz, paid_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, period)
);

CREATE TABLE IF NOT EXISTS public.company_charges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  invoice_id uuid NOT NULL REFERENCES public.company_invoices(id) ON DELETE CASCADE,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  trip_id uuid REFERENCES public.mobility_trips(id) ON DELETE SET NULL,
  amount numeric NOT NULL CHECK (amount >= 0),
  description text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS company_charges_company_idx ON public.company_charges (company_id, created_at);
CREATE INDEX IF NOT EXISTS company_charges_invoice_idx ON public.company_charges (invoice_id);
CREATE INDEX IF NOT EXISTS company_charges_user_idx ON public.company_charges (user_id);
CREATE INDEX IF NOT EXISTS company_charges_trip_idx ON public.company_charges (trip_id);

ALTER TABLE public.mobility_trips ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE SET NULL;

ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_charges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.companies, public.company_members, public.company_invites, public.company_invoices, public.company_charges FROM anon, authenticated;
GRANT SELECT ON public.companies, public.company_members, public.company_invoices, public.company_charges TO authenticated;

CREATE OR REPLACE FUNCTION public.company_role(p_company uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT role FROM company_members WHERE company_id = p_company AND user_id = auth.uid() AND active
$$;
REVOKE ALL ON FUNCTION public.company_role(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.company_role(uuid) TO authenticated;

DROP POLICY IF EXISTS "Company visible to members" ON public.companies;
CREATE POLICY "Company visible to members" ON public.companies FOR SELECT TO authenticated
  USING (public.company_role(id) IS NOT NULL OR public.has_role((SELECT auth.uid()), 'admin'));
DROP POLICY IF EXISTS "Members visible to managers" ON public.company_members;
CREATE POLICY "Members visible to managers" ON public.company_members FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.company_role(company_id) IN ('owner','manager') OR public.has_role((SELECT auth.uid()), 'admin'));
DROP POLICY IF EXISTS "Invoices visible to managers" ON public.company_invoices;
CREATE POLICY "Invoices visible to managers" ON public.company_invoices FOR SELECT TO authenticated
  USING (public.company_role(company_id) IN ('owner','manager') OR public.has_role((SELECT auth.uid()), 'admin'));
DROP POLICY IF EXISTS "Charges visible to managers and the employee" ON public.company_charges;
CREATE POLICY "Charges visible to managers and the employee" ON public.company_charges FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.company_role(company_id) IN ('owner','manager') OR public.has_role((SELECT auth.uid()), 'admin'));
DROP POLICY IF EXISTS "Invites: admins only" ON public.company_invites;
CREATE POLICY "Invites: admins only" ON public.company_invites FOR SELECT TO authenticated USING (public.has_role((SELECT auth.uid()), 'admin'));

CREATE OR REPLACE FUNCTION public.create_company(p_name text, p_tax_id text DEFAULT NULL, p_city text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid; v_name text := btrim(COALESCE(p_name, ''));
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF NOT public.hit_rate_limit('company_create:' || auth.uid(), 3, 86400) THEN RAISE EXCEPTION 'Trop de demandes, réessayez demain'; END IF;
  IF length(v_name) < 2 THEN RAISE EXCEPTION 'Nom de l''entreprise requis'; END IF;
  IF EXISTS (SELECT 1 FROM company_members WHERE user_id = auth.uid() AND active) THEN RAISE EXCEPTION 'Vous faites déjà partie d''une entreprise'; END IF;
  INSERT INTO companies (owner_id, name, tax_id, city) VALUES (auth.uid(), left((public.mask_contacts(v_name)).masked, 120),
    NULLIF(left(btrim(COALESCE(p_tax_id, '')), 40), ''), NULLIF(left(btrim(COALESCE(p_city, '')), 80), ''))
  RETURNING id INTO v_id;
  INSERT INTO company_members (company_id, user_id, role) VALUES (v_id, auth.uid(), 'owner');
  INSERT INTO notifications (user_id, type, title, message, data)
  SELECT ur.user_id, 'admin_alert', 'Compte entreprise à valider', v_name || ' demande un compte entreprise.', jsonb_build_object('company_id', v_id, 'link', '/admin?section=entreprises')
  FROM user_roles ur WHERE ur.role = 'admin' LIMIT 20;
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.create_company(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_company(text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_review_company(p_company uuid, p_status text, p_credit_limit numeric DEFAULT NULL, p_note text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c companies;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Réservé aux administrateurs'; END IF;
  IF p_status NOT IN ('approved','rejected','suspended') THEN RAISE EXCEPTION 'Statut inconnu'; END IF;
  IF p_credit_limit IS NOT NULL AND (p_credit_limit < 0 OR p_credit_limit > 100000000) THEN RAISE EXCEPTION 'Plafond invalide'; END IF;
  UPDATE companies SET status = p_status, credit_limit = COALESCE(p_credit_limit, credit_limit), review_note = left(p_note, 300), updated_at = now()
  WHERE id = p_company RETURNING * INTO c;
  IF NOT FOUND THEN RAISE EXCEPTION 'Entreprise introuvable'; END IF;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (c.owner_id, 'system',
    CASE p_status WHEN 'approved' THEN 'Compte entreprise validé ✅' WHEN 'rejected' THEN 'Compte entreprise refusé' ELSE 'Compte entreprise suspendu' END,
    c.name || CASE WHEN p_status = 'approved' THEN ' : plafond mensuel ' || c.credit_limit || ' FCFA. Invitez vos collaborateurs.' ELSE '' END || COALESCE(' · ' || left(p_note, 200), ''),
    jsonb_build_object('company_id', c.id, 'link', '/entreprise'));
  INSERT INTO admin_audit_log (actor_id, action, target_table, target_id, after)
  VALUES (auth.uid(), 'company_' || p_status, 'companies', c.id::text, jsonb_build_object('status', p_status, 'credit_limit', c.credit_limit, 'note', p_note));
END $$;
REVOKE ALL ON FUNCTION public.admin_review_company(uuid, text, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_company(uuid, text, numeric, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.company_invite(p_role text DEFAULT 'employee')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m company_members; v_token text; v_exp timestamptz := now() + interval '7 days';
BEGIN
  IF NOT public.hit_rate_limit('company_invite:' || auth.uid(), 50, 3600) THEN RAISE EXCEPTION 'Trop d''invitations, réessayez plus tard'; END IF;
  SELECT * INTO m FROM company_members WHERE user_id = auth.uid() AND active AND role IN ('owner','manager');
  IF NOT FOUND THEN RAISE EXCEPTION 'Réservé aux responsables de l''entreprise'; END IF;
  IF p_role NOT IN ('manager','employee') THEN RAISE EXCEPTION 'Rôle inconnu'; END IF;
  IF p_role = 'manager' AND m.role <> 'owner' THEN RAISE EXCEPTION 'Seul le titulaire peut inviter un responsable'; END IF;
  IF (SELECT status FROM companies WHERE id = m.company_id) <> 'approved' THEN RAISE EXCEPTION 'Le compte entreprise doit d''abord être validé'; END IF;
  v_token := replace(gen_random_uuid()::text, '-', '');
  INSERT INTO company_invites (token, company_id, role, created_by, expires_at) VALUES (v_token, m.company_id, p_role, auth.uid(), v_exp);
  RETURN jsonb_build_object('token', v_token, 'expires_at', v_exp);
END $$;
REVOKE ALL ON FUNCTION public.company_invite(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.company_invite(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.join_company(p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE i company_invites; c companies;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF NOT public.hit_rate_limit('company_join:' || auth.uid(), 10, 3600) THEN RAISE EXCEPTION 'Trop d''essais, réessayez plus tard'; END IF;
  SELECT * INTO i FROM company_invites WHERE token = p_token AND used_at IS NULL AND expires_at > now() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invitation invalide ou expirée'; END IF;
  IF EXISTS (SELECT 1 FROM company_members WHERE user_id = auth.uid() AND active) THEN RAISE EXCEPTION 'Vous faites déjà partie d''une entreprise : quittez-la d''abord'; END IF;
  SELECT * INTO c FROM companies WHERE id = i.company_id;
  INSERT INTO company_members (company_id, user_id, role) VALUES (c.id, auth.uid(), i.role)
  ON CONFLICT (company_id, user_id) DO UPDATE SET active = true, role = EXCLUDED.role;
  UPDATE company_invites SET used_by = auth.uid(), used_at = now() WHERE token = i.token;
  INSERT INTO notifications (user_id, type, title, message, data) VALUES (c.owner_id, 'system', 'Nouveau collaborateur',
    public.first_name_of(auth.uid()) || ' a rejoint ' || c.name || '.', jsonb_build_object('company_id', c.id, 'link', '/entreprise'));
  RETURN jsonb_build_object('success', true, 'company', c.name);
END $$;
REVOKE ALL ON FUNCTION public.join_company(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_company(text) TO authenticated;

-- Remove a member (manager/owner) or leave (yourself). The owner cannot leave.
CREATE OR REPLACE FUNCTION public.remove_company_member(p_user uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me company_members; t company_members;
BEGIN
  SELECT * INTO me FROM company_members WHERE user_id = auth.uid() AND active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Vous ne faites partie d''aucune entreprise'; END IF;
  SELECT * INTO t FROM company_members WHERE company_id = me.company_id AND user_id = p_user AND active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Collaborateur introuvable'; END IF;
  IF t.role = 'owner' THEN RAISE EXCEPTION 'Le titulaire ne peut pas être retiré'; END IF;
  IF p_user <> auth.uid() AND NOT (me.role = 'owner' OR (me.role = 'manager' AND t.role = 'employee')) THEN RAISE EXCEPTION 'Action réservée aux responsables'; END IF;
  UPDATE company_members SET active = false WHERE company_id = t.company_id AND user_id = t.user_id;
END $$;
REVOKE ALL ON FUNCTION public.remove_company_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_company_member(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_company_member_cap(p_user uuid, p_cap numeric)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me company_members;
BEGIN
  SELECT * INTO me FROM company_members WHERE user_id = auth.uid() AND active AND role IN ('owner','manager');
  IF NOT FOUND THEN RAISE EXCEPTION 'Réservé aux responsables de l''entreprise'; END IF;
  IF p_cap IS NOT NULL AND (p_cap < 0 OR p_cap > 100000000) THEN RAISE EXCEPTION 'Plafond invalide'; END IF;
  UPDATE company_members SET monthly_cap = p_cap WHERE company_id = me.company_id AND user_id = p_user AND active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Collaborateur introuvable'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.set_company_member_cap(uuid, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_company_member_cap(uuid, numeric) TO authenticated;

-- Money owed by a company: unpaid invoices + trips in progress on its account.
CREATE OR REPLACE FUNCTION public.company_outstanding(p_company uuid)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT sum(amount) FROM company_invoices WHERE company_id = p_company AND status IN ('open','issued')), 0)
       + COALESCE((SELECT sum(price) FROM mobility_trips WHERE company_id = p_company AND status IN ('open','requested','accepted','arrived','in_progress')), 0)
$$;
REVOKE ALL ON FUNCTION public.company_outstanding(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.my_company()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE me company_members; c companies; v_mgr boolean;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  SELECT * INTO me FROM company_members WHERE user_id = auth.uid() AND active;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO c FROM companies WHERE id = me.company_id;
  v_mgr := me.role IN ('owner','manager');
  RETURN jsonb_build_object(
    'company', jsonb_build_object('id', c.id, 'name', c.name, 'tax_id', c.tax_id, 'city', c.city, 'status', c.status, 'credit_limit', c.credit_limit,
      'review_note', c.review_note, 'outstanding', public.company_outstanding(c.id)),
    'role', me.role, 'my_cap', me.monthly_cap,
    'my_month', (SELECT COALESCE(sum(amount), 0) FROM company_charges WHERE company_id = c.id AND user_id = auth.uid() AND created_at >= date_trunc('month', now())),
    'members', CASE WHEN v_mgr THEN (SELECT COALESCE(jsonb_agg(jsonb_build_object('user_id', m.user_id, 'name', public.first_name_of(m.user_id), 'role', m.role,
        'monthly_cap', m.monthly_cap, 'month', (SELECT COALESCE(sum(amount), 0) FROM company_charges ch WHERE ch.company_id = c.id AND ch.user_id = m.user_id
          AND ch.created_at >= date_trunc('month', now()))) ORDER BY m.created_at), '[]'::jsonb) FROM company_members m WHERE m.company_id = c.id AND m.active) END,
    'invoices', CASE WHEN v_mgr THEN (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', i.id, 'number', i.number, 'period', i.period, 'amount', i.amount, 'status', i.status,
        'issued_at', i.issued_at, 'due_at', i.due_at, 'paid_at', i.paid_at) ORDER BY i.period DESC), '[]'::jsonb) FROM company_invoices i WHERE i.company_id = c.id) END,
    'charges', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', ch.id, 'invoice_id', ch.invoice_id, 'amount', ch.amount, 'description', ch.description,
        'created_at', ch.created_at, 'employee', public.first_name_of(ch.user_id)) ORDER BY ch.created_at DESC), '[]'::jsonb)
      FROM (SELECT * FROM company_charges ch WHERE ch.company_id = c.id AND (v_mgr OR ch.user_id = auth.uid()) ORDER BY created_at DESC LIMIT 300) ch));
END $$;
REVOKE ALL ON FUNCTION public.my_company() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_company() TO authenticated;

CREATE OR REPLACE FUNCTION public.pay_company_invoice(p_invoice uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE i company_invoices; c companies;
BEGIN
  SELECT * INTO i FROM company_invoices WHERE id = p_invoice FOR UPDATE;
  IF NOT FOUND OR public.company_role(i.company_id) NOT IN ('owner','manager') THEN RAISE EXCEPTION 'Facture introuvable'; END IF;
  IF i.status <> 'issued' THEN RAISE EXCEPTION 'Cette facture n''est pas à payer (mois en cours ou déjà payée)'; END IF;
  IF i.amount > 0 THEN
    UPDATE wallets SET balance = balance - i.amount, updated_at = now() WHERE user_id = auth.uid() AND balance >= i.amount;
    IF NOT FOUND THEN RAISE EXCEPTION 'Solde insuffisant : % FCFA nécessaires (rechargez votre portefeuille)', i.amount; END IF;
    INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, payment_method, status)
    VALUES (auth.uid(), 'company_invoice', -i.amount, 'Facture entreprise ' || i.number, i.id, 'wallet', 'completed');
  END IF;
  UPDATE company_invoices SET status = 'paid', paid_at = now(), paid_by = auth.uid() WHERE id = i.id;
  SELECT * INTO c FROM companies WHERE id = i.company_id FOR UPDATE;
  IF c.status = 'suspended' AND c.review_note LIKE 'Facture impayée%'
     AND NOT EXISTS (SELECT 1 FROM company_invoices WHERE company_id = c.id AND status = 'issued' AND due_at < now()) THEN
    UPDATE companies SET status = 'approved', review_note = NULL, updated_at = now() WHERE id = c.id;
  END IF;
  RETURN jsonb_build_object('success', true, 'amount', i.amount);
END $$;
REVOKE ALL ON FUNCTION public.pay_company_invoice(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pay_company_invoice(uuid) TO authenticated;

-- Daily: last month's invoices are issued; unpaid after the deadline suspends the account.
CREATE OR REPLACE FUNCTION public.close_company_invoices()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE i record; n_issued int := 0; n_susp int := 0;
BEGIN
  FOR i IN UPDATE company_invoices SET status = 'issued', issued_at = now(),
             due_at = now() + make_interval(days => public.mobility_num('company_payment_days', 15)::int)
           WHERE status = 'open' AND period < date_trunc('month', now() AT TIME ZONE 'Africa/Lome')::date RETURNING * LOOP
    INSERT INTO notifications (user_id, type, title, message, data)
    SELECT m.user_id, 'order', 'Facture entreprise ' || i.number, 'Mois de ' || to_char(i.period, 'MM/YYYY') || ' : ' || i.amount || ' FCFA à régler avant le ' ||
      to_char(i.due_at AT TIME ZONE 'Africa/Lome', 'DD/MM/YYYY') || '.', jsonb_build_object('invoice_id', i.id, 'link', '/entreprise')
    FROM company_members m WHERE m.company_id = i.company_id AND m.active AND m.role IN ('owner','manager');
    n_issued := n_issued + 1;
  END LOOP;
  -- nothing to pay: mark empty invoices as paid
  UPDATE company_invoices SET status = 'paid', paid_at = now() WHERE status = 'issued' AND amount = 0;
  FOR i IN UPDATE companies c SET status = 'suspended', review_note = 'Facture impayée après l''échéance', updated_at = now()
           WHERE c.status = 'approved' AND EXISTS (SELECT 1 FROM company_invoices ci WHERE ci.company_id = c.id AND ci.status = 'issued' AND ci.due_at < now())
           RETURNING c.* LOOP
    INSERT INTO notifications (user_id, type, title, message, data) VALUES (i.owner_id, 'system', 'Compte entreprise suspendu',
      'Une facture n''est pas payée après l''échéance. Réglez-la pour réactiver les courses de vos collaborateurs.', jsonb_build_object('link', '/entreprise'));
    n_susp := n_susp + 1;
  END LOOP;
  RETURN jsonb_build_object('issued', n_issued, 'suspended', n_susp);
END $$;
REVOKE ALL ON FUNCTION public.close_company_invoices() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_companies()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Réservé aux administrateurs'; END IF;
  RETURN (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'tax_id', c.tax_id, 'city', c.city, 'status', c.status,
      'credit_limit', c.credit_limit, 'review_note', c.review_note, 'owner', public.first_name_of(c.owner_id), 'created_at', c.created_at,
      'members', (SELECT count(*) FROM company_members m WHERE m.company_id = c.id AND m.active),
      'outstanding', public.company_outstanding(c.id),
      'overdue', (SELECT COALESCE(sum(amount), 0) FROM company_invoices i WHERE i.company_id = c.id AND i.status = 'issued' AND i.due_at < now()))
    ORDER BY (c.status = 'pending') DESC, c.created_at DESC), '[]'::jsonb) FROM companies c);
END $$;
REVOKE ALL ON FUNCTION public.admin_companies() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_companies() TO authenticated;

-- ============================================================================
-- 10. Promo codes for transport + loyalty points
-- ============================================================================
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, TRIGGER, REFERENCES ON public.promo_codes FROM anon;
REVOKE TRUNCATE, TRIGGER, REFERENCES ON public.promo_codes FROM authenticated;
ALTER TABLE public.promo_codes
  ADD COLUMN IF NOT EXISTS scope text NOT NULL DEFAULT 'shop' CHECK (scope IN ('shop','transport')),
  ADD COLUMN IF NOT EXISTS per_user_limit int CHECK (per_user_limit IS NULL OR per_user_limit >= 1),
  ADD COLUMN IF NOT EXISTS first_ride_only boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS max_discount numeric CHECK (max_discount IS NULL OR max_discount > 0),
  ADD COLUMN IF NOT EXISTS budget numeric CHECK (budget IS NULL OR budget >= 0),
  ADD COLUMN IF NOT EXISTS spent numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS description text CHECK (description IS NULL OR length(description) <= 200);
-- platform transport codes have no seller; shop codes keep a seller
ALTER TABLE public.promo_codes ALTER COLUMN seller_id DROP NOT NULL;
ALTER TABLE public.promo_codes DROP CONSTRAINT IF EXISTS promo_codes_seller_or_transport;
ALTER TABLE public.promo_codes ADD CONSTRAINT promo_codes_seller_or_transport CHECK (seller_id IS NOT NULL OR scope = 'transport');

-- Sellers keep managing their own shop codes; platform transport codes are created by admins only.
CREATE OR REPLACE FUNCTION public.guard_promo_code()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- internal functions (SECURITY DEFINER) and admins pass; direct API writes by sellers are checked
  IF current_user NOT IN ('authenticated','anon') OR public.has_role(auth.uid(), 'admin') THEN RETURN NEW; END IF;
  IF NEW.scope <> 'shop' OR NEW.budget IS NOT NULL OR NEW.first_ride_only THEN RAISE EXCEPTION 'Réservé aux administrateurs'; END IF;
  IF TG_OP = 'UPDATE' AND NEW.spent IS DISTINCT FROM OLD.spent THEN RAISE EXCEPTION 'Réservé aux administrateurs'; END IF;
  IF TG_OP = 'INSERT' AND NEW.spent <> 0 THEN RAISE EXCEPTION 'Réservé aux administrateurs'; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_promo_code() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS guard_promo_code ON public.promo_codes;
CREATE TRIGGER guard_promo_code BEFORE INSERT OR UPDATE ON public.promo_codes FOR EACH ROW EXECUTE FUNCTION public.guard_promo_code();

CREATE TABLE IF NOT EXISTS public.promo_redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  promo_id uuid NOT NULL REFERENCES public.promo_codes(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  amount numeric NOT NULL CHECK (amount >= 0),
  reference_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS promo_redemptions_promo_user_idx ON public.promo_redemptions (promo_id, user_id);
CREATE INDEX IF NOT EXISTS promo_redemptions_user_idx ON public.promo_redemptions (user_id);
CREATE INDEX IF NOT EXISTS promo_redemptions_ref_idx ON public.promo_redemptions (reference_id);
ALTER TABLE public.promo_redemptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.promo_redemptions FROM anon, authenticated;
GRANT SELECT ON public.promo_redemptions TO authenticated;
DROP POLICY IF EXISTS "Own redemptions" ON public.promo_redemptions;
CREATE POLICY "Own redemptions" ON public.promo_redemptions FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.has_role((SELECT auth.uid()), 'admin'));

-- Shop checkout ignores transport codes (everything else unchanged).
CREATE OR REPLACE FUNCTION public.validate_and_use_promo(p_code text, p_order_amount numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_promo RECORD; v_discount numeric;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT * INTO v_promo FROM promo_codes
  WHERE code = upper(trim(p_code)) AND is_active = true AND expires_at > now() AND scope = 'shop'
  FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'Code invalide ou expiré'); END IF;
  IF v_promo.max_uses IS NOT NULL AND v_promo.used_count >= v_promo.max_uses THEN RETURN jsonb_build_object('success', false, 'error', 'Code promo épuisé'); END IF;
  IF v_promo.min_order_amount IS NOT NULL AND p_order_amount < v_promo.min_order_amount THEN
    RETURN jsonb_build_object('success', false, 'error', 'Montant minimum non atteint: ' || v_promo.min_order_amount || ' FCFA');
  END IF;
  UPDATE promo_codes SET used_count = used_count + 1 WHERE id = v_promo.id;
  IF v_promo.discount_type = 'percentage' THEN
    v_discount := LEAST(p_order_amount, round(p_order_amount * v_promo.discount_value / 100));
  ELSE
    v_discount := LEAST(p_order_amount, v_promo.discount_value);
  END IF;
  RETURN jsonb_build_object('success', true, 'promo_id', v_promo.id, 'code', v_promo.code, 'discount_type', v_promo.discount_type,
    'discount_value', v_promo.discount_value, 'discount_amount', v_discount, 'seller_id', v_promo.seller_id);
END $$;

-- Discount of a transport code for this user (no change). Raises a clear message when it cannot be used.
CREATE OR REPLACE FUNCTION public._mobility_promo(p_code text, p_user uuid, p_price numeric)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE pc promo_codes; v_disc numeric;
BEGIN
  SELECT * INTO pc FROM promo_codes WHERE code = upper(btrim(COALESCE(p_code, ''))) AND scope = 'transport' AND seller_id IS NULL;
  IF NOT FOUND OR NOT pc.is_active OR pc.expires_at <= now() THEN RAISE EXCEPTION 'Code promo invalide ou expiré'; END IF;
  IF pc.max_uses IS NOT NULL AND pc.used_count >= pc.max_uses THEN RAISE EXCEPTION 'Code promo épuisé'; END IF;
  IF pc.min_order_amount IS NOT NULL AND p_price < pc.min_order_amount THEN RAISE EXCEPTION 'Code valable à partir de % FCFA', pc.min_order_amount; END IF;
  IF (SELECT count(*) FROM promo_redemptions r WHERE r.promo_id = pc.id AND r.user_id = p_user) >= COALESCE(pc.per_user_limit, 1) THEN
    RAISE EXCEPTION 'Vous avez déjà utilisé ce code';
  END IF;
  IF pc.first_ride_only AND EXISTS (SELECT 1 FROM mobility_trips t WHERE t.rider_id = p_user AND t.status IN ('completed','disputed')) THEN
    RAISE EXCEPTION 'Code réservé à la première course';
  END IF;
  v_disc := CASE WHEN pc.discount_type = 'percentage' THEN round(p_price * pc.discount_value / 100) ELSE pc.discount_value END;
  v_disc := LEAST(v_disc, COALESCE(pc.max_discount, v_disc), p_price);
  IF pc.budget IS NOT NULL THEN v_disc := LEAST(v_disc, pc.budget - pc.spent); END IF;
  IF v_disc <= 0 THEN RAISE EXCEPTION 'Budget de ce code épuisé'; END IF;
  RETURN jsonb_build_object('promo_id', pc.id, 'code', pc.code, 'discount', v_disc, 'description', pc.description);
END $$;
REVOKE ALL ON FUNCTION public._mobility_promo(text, uuid, numeric) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.check_mobility_promo(p_code text, p_price numeric)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  RETURN public._mobility_promo(p_code, auth.uid(), GREATEST(COALESCE(p_price, 0), 0));
END $$;
REVOKE ALL ON FUNCTION public.check_mobility_promo(text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_mobility_promo(text, numeric) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_save_promo(p jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid := NULLIF(p->>'id','')::uuid; v_code text := upper(btrim(COALESCE(p->>'code','')));
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Réservé aux administrateurs'; END IF;
  IF v_code !~ '^[A-Z0-9_-]{3,30}$' THEN RAISE EXCEPTION 'Code : 3 à 30 lettres, chiffres, - ou _'; END IF;
  IF COALESCE(p->>'discount_type','') NOT IN ('percentage','fixed') THEN RAISE EXCEPTION 'Type de remise inconnu'; END IF;
  IF COALESCE(NULLIF(p->>'discount_value','')::numeric, 0) <= 0 OR (p->>'discount_type' = 'percentage' AND (p->>'discount_value')::numeric > 100) THEN RAISE EXCEPTION 'Remise invalide'; END IF;
  IF v_id IS NULL THEN
    INSERT INTO promo_codes (code, seller_id, discount_type, discount_value, min_order_amount, max_uses, is_active, expires_at, scope,
      per_user_limit, first_ride_only, max_discount, budget, description)
    VALUES (v_code, NULL, p->>'discount_type', (p->>'discount_value')::numeric, NULLIF(p->>'min_order_amount','')::numeric, NULLIF(p->>'max_uses','')::int,
      COALESCE((p->>'is_active')::boolean, true), COALESCE(NULLIF(p->>'expires_at','')::timestamptz, now() + interval '30 days'), 'transport',
      COALESCE(NULLIF(p->>'per_user_limit','')::int, 1), COALESCE((p->>'first_ride_only')::boolean, false), NULLIF(p->>'max_discount','')::numeric,
      NULLIF(p->>'budget','')::numeric, NULLIF(left(btrim(COALESCE(p->>'description','')), 200), ''))
    RETURNING id INTO v_id;
  ELSE
    UPDATE promo_codes SET code = v_code, discount_type = p->>'discount_type', discount_value = (p->>'discount_value')::numeric,
      min_order_amount = NULLIF(p->>'min_order_amount','')::numeric, max_uses = NULLIF(p->>'max_uses','')::int,
      is_active = COALESCE((p->>'is_active')::boolean, is_active), expires_at = COALESCE(NULLIF(p->>'expires_at','')::timestamptz, expires_at),
      per_user_limit = COALESCE(NULLIF(p->>'per_user_limit','')::int, per_user_limit), first_ride_only = COALESCE((p->>'first_ride_only')::boolean, first_ride_only),
      max_discount = NULLIF(p->>'max_discount','')::numeric, budget = NULLIF(p->>'budget','')::numeric,
      description = NULLIF(left(btrim(COALESCE(p->>'description','')), 200), '')
    WHERE id = v_id AND seller_id IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'Code introuvable'; END IF;
  END IF;
  INSERT INTO admin_audit_log (actor_id, action, target_table, target_id, after) VALUES (auth.uid(), 'promo_saved', 'promo_codes', v_id::text, p);
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.admin_save_promo(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_save_promo(jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_promos()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Réservé aux administrateurs'; END IF;
  RETURN jsonb_build_object(
    'promos', (SELECT COALESCE(jsonb_agg(to_jsonb(pc) || jsonb_build_object('redemptions', (SELECT count(*) FROM promo_redemptions r WHERE r.promo_id = pc.id))
      ORDER BY pc.created_at DESC), '[]'::jsonb) FROM promo_codes pc WHERE pc.seller_id IS NULL),
    'loyalty_month', (SELECT COALESCE(sum(amount), 0) FROM wallet_transactions WHERE type = 'loyalty_reward' AND created_at >= date_trunc('month', now())),
    'loyalty_budget', public.mobility_num('loyalty_monthly_budget', 500000),
    'promo_month', (SELECT COALESCE(sum(amount), 0) FROM wallet_transactions WHERE type = 'promo_credit' AND created_at >= date_trunc('month', now())));
END $$;
REVOKE ALL ON FUNCTION public.admin_promos() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_promos() TO authenticated;

-- Points into wallet balance, within the monthly budget.
CREATE OR REPLACE FUNCTION public.redeem_loyalty_points(p_points int)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE lp loyalty_points; v_amount numeric; v_used numeric;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF NOT public.hit_rate_limit('loyalty_redeem:' || auth.uid(), 5, 86400) THEN RAISE EXCEPTION 'Trop de conversions aujourd''hui'; END IF;
  IF p_points IS NULL OR p_points < public.mobility_num('loyalty_min_redeem', 500) THEN
    RAISE EXCEPTION 'Convertissez au moins % points', public.mobility_num('loyalty_min_redeem', 500);
  END IF;
  SELECT * INTO lp FROM loyalty_points WHERE user_id = auth.uid() FOR UPDATE;
  IF NOT FOUND OR lp.points < p_points THEN RAISE EXCEPTION 'Points insuffisants'; END IF;
  v_amount := floor(p_points * public.mobility_num('loyalty_point_value', 1));
  PERFORM pg_advisory_xact_lock(hashtext('loyalty_budget'));
  SELECT COALESCE(sum(amount), 0) INTO v_used FROM wallet_transactions WHERE type = 'loyalty_reward' AND created_at >= date_trunc('month', now());
  IF v_used + v_amount > public.mobility_num('loyalty_monthly_budget', 500000) THEN
    RAISE EXCEPTION 'Le budget fidélité du mois est atteint : réessayez le mois prochain';
  END IF;
  UPDATE loyalty_points SET points = points - p_points, total_spent = total_spent + p_points, updated_at = now() WHERE user_id = auth.uid();
  INSERT INTO loyalty_transactions (user_id, points, type, description) VALUES (auth.uid(), -p_points, 'redeem', 'Conversion en solde : ' || v_amount || ' FCFA');
  INSERT INTO wallets (user_id) VALUES (auth.uid()) ON CONFLICT (user_id) DO NOTHING;
  UPDATE wallets SET balance = balance + v_amount, updated_at = now() WHERE user_id = auth.uid();
  INSERT INTO wallet_transactions (user_id, type, amount, description, status) VALUES (auth.uid(), 'loyalty_reward', v_amount, 'Points fidélité convertis (' || p_points || ' pts)', 'completed');
  RETURN jsonb_build_object('success', true, 'amount', v_amount, 'points_left', lp.points - p_points);
END $$;
REVOKE ALL ON FUNCTION public.redeem_loyalty_points(int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.redeem_loyalty_points(int) TO authenticated;

-- ============================================================================
-- Transport: company payment, promo codes, points, dispute date
-- ============================================================================
ALTER TABLE public.mobility_trips
  ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS promo_id uuid REFERENCES public.promo_codes(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS promo_discount numeric NOT NULL DEFAULT 0 CHECK (promo_discount >= 0),
  ADD COLUMN IF NOT EXISTS disputed_at timestamptz;
ALTER TABLE public.mobility_trips DROP CONSTRAINT IF EXISTS mobility_trips_payment_mode_check;
ALTER TABLE public.mobility_trips ADD CONSTRAINT mobility_trips_payment_mode_check CHECK (payment_mode IN ('cash','wallet','company'));
CREATE INDEX IF NOT EXISTS mobility_trips_company_idx ON public.mobility_trips (company_id) WHERE company_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS mobility_trips_promo_idx ON public.mobility_trips (promo_id) WHERE promo_id IS NOT NULL;
UPDATE public.mobility_trips SET disputed_at = updated_at WHERE status = 'disputed' AND disputed_at IS NULL;

CREATE OR REPLACE FUNCTION public.mobility_trip_after()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'completed' AND OLD.status IS DISTINCT FROM 'completed' AND OLD.status <> 'disputed' AND NEW.price >= 100 AND NEW.payment_mode <> 'company' THEN
    PERFORM public.award_loyalty_points(NEW.rider_id, (NEW.price / 100)::int, 'transport', 'Trajet ' || NEW.code, NEW.id);
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.mobility_trip_after() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS mobility_trip_after ON public.mobility_trips;
CREATE TRIGGER mobility_trip_after AFTER UPDATE OF status ON public.mobility_trips FOR EACH ROW EXECUTE FUNCTION public.mobility_trip_after();

CREATE OR REPLACE FUNCTION public.mobility_trip_disputed_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.status = 'disputed' AND OLD.status IS DISTINCT FROM 'disputed' THEN NEW.disputed_at := now(); END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.mobility_trip_disputed_at() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS mobility_trip_disputed_at ON public.mobility_trips;
CREATE TRIGGER mobility_trip_disputed_at BEFORE UPDATE OF status ON public.mobility_trips FOR EACH ROW EXECUTE FUNCTION public.mobility_trip_disputed_at();

-- Parcels delivered earn points for the sender too.
CREATE OR REPLACE FUNCTION public.parcel_loyalty()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'delivered' AND OLD.status IS DISTINCT FROM 'delivered' AND COALESCE(NEW.price, 0) >= 100 THEN
    PERFORM public.award_loyalty_points(NEW.sender_id, (NEW.price / 100)::int, 'delivery', 'Colis ' || NEW.ref, NEW.id);
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.parcel_loyalty() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS parcel_loyalty ON public.parcels;
CREATE TRIGGER parcel_loyalty AFTER UPDATE OF status ON public.parcels FOR EACH ROW EXECUTE FUNCTION public.parcel_loyalty();

-- Give back what is held (and cancel the promo use when the trip never happened).
CREATE OR REPLACE FUNCTION public._mobility_refund(t mobility_trips, p_keep_for_provider numeric DEFAULT 0, p_label text DEFAULT 'Remboursement')
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_keep numeric := LEAST(GREATEST(COALESCE(p_keep_for_provider, 0), 0), t.amount_held); v_back numeric;
BEGIN
  v_back := t.amount_held - v_keep + t.deposit_held;
  IF v_back > 0 THEN
    UPDATE wallets SET balance = balance + v_back, updated_at = now() WHERE user_id = t.rider_id;
    INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
    VALUES (t.rider_id, 'refund', v_back, p_label || ' ' || t.code, t.id, 'completed');
  END IF;
  IF v_keep > 0 AND t.provider_id IS NOT NULL THEN
    INSERT INTO wallets (user_id) VALUES (t.provider_id) ON CONFLICT (user_id) DO NOTHING;
    UPDATE wallets SET balance = balance + v_keep, total_earned = total_earned + v_keep, updated_at = now() WHERE user_id = t.provider_id;
    INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
    VALUES (t.provider_id, 'escrow_release', v_keep, 'Frais d''annulation ' || t.code, t.id, 'completed');
  END IF;
  IF t.promo_id IS NOT NULL AND t.promo_discount > 0 AND t.status IN ('open','requested','accepted','arrived') THEN
    DELETE FROM promo_redemptions WHERE promo_id = t.promo_id AND reference_id = t.id;
    UPDATE promo_codes SET used_count = GREATEST(used_count - 1, 0), spent = GREATEST(spent - t.promo_discount, 0) WHERE id = t.promo_id;
    UPDATE mobility_trips SET promo_discount = 0 WHERE id = t.id;
  END IF;
  UPDATE mobility_trips SET amount_held = 0, deposit_held = 0, updated_at = now() WHERE id = t.id;
END $$;
REVOKE ALL ON FUNCTION public._mobility_refund(mobility_trips, numeric, text) FROM PUBLIC, anon, authenticated;

-- Pay the provider at the end. Unchanged for plain wallet / cash trips; promo and company trips are paid in separate lines.
CREATE OR REPLACE FUNCTION public._mobility_settle(t mobility_trips)
RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_comm numeric := round(t.price * t.commission_pct / 100); v_inv uuid; v_label text; v_in numeric := 0;
BEGIN
  INSERT INTO wallets (user_id) VALUES (t.provider_id) ON CONFLICT (user_id) DO NOTHING;
  v_label := CASE WHEN t.kind = 'rental' THEN 'Location ' ELSE 'Course ' END || t.code;
  IF COALESCE(t.promo_discount, 0) = 0 AND t.payment_mode IN ('wallet','cash') THEN
    IF t.payment_mode = 'wallet' AND t.amount_held > 0 THEN
      UPDATE wallets SET balance = balance + (t.amount_held - v_comm), total_earned = total_earned + (t.amount_held - v_comm), updated_at = now() WHERE user_id = t.provider_id;
      INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
      VALUES (t.provider_id, 'escrow_release', t.amount_held - v_comm, v_label || CASE WHEN v_comm > 0 THEN ' (commission ' || v_comm || ' F déduite)' ELSE '' END, t.id, 'completed');
    ELSIF t.payment_mode = 'cash' AND v_comm > 0 THEN
      UPDATE wallets SET balance = balance - v_comm, updated_at = now() WHERE user_id = t.provider_id;
      INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
      VALUES (t.provider_id, 'commission', -v_comm, 'Commission course payée en espèces ' || t.code, t.id, 'completed');
    END IF;
  ELSE
    IF t.payment_mode = 'wallet' AND t.amount_held > 0 THEN
      INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
      VALUES (t.provider_id, 'escrow_release', t.amount_held, v_label || ' (payé par le client)', t.id, 'completed');
      v_in := v_in + t.amount_held;
    END IF;
    IF t.payment_mode = 'company' AND t.company_id IS NOT NULL THEN
      INSERT INTO company_invoices (company_id, period) VALUES (t.company_id, date_trunc('month', now() AT TIME ZONE 'Africa/Lome')::date)
      ON CONFLICT (company_id, period) DO NOTHING;
      SELECT id INTO v_inv FROM company_invoices WHERE company_id = t.company_id AND period = date_trunc('month', now() AT TIME ZONE 'Africa/Lome')::date;
      INSERT INTO company_charges (company_id, invoice_id, user_id, trip_id, amount, description)
      VALUES (t.company_id, v_inv, t.rider_id, t.id, t.price, v_label || ' · ' || left(t.pickup_address, 60) || COALESCE(' → ' || left(t.dropoff_address, 60), ''));
      UPDATE company_invoices SET amount = amount + t.price WHERE id = v_inv;
      INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
      VALUES (t.provider_id, 'company_billing', t.price, v_label || ' (facturé à l''entreprise)', t.id, 'completed');
      v_in := v_in + t.price;
    END IF;
    IF COALESCE(t.promo_discount, 0) > 0 THEN
      INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
      VALUES (t.provider_id, 'promo_credit', t.promo_discount, v_label || ' : réduction client offerte par MIYASHI', t.id, 'completed');
      v_in := v_in + t.promo_discount;
    END IF;
    IF v_comm > 0 THEN
      INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, status)
      VALUES (t.provider_id, 'commission', -v_comm, 'Commission MIYASHI ' || t.code, t.id, 'completed');
    END IF;
    UPDATE wallets SET balance = balance + v_in - v_comm, total_earned = total_earned + GREATEST(v_in - v_comm, 0), updated_at = now() WHERE user_id = t.provider_id;
  END IF;
  UPDATE mobility_trips SET commission = v_comm, amount_held = 0, updated_at = now() WHERE id = t.id;
  UPDATE mobility_vehicles SET trips = trips + 1 WHERE id = t.vehicle_id;
  RETURN v_comm;
END $$;
REVOKE ALL ON FUNCTION public._mobility_settle(mobility_trips) FROM PUBLIC, anon, authenticated;

-- Request: adds company payment ("company") and transport promo codes ("promo_code").
CREATE OR REPLACE FUNCTION public.request_mobility(p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE q jsonb; v mobility_vehicles; v_kind text := p->>'kind'; v_mode text; v_id uuid; v_price numeric; v_dep numeric; v_hold numeric;
        v_start timestamptz := COALESCE(NULLIF(p->>'start_at','')::timestamptz, now()); v_end timestamptz := NULLIF(p->>'end_at','')::timestamptz;
        v_note text; v_hits int; v_pickup jsonb; v_drop jsonb; v_notified int := 0; v_service text; v_city int;
        cm company_members; co companies; v_company uuid; v_promo jsonb; v_disc numeric := 0; v_pay numeric;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF NOT public.hit_rate_limit('mobility_request:' || auth.uid(), 20, 3600) THEN RAISE EXCEPTION 'Trop de demandes, réessayez plus tard'; END IF;
  IF (SELECT count(*) FROM mobility_trips WHERE rider_id = auth.uid() AND status IN ('open','requested')) >= 3 THEN
    RAISE EXCEPTION 'Vous avez déjà 3 demandes en attente : annulez-en une';
  END IF;
  IF length(btrim(COALESCE(p->>'pickup_address',''))) < 2 THEN RAISE EXCEPTION 'Indiquez le point de départ'; END IF;
  IF v_start < now() - interval '10 minutes' OR v_start > now() + interval '180 days' THEN RAISE EXCEPTION 'Date de départ invalide'; END IF;
  v_service := CASE WHEN v_kind = 'rental' THEN 'rental' WHEN v_kind = 'car' AND p->>'service' = 'full_course' THEN 'full_course' ELSE 'point_to_point' END;
  IF v_service = 'point_to_point' AND length(btrim(COALESCE(p->>'dropoff_address',''))) < 2 THEN RAISE EXCEPTION 'Indiquez la destination'; END IF;
  q := public.quote_mobility(p || jsonb_build_object('service', v_service));
  v_price := (q->>'price')::numeric; v_dep := COALESCE((q->>'deposit')::numeric, 0);
  v_mode := CASE WHEN v_kind = 'zem' THEN 'cash'
                 WHEN p->>'payment_mode' = 'company' THEN 'company'
                 WHEN v_kind = 'rental' THEN 'wallet' ELSE COALESCE(NULLIF(p->>'payment_mode',''), 'wallet') END;
  IF v_mode NOT IN ('cash','wallet','company') THEN RAISE EXCEPTION 'Mode de paiement inconnu'; END IF;

  IF v_mode = 'company' THEN
    IF v_dep > 0 THEN RAISE EXCEPTION 'Location sans chauffeur (avec caution) : payez avec votre portefeuille'; END IF;
    SELECT * INTO cm FROM company_members WHERE user_id = auth.uid() AND active;
    IF NOT FOUND THEN RAISE EXCEPTION 'Vous ne faites partie d''aucun compte entreprise'; END IF;
    SELECT * INTO co FROM companies WHERE id = cm.company_id FOR UPDATE;
    IF co.status <> 'approved' THEN RAISE EXCEPTION 'Le compte entreprise n''est pas actif (%)', CASE co.status WHEN 'pending' THEN 'en attente de validation' WHEN 'suspended' THEN 'suspendu' ELSE 'refusé' END; END IF;
    IF public.company_outstanding(co.id) + v_price > co.credit_limit THEN RAISE EXCEPTION 'Plafond de l''entreprise atteint : payez avec votre portefeuille ou demandez à votre responsable'; END IF;
    IF cm.monthly_cap IS NOT NULL AND
       COALESCE((SELECT sum(amount) FROM company_charges WHERE company_id = co.id AND user_id = auth.uid() AND created_at >= date_trunc('month', now())), 0)
       + COALESCE((SELECT sum(price) FROM mobility_trips WHERE company_id = co.id AND rider_id = auth.uid() AND status IN ('open','requested','accepted','arrived','in_progress')), 0)
       + v_price > cm.monthly_cap THEN
      RAISE EXCEPTION 'Votre plafond mensuel entreprise (% FCFA) est atteint', cm.monthly_cap;
    END IF;
    v_company := co.id;
  ELSIF NULLIF(btrim(COALESCE(p->>'promo_code','')), '') IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext('promo:' || upper(btrim(p->>'promo_code'))));
    v_promo := public._mobility_promo(p->>'promo_code', auth.uid(), v_price);
    v_disc := (v_promo->>'discount')::numeric;
  END IF;
  v_pay := v_price - v_disc;

  v_note := NULLIF(btrim(COALESCE(p->>'note','')), '');
  IF v_note IS NOT NULL THEN SELECT masked, hits INTO v_note, v_hits FROM public.mask_contacts(left(v_note, 300)); END IF;
  v_pickup := q->'pickup'; v_drop := q->'dropoff';

  IF v_kind = 'rental' THEN
    SELECT * INTO v FROM mobility_vehicles WHERE id = (p->>'vehicle_id')::uuid FOR UPDATE;
    IF v.owner_id = auth.uid() THEN RAISE EXCEPTION 'Vous ne pouvez pas louer votre propre véhicule'; END IF;
    IF v_start < now() + interval '1 hour' AND COALESCE((p->>'with_driver')::boolean, true) = false THEN
      RAISE EXCEPTION 'Sans chauffeur, réservez au moins une heure à l''avance (remise des clés)';
    END IF;
    IF EXISTS (SELECT 1 FROM mobility_trips t WHERE t.vehicle_id = v.id AND t.status IN ('requested','accepted','in_progress')
       AND tstzrange(t.start_at, t.end_at) && tstzrange(v_start, v_end)) THEN
      RAISE EXCEPTION 'Ce véhicule est déjà réservé sur ces dates';
    END IF;
  END IF;

  v_hold := CASE WHEN v_mode = 'wallet' THEN v_pay + v_dep ELSE 0 END;
  IF v_hold > 0 THEN
    UPDATE wallets SET balance = balance - v_hold, updated_at = now() WHERE user_id = auth.uid() AND balance >= v_hold;
    IF NOT FOUND THEN RAISE EXCEPTION 'Solde insuffisant : % FCFA nécessaires (rechargez votre portefeuille)', v_hold; END IF;
  END IF;

  INSERT INTO mobility_trips (rider_id, kind, service, scope, with_driver, vehicle_id, provider_id, pickup_address, pickup_lat, pickup_lng,
    dropoff_address, dropoff_lat, dropoff_lng, start_at, end_at, hours, days, passengers, note, distance_km, price, commission_pct,
    deposit, payment_mode, amount_held, deposit_held, status, expires_at, company_id, promo_id, promo_discount)
  VALUES (auth.uid(), v_kind, v_service, COALESCE(p->>'scope','city'), CASE WHEN v_kind = 'rental' THEN COALESCE((p->>'with_driver')::boolean, true) ELSE true END,
    v.id, v.owner_id, btrim(p->>'pickup_address'), (v_pickup->>'lat')::double precision, (v_pickup->>'lng')::double precision,
    NULLIF(btrim(COALESCE(p->>'dropoff_address','')), ''), (v_drop->>'lat')::double precision, (v_drop->>'lng')::double precision,
    v_start, CASE WHEN v_kind = 'rental' THEN v_end WHEN v_service = 'full_course' THEN v_start + make_interval(hours => (q->>'hours')::int) END,
    (q->>'hours')::numeric, (q->>'days')::int, LEAST(GREATEST(COALESCE(NULLIF(p->>'passengers','')::int, 1), 1), 60), v_note,
    (q->>'distance_km')::numeric, v_price, COALESCE((q->>'commission_pct')::numeric, 0), v_dep, v_mode,
    CASE WHEN v_mode = 'wallet' THEN v_pay ELSE 0 END, CASE WHEN v_mode = 'wallet' THEN v_dep ELSE 0 END,
    CASE WHEN v_kind = 'rental' THEN 'requested' ELSE 'open' END,
    CASE WHEN v_kind = 'rental' THEN LEAST(v_start, now() + interval '24 hours') ELSE GREATEST(v_start, now()) + interval '15 minutes' END,
    v_company, (v_promo->>'promo_id')::uuid, v_disc)
  RETURNING id INTO v_id;

  IF v_disc > 0 THEN
    INSERT INTO promo_redemptions (promo_id, user_id, amount, reference_id) VALUES ((v_promo->>'promo_id')::uuid, auth.uid(), v_disc, v_id);
    UPDATE promo_codes SET used_count = used_count + 1, spent = spent + v_disc WHERE id = (v_promo->>'promo_id')::uuid;
  END IF;

  IF v_hold > 0 THEN
    INSERT INTO wallet_transactions (user_id, type, amount, description, reference_id, payment_method, status)
    VALUES (auth.uid(), 'purchase', -v_hold, CASE WHEN v_kind = 'rental' THEN 'Location bloquée' || CASE WHEN v_dep > 0 THEN ' (dont caution ' || v_dep || ' F)' ELSE '' END
      ELSE 'Course en voiture bloquée' END || CASE WHEN v_disc > 0 THEN ' · code promo -' || v_disc || ' F' ELSE '' END, v_id, 'wallet', 'completed');
  END IF;

  IF v_kind = 'rental' THEN
    INSERT INTO notifications (user_id, type, title, message, data) VALUES (v.owner_id, 'order', 'Demande de location 🚗',
      v.make || COALESCE(' ' || v.model, '') || ' du ' || to_char(v_start AT TIME ZONE 'Africa/Lome', 'DD/MM HH24:MI') || ' au ' ||
      to_char(v_end AT TIME ZONE 'Africa/Lome', 'DD/MM HH24:MI') || ' — ' || v_price || ' FCFA. Acceptez ou refusez.',
      jsonb_build_object('trip_id', v_id, 'link', '/transport/conduire'));
  ELSE
    v_city := public.geo_city_of(btrim(p->>'pickup_address'), (v_pickup->>'lat')::double precision, (v_pickup->>'lng')::double precision);
    INSERT INTO notifications (user_id, type, title, message, data)
    SELECT DISTINCT ON (mv.owner_id) mv.owner_id, 'delivery_request', CASE WHEN v_kind = 'zem' THEN 'Client zem à proximité 🛵' ELSE 'Course en voiture 🚕' END,
      left(btrim(p->>'pickup_address'), 60) || COALESCE(' → ' || left(btrim(p->>'dropoff_address'), 60), '') || ' · ' || v_price || ' FCFA' ||
      CASE WHEN v_mode = 'cash' THEN ' en espèces' ELSE ' (payé par MIYASHI)' END,
      jsonb_build_object('trip_id', v_id, 'link', '/transport/conduire')
    FROM mobility_vehicles mv
    WHERE mv.kind = v_kind AND mv.status = 'approved' AND mv.is_available AND mv.owner_id <> auth.uid() AND mv.seats >= LEAST(COALESCE(NULLIF(p->>'passengers','')::int, 1), 60)
      AND ((mv.seen_at > now() - interval '30 minutes' AND public.km_between((v_pickup->>'lat')::double precision, (v_pickup->>'lng')::double precision, mv.lat, mv.lng) <= 15)
           OR (mv.lat IS NULL AND v_city IS NOT NULL AND public.geo_city_of(mv.city, NULL, NULL) = v_city))
    LIMIT 100;
    GET DIAGNOSTICS v_notified = ROW_COUNT;
  END IF;
  RETURN jsonb_build_object('success', true, 'trip_id', v_id, 'price', v_price, 'discount', v_disc, 'to_pay', v_pay, 'deposit', v_dep, 'held', v_hold,
    'payment_mode', v_mode, 'drivers_notified', v_notified);
END $$;
REVOKE ALL ON FUNCTION public.request_mobility(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_mobility(jsonb) TO authenticated;

-- ============================================================================
-- 9. Transport fraud signals
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.mobility_flags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  trip_id uuid REFERENCES public.mobility_trips(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('gps_jump')),
  detail text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS mobility_flags_user_idx ON public.mobility_flags (user_id, created_at);
CREATE INDEX IF NOT EXISTS mobility_flags_trip_idx ON public.mobility_flags (trip_id);
ALTER TABLE public.mobility_flags ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mobility_flags FROM anon, authenticated;
GRANT SELECT ON public.mobility_flags TO authenticated;
DROP POLICY IF EXISTS "Flags: admins" ON public.mobility_flags;
CREATE POLICY "Flags: admins" ON public.mobility_flags FOR SELECT TO authenticated USING (public.has_role((SELECT auth.uid()), 'admin'));

-- Live position: an impossible jump (over 160 km/h between two points) is recorded for the fraud screen.
CREATE OR REPLACE FUNCTION public.update_mobility_location(p_trip uuid, p_lat double precision, p_lng double precision)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t mobility_trips; v_km double precision; v_h double precision;
BEGIN
  IF p_lat NOT BETWEEN -90 AND 90 OR p_lng NOT BETWEEN -180 AND 180 THEN RAISE EXCEPTION 'Position invalide'; END IF;
  IF NOT public.hit_rate_limit('mobility_loc:' || auth.uid(), 360, 3600) THEN RETURN; END IF;
  SELECT * INTO t FROM mobility_trips WHERE id = p_trip AND provider_id = auth.uid() AND status IN ('accepted','arrived','in_progress');
  IF NOT FOUND THEN RETURN; END IF;
  IF t.provider_lat IS NOT NULL AND t.provider_seen_at > now() - interval '10 minutes' THEN
    v_km := public.km_between(t.provider_lat, t.provider_lng, p_lat, p_lng);
    v_h := GREATEST(extract(epoch FROM now() - t.provider_seen_at), 5) / 3600.0;
    IF v_km > 0.5 AND v_km / v_h > 160
       AND NOT EXISTS (SELECT 1 FROM mobility_flags f WHERE f.trip_id = t.id AND f.created_at > now() - interval '10 minutes') THEN
      INSERT INTO mobility_flags (user_id, trip_id, kind, detail) VALUES (auth.uid(), t.id, 'gps_jump', round(v_km::numeric, 1) || ' km en ' || round((v_h * 60)::numeric, 1) || ' min');
    END IF;
  END IF;
  UPDATE mobility_trips SET provider_lat = p_lat, provider_lng = p_lng, provider_seen_at = now() WHERE id = t.id;
  UPDATE mobility_vehicles SET lat = p_lat, lng = p_lng, seen_at = now() WHERE id = t.vehicle_id;
END $$;
REVOKE ALL ON FUNCTION public.update_mobility_location(uuid, double precision, double precision) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_mobility_location(uuid, double precision, double precision) TO authenticated;

CREATE OR REPLACE FUNCTION public.fraud_signals()
RETURNS TABLE(user_id uuid, name text, signal text, value numeric, detail text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Réservé à l''administrateur'; END IF;
  RETURN QUERY
  WITH shared AS (
    SELECT regexp_replace(a.phone, '\D', '', 'g') ph, array_agg(DISTINCT a.user_id) users FROM addresses a
    WHERE length(regexp_replace(COALESCE(a.phone, ''), '\D', '', 'g')) >= 8 GROUP BY 1 HAVING count(DISTINCT a.user_id) >= 3
  ), cancels AS (
    SELECT o.seller_id uid, count(*) FILTER (WHERE o.status = 'cancelled') c, count(*) t FROM orders o
    WHERE o.created_at > now() - interval '60 days' GROUP BY 1 HAVING count(*) >= 5 AND count(*) FILTER (WHERE o.status = 'cancelled') * 100 >= 30 * count(*)
  ), disputers AS (
    SELECT d.opened_by uid, count(*) c FROM disputes d WHERE d.created_at > now() - interval '90 days' GROUP BY 1 HAVING count(*) >= 3
  ), contacts AS (
    SELECT cv.user_id uid, count(*) c FROM contact_violations cv WHERE cv.created_at > now() - interval '30 days' GROUP BY 1 HAVING count(*) >= 2
  ), pairs AS (      -- same customer and driver again and again (fake rides for promos or ratings)
    SELECT mt.rider_id r, mt.provider_id p, count(*) c FROM mobility_trips mt
    WHERE mt.status IN ('completed','disputed') AND mt.completed_at > now() - interval '7 days' AND mt.provider_id IS NOT NULL
    GROUP BY 1, 2 HAVING count(*) >= 6
  ), drv_cancel AS (
    SELECT mt.provider_id uid, count(*) c FROM mobility_trips mt
    WHERE mt.cancelled_by = mt.provider_id AND mt.cancelled_at > now() - interval '7 days' GROUP BY 1 HAVING count(*) >= 5
  ), rider_cancel AS (
    SELECT mt.rider_id uid, count(*) c FROM mobility_trips mt
    WHERE mt.cancelled_by = mt.rider_id AND mt.accepted_at IS NOT NULL AND mt.cancelled_at > now() - interval '7 days' GROUP BY 1 HAVING count(*) >= 5
  ), cash_unfinished AS (  -- cash rides taken then dropped: often finished off the platform to skip the commission
    SELECT mt.provider_id uid, count(*) c FROM mobility_trips mt
    WHERE mt.payment_mode = 'cash' AND mt.kind = 'car' AND mt.accepted_at > now() - interval '30 days'
      AND ((mt.status = 'cancelled' AND mt.cancelled_by = mt.provider_id) OR (mt.status IN ('accepted','arrived','in_progress') AND mt.accepted_at < now() - interval '6 hours'))
    GROUP BY 1 HAVING count(*) >= 3
  ), gps AS (
    SELECT f.user_id uid, count(*) c FROM mobility_flags f WHERE f.kind = 'gps_jump' AND f.created_at > now() - interval '30 days' GROUP BY 1 HAVING count(*) >= 3
  ), rows AS (
    SELECT unnest(s.users) uid, 'Téléphone de livraison partagé'::text sig, cardinality(s.users)::numeric v, 'Même numéro sur ' || cardinality(s.users) || ' comptes' det FROM shared s
    UNION ALL SELECT c.uid, 'Annulations vendeur', round(c.c * 100.0 / c.t), c.c || ' annulations sur ' || c.t || ' commandes (60 j)' FROM cancels c
    UNION ALL SELECT d.uid, 'Litiges ouverts en série', d.c, d.c || ' litiges en 90 jours' FROM disputers d
    UNION ALL SELECT c.uid, 'Échange de coordonnées', c.c, c.c || ' tentatives en 30 jours' FROM contacts c
    UNION ALL SELECT r.user_id, 'Score de risque élevé', r.score, COALESCE((SELECT string_agg(x->>'signal', ', ') FROM jsonb_array_elements(r.signals) x), '') FROM user_risk_scores r WHERE r.score >= 40
    UNION ALL SELECT pr.r, 'Transport : courses répétées avec le même chauffeur', pr.c::numeric, pr.c || ' courses en 7 jours avec ' || public.first_name_of(pr.p) FROM pairs pr
    UNION ALL SELECT pr.p, 'Transport : courses répétées avec le même client', pr.c::numeric, pr.c || ' courses en 7 jours avec ' || public.first_name_of(pr.r) FROM pairs pr
    UNION ALL SELECT c.uid, 'Transport : annulations chauffeur en série', c.c::numeric, c.c || ' courses annulées en 7 jours' FROM drv_cancel c
    UNION ALL SELECT c.uid, 'Transport : annulations client après acceptation', c.c::numeric, c.c || ' annulations en 7 jours' FROM rider_cancel c
    UNION ALL SELECT c.uid, 'Transport : courses en espèces jamais terminées', c.c::numeric, c.c || ' courses prises puis abandonnées (30 j)' FROM cash_unfinished c
    UNION ALL SELECT g.uid, 'Transport : positions GPS impossibles', g.c::numeric, g.c || ' sauts de position en 30 jours' FROM gps g
  )
  SELECT rw.uid, COALESCE(NULLIF(pr.username, ''), pr.full_name, 'Compte'), rw.sig, rw.v, rw.det
  FROM rows rw LEFT JOIN profiles pr ON pr.user_id = rw.uid ORDER BY rw.v DESC LIMIT 300;
END $$;

-- ============================================================================
-- 8. Statements (sellers, drivers, providers, everyone)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.my_statement(p_from date, p_to date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_from timestamptz; v_to timestamptz; v_bal numeric; v_after numeric; v_in numeric;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF p_from IS NULL OR p_to IS NULL OR p_to < p_from THEN RAISE EXCEPTION 'Période invalide'; END IF;
  IF p_to - p_from > 366 THEN RAISE EXCEPTION 'Un an au maximum par relevé'; END IF;
  v_from := p_from::timestamp AT TIME ZONE 'Africa/Lome'; v_to := (p_to + 1)::timestamp AT TIME ZONE 'Africa/Lome';
  SELECT COALESCE(balance, 0) INTO v_bal FROM wallets WHERE user_id = auth.uid();
  v_bal := COALESCE(v_bal, 0);
  SELECT COALESCE(sum(amount), 0) INTO v_after FROM wallet_transactions WHERE user_id = auth.uid() AND status = 'completed' AND created_at >= v_to;
  SELECT COALESCE(sum(amount), 0) INTO v_in FROM wallet_transactions WHERE user_id = auth.uid() AND status = 'completed' AND created_at >= v_from AND created_at < v_to;
  RETURN jsonb_build_object('from', p_from, 'to', p_to, 'name', public.first_name_of(auth.uid()),
    'closing', v_bal - v_after, 'opening', v_bal - v_after - v_in,
    'totals', (SELECT COALESCE(jsonb_object_agg(cat, jsonb_build_object('amount', s, 'count', n)), '{}'::jsonb) FROM (
      SELECT CASE WHEN type IN ('escrow_release','company_billing','promo_credit') AND amount > 0 THEN 'earnings'
                  WHEN type = 'commission' THEN 'commissions'
                  WHEN type IN ('purchase','group_buy','savings','bill','boost','subscription','company_invoice') THEN 'spending'
                  WHEN type IN ('refund','bill_refund') THEN 'refunds'
                  WHEN type = 'deposit' THEN 'deposits'
                  WHEN type = 'withdrawal' THEN 'withdrawals'
                  WHEN type IN ('referral_bonus','agent_bonus','loyalty_reward') THEN 'bonuses'
                  ELSE 'other' END cat, sum(amount) s, count(*) n
      FROM wallet_transactions WHERE user_id = auth.uid() AND status = 'completed' AND created_at >= v_from AND created_at < v_to GROUP BY 1) x),
    'rows', (SELECT COALESCE(jsonb_agg(jsonb_build_object('date', w.created_at, 'type', w.type, 'label', w.description, 'amount', w.amount,
        'status', w.status, 'reference', w.reference_id) ORDER BY w.created_at), '[]'::jsonb)
      FROM (SELECT * FROM wallet_transactions WHERE user_id = auth.uid() AND created_at >= v_from AND created_at < v_to ORDER BY created_at LIMIT 3000) w));
END $$;
REVOKE ALL ON FUNCTION public.my_statement(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_statement(date, date) TO authenticated;

-- ============================================================================
-- 11. Unified disputes (orders, services, transport) + alert after 48 h
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.dispute_alerts (
  source text NOT NULL CHECK (source IN ('order','transport')),
  ref_id uuid NOT NULL,
  alerted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (source, ref_id)
);
ALTER TABLE public.dispute_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.dispute_alerts FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_disputes_unified()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Réservé aux administrateurs'; END IF;
  RETURN (SELECT COALESCE(jsonb_agg(x ORDER BY (x->>'overdue')::boolean DESC, x->>'opened_at'), '[]'::jsonb) FROM (
    SELECT jsonb_build_object('source', CASE WHEN o.service_id IS NOT NULL THEN 'service' ELSE 'order' END, 'id', d.id, 'ref', '#' || left(d.order_id::text, 8),
      'order_id', d.order_id, 'status', d.status, 'reason', d.reason, 'description', left(d.description, 300), 'amount', o.total_price,
      'opened_by', public.first_name_of(d.opened_by), 'against', public.first_name_of(d.against_user), 'opened_at', d.created_at,
      'age_hours', round(extract(epoch FROM now() - d.created_at) / 3600),
      'overdue', d.created_at < now() - interval '48 hours',
      'events', (SELECT count(*) FROM dispute_events e WHERE e.dispute_id = d.id),
      'last_event', (SELECT max(e.created_at) FROM dispute_events e WHERE e.dispute_id = d.id)) x
    FROM disputes d LEFT JOIN orders o ON o.id = d.order_id WHERE d.status NOT IN ('resolved','closed','rejected')
    UNION ALL
    SELECT jsonb_build_object('source', 'transport', 'id', t.id, 'ref', t.code, 'order_id', NULL, 'status', t.status, 'reason', split_part(t.dispute_reason, ' : ', 1),
      'description', left(t.dispute_reason, 300), 'amount', t.price, 'opened_by', public.first_name_of(t.rider_id), 'against', public.first_name_of(t.provider_id),
      'opened_at', COALESCE(t.disputed_at, t.updated_at), 'age_hours', round(extract(epoch FROM now() - COALESCE(t.disputed_at, t.updated_at)) / 3600),
      'overdue', COALESCE(t.disputed_at, t.updated_at) < now() - interval '48 hours', 'events', 0, 'last_event', NULL, 'deposit_held', t.deposit_held, 'kind', t.kind)
    FROM mobility_trips t WHERE t.status = 'disputed') s);
END $$;
REVOKE ALL ON FUNCTION public.admin_disputes_unified() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_disputes_unified() TO authenticated;

-- Everything a user has in dispute, with its steps.
CREATE OR REPLACE FUNCTION public.my_disputes()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  RETURN (SELECT COALESCE(jsonb_agg(x ORDER BY x->>'opened_at' DESC), '[]'::jsonb) FROM (
    SELECT jsonb_build_object('source', CASE WHEN o.service_id IS NOT NULL THEN 'service' ELSE 'order' END, 'id', d.id, 'ref', '#' || left(d.order_id::text, 8),
      'order_id', d.order_id, 'status', d.status, 'reason', d.reason, 'resolution', d.resolution, 'refund', d.refund_amount, 'opened_at', d.created_at,
      'mine', d.opened_by = auth.uid(),
      'timeline', (SELECT COALESCE(jsonb_agg(jsonb_build_object('at', e.created_at, 'type', e.event_type, 'text', left(e.content, 400),
          'by_me', e.user_id = auth.uid()) ORDER BY e.created_at), '[]'::jsonb) FROM dispute_events e WHERE e.dispute_id = d.id)) x
    FROM disputes d LEFT JOIN orders o ON o.id = d.order_id WHERE auth.uid() IN (d.opened_by, d.against_user)
    UNION ALL
    SELECT jsonb_build_object('source', 'transport', 'id', t.id, 'ref', t.code, 'order_id', NULL,
      'status', CASE WHEN t.status = 'disputed' THEN 'open' ELSE 'resolved' END, 'reason', split_part(t.dispute_reason, ' : ', 1),
      'resolution', t.resolution, 'refund', NULL, 'opened_at', COALESCE(t.disputed_at, t.updated_at), 'mine', t.rider_id = auth.uid(),
      'timeline', jsonb_build_array(jsonb_build_object('at', COALESCE(t.disputed_at, t.updated_at), 'type', 'opened', 'text', t.dispute_reason, 'by_me', NULL))
        || CASE WHEN t.resolution IS NOT NULL THEN jsonb_build_array(jsonb_build_object('at', t.updated_at, 'type', 'resolved', 'text', t.resolution, 'by_me', false)) ELSE '[]'::jsonb END) x
    FROM mobility_trips t WHERE t.dispute_reason IS NOT NULL AND auth.uid() IN (t.rider_id, t.provider_id)) s);
END $$;
REVOKE ALL ON FUNCTION public.my_disputes() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_disputes() TO authenticated;

CREATE OR REPLACE FUNCTION public.alert_stale_disputes()
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int := 0; r record;
BEGIN
  FOR r IN
    SELECT 'order'::text src, d.id rid, '#' || left(d.order_id::text, 8) ref, d.reason FROM disputes d
    WHERE d.status NOT IN ('resolved','closed','rejected') AND d.created_at < now() - interval '48 hours'
      AND NOT EXISTS (SELECT 1 FROM dispute_alerts a WHERE a.source = 'order' AND a.ref_id = d.id)
    UNION ALL
    SELECT 'transport', t.id, t.code, split_part(t.dispute_reason, ' : ', 1) FROM mobility_trips t
    WHERE t.status = 'disputed' AND COALESCE(t.disputed_at, t.updated_at) < now() - interval '48 hours'
      AND NOT EXISTS (SELECT 1 FROM dispute_alerts a WHERE a.source = 'transport' AND a.ref_id = t.id)
    LIMIT 200
  LOOP
    INSERT INTO dispute_alerts (source, ref_id) VALUES (r.src, r.rid) ON CONFLICT DO NOTHING;
    INSERT INTO notifications (user_id, type, title, message, data)
    SELECT ur.user_id, 'admin_alert', '⏰ Litige sans décision depuis 48 h', CASE WHEN r.src = 'transport' THEN 'Transport ' ELSE 'Commande ' END || r.ref || ' : ' || left(COALESCE(r.reason, ''), 120),
      jsonb_build_object('source', r.src, 'id', r.rid, 'link', '/admin?section=litiges')
    FROM user_roles ur WHERE ur.role = 'admin' LIMIT 20;
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.alert_stale_disputes() FROM PUBLIC, anon, authenticated;

DO $cron$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('miyashi-company-invoices') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'miyashi-company-invoices');
    PERFORM cron.schedule('miyashi-company-invoices', '23 4 * * *', 'SELECT public.close_company_invoices()');
    PERFORM cron.unschedule('miyashi-stale-disputes') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'miyashi-stale-disputes');
    PERFORM cron.schedule('miyashi-stale-disputes', '41 * * * *', 'SELECT public.alert_stale_disputes()');
  END IF;
END $cron$;
