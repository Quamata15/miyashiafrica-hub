-- Lot 16 · the disclosure programme already exists (vulnerability_reports / report_vulnerability):
-- remove the duplicate objects created by the first run of 20261219120000.
DROP FUNCTION IF EXISTS public.submit_vuln_report(text, text, text, text);
DROP FUNCTION IF EXISTS public.admin_vuln_reports();
DROP FUNCTION IF EXISTS public.admin_vuln_update(uuid, text, text);
DROP TABLE IF EXISTS public.vuln_reports;
