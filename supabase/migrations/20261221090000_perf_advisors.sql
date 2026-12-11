-- Lot 17 item 9: performance advisors.
-- 1) RLS policies read auth.uid() once per query instead of once per row (auth_rls_initplan). Same rules, same roles.
ALTER POLICY "own freezes" ON public.wallet_freezes USING (user_id = (SELECT auth.uid()));
ALTER POLICY "own vault" ON public.wallet_vault USING (user_id = (SELECT auth.uid()));
ALTER POLICY "live read" ON public.live_sessions USING ((NOT cancelled) OR (seller_id = (SELECT auth.uid())));
ALTER POLICY "own claims" ON public.challenge_claims USING (user_id = (SELECT auth.uid()));
ALTER POLICY "own progress" ON public.academy_progress USING (user_id = (SELECT auth.uid()));
ALTER POLICY "own subs" ON public.product_subscriptions USING (buyer_id = (SELECT auth.uid()));
ALTER POLICY "own warehouses" ON public.warehouses USING (owner_id = (SELECT auth.uid())) WITH CHECK (owner_id = (SELECT auth.uid()));
ALTER POLICY "own warehouse stock" ON public.warehouse_stock
  USING (EXISTS (SELECT 1 FROM public.warehouses w WHERE w.id = warehouse_stock.warehouse_id AND w.owner_id = (SELECT auth.uid())))
  WITH CHECK (EXISTS (SELECT 1 FROM public.warehouses w WHERE w.id = warehouse_stock.warehouse_id AND w.owner_id = (SELECT auth.uid()))
    AND EXISTS (SELECT 1 FROM public.products p WHERE p.id = warehouse_stock.product_id AND p.seller_id = (SELECT auth.uid())));
ALTER POLICY "parties read returns" ON public.return_requests USING (buyer_id = (SELECT auth.uid()) OR seller_id = (SELECT auth.uid()) OR public.is_admin());

-- 2) Covering indexes for foreign keys (deletes of a user or a product no longer scan these tables).
CREATE INDEX IF NOT EXISTS re_agency_invites_used_by_idx ON public.re_agency_invites (used_by);
CREATE INDEX IF NOT EXISTS re_deals_application_id_idx ON public.re_deals (application_id);
CREATE INDEX IF NOT EXISTS re_deals_agency_id_idx ON public.re_deals (agency_id);
CREATE INDEX IF NOT EXISTS re_rent_payments_paid_by_idx ON public.re_rent_payments (paid_by);
CREATE INDEX IF NOT EXISTS re_inspections_made_by_idx ON public.re_inspections (made_by);
CREATE INDEX IF NOT EXISTS admin_approvals_requested_by_idx ON public.admin_approvals (requested_by);
CREATE INDEX IF NOT EXISTS admin_approvals_decided_by_idx ON public.admin_approvals (decided_by);
CREATE INDEX IF NOT EXISTS vulnerability_reports_reporter_idx ON public.vulnerability_reports (reporter);
CREATE INDEX IF NOT EXISTS status_incidents_created_by_idx ON public.status_incidents (created_by);
CREATE INDEX IF NOT EXISTS ui_translations_updated_by_idx ON public.ui_translations (updated_by);
CREATE INDEX IF NOT EXISTS live_sessions_seller_id_idx ON public.live_sessions (seller_id);
CREATE INDEX IF NOT EXISTS product_subscriptions_buyer_id_idx ON public.product_subscriptions (buyer_id);
CREATE INDEX IF NOT EXISTS product_subscriptions_product_id_idx ON public.product_subscriptions (product_id);
CREATE INDEX IF NOT EXISTS warehouse_stock_product_id_idx ON public.warehouse_stock (product_id);
CREATE INDEX IF NOT EXISTS parcels_paid_by_idx ON public.parcels (paid_by);
CREATE INDEX IF NOT EXISTS mobility_agency_invites_created_by_idx ON public.mobility_agency_invites (created_by);
CREATE INDEX IF NOT EXISTS mobility_agency_invites_used_by_idx ON public.mobility_agency_invites (used_by);
CREATE INDEX IF NOT EXISTS mobility_inspections_made_by_idx ON public.mobility_inspections (made_by);
CREATE INDEX IF NOT EXISTS food_specials_place_id_idx ON public.food_specials (place_id, day);
CREATE INDEX IF NOT EXISTS food_specials_item_id_idx ON public.food_specials (item_id);
