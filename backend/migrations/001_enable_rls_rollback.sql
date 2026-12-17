-- =============================================================================
-- 001_enable_rls_rollback.sql — desfaz a 001
-- =============================================================================
-- Use SOMENTE se algo quebrar depois de aplicar a 001. Atencao: rodar isto
-- reabre a exposicao via PostgREST descrita na 001 — o alerta do Advisors volta.
-- Prefira investigar antes: o motivo quase certo de quebra seria o dono das
-- tabelas ser diferente do papel da DATABASE_URL (veja a checagem na 001).
-- =============================================================================

BEGIN;

DROP POLICY IF EXISTS profiles_select_own  ON public.profiles;
DROP POLICY IF EXISTS profiles_update_own  ON public.profiles;

DROP POLICY IF EXISTS aircraft_select_own  ON public.aircraft;
DROP POLICY IF EXISTS aircraft_insert_own  ON public.aircraft;
DROP POLICY IF EXISTS aircraft_update_own  ON public.aircraft;
DROP POLICY IF EXISTS aircraft_delete_own  ON public.aircraft;

DROP POLICY IF EXISTS flights_select_own   ON public.flights;
DROP POLICY IF EXISTS flights_insert_own   ON public.flights;
DROP POLICY IF EXISTS flights_update_own   ON public.flights;
DROP POLICY IF EXISTS flights_delete_own   ON public.flights;

DROP POLICY IF EXISTS airports_select_authenticated ON public.airports;

ALTER TABLE public.profiles DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.aircraft DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.flights  DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.airports DISABLE ROW LEVEL SECURITY;

-- Devolve os privilegios que a 001 revogou do papel anonimo.
GRANT ALL ON public.profiles TO anon;
GRANT ALL ON public.aircraft TO anon;
GRANT ALL ON public.flights  TO anon;
GRANT ALL ON public.airports TO anon;

COMMIT;
