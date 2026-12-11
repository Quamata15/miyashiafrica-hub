-- Lot 17 item 12: FedaPay sandbox preparation. Each transaction remembers the environment it was created in,
-- so a test (sandbox) payment can never be confirmed once the platform runs on a live key, and the other way round.
ALTER TABLE public.fedapay_transactions ADD COLUMN IF NOT EXISTS env text NOT NULL DEFAULT 'sandbox' CHECK (env IN ('sandbox', 'live'));
