-- Audit point 26: the verified backup export runs every night instead of once a week
-- (the function keeps the 8 most recent files, so 8 days of history).
SELECT cron.alter_job((SELECT jobid FROM cron.job WHERE jobname = 'miyashi-backup'), schedule := '13 1 * * *');
