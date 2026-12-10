-- Staff roles with limited admin access (support, moderation, finance). Added alone: new enum values
-- cannot be used in the transaction that creates them.
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'support';
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'moderator';
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'finance';
