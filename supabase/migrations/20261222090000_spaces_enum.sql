-- Three new professional spaces: drivers (taxi, zem, rental), restaurants and real-estate management.
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'chauffeur';
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'restaurateur';
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'immobilier';
