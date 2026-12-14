-- Lock the database down to the server only.
--
-- Problem: almost every table had a policy like
--     CREATE POLICY "Service role full access" ON t FOR ALL USING (true);
-- with no "TO service_role". Despite the name, that grants the access to
-- EVERY role, including `anon` — the public key that ships in the browser
-- bundle (NEXT_PUBLIC_SUPABASE_ANON_KEY). Anyone holding that key could read
-- and write these tables directly through the Supabase REST API, bypassing
-- every check in the app's /api routes.
--
-- The app never talks to Supabase from the browser: all access goes through
-- server routes using SUPABASE_SERVICE_ROLE_KEY, and the service role bypasses
-- RLS. So the correct state is: RLS on everywhere, no policies at all, and no
-- table/function privileges for `anon` or `authenticated`.
--
-- Safe to run more than once.

BEGIN;

DO $$
DECLARE
    r record;
BEGIN
    -- 1. Drop every policy on every table in the public schema.
    FOR r IN
        SELECT schemaname, tablename, policyname
        FROM pg_policies
        WHERE schemaname = 'public'
    LOOP
        EXECUTE format('DROP POLICY %I ON %I.%I', r.policyname, r.schemaname, r.tablename);
    END LOOP;

    -- 2. Turn RLS on for every table (some, e.g. customer_kyc, never had it).
    --    With RLS on and no policies, anon/authenticated can see and change nothing.
    FOR r IN
        SELECT tablename FROM pg_tables WHERE schemaname = 'public'
    LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', r.tablename);
    END LOOP;
END $$;

-- 3. Belt and braces: remove the underlying privileges too, so a policy added
--    by mistake later does not silently reopen a table.
REVOKE ALL ON ALL TABLES    IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;

-- 4. Same for anything created from now on.
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES    FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;

COMMIT;

-- Check: both queries should return zero rows.
--   SELECT tablename, policyname FROM pg_policies WHERE schemaname = 'public';
--   SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND NOT rowsecurity;
