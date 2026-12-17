-- =============================================================================
-- 001_enable_rls.sql — Ativa Row Level Security nas tabelas do FlightLog
-- =============================================================================
-- Alerta do Supabase Advisors (desde 12/12/2026): tabelas no schema `public`
-- sem RLS. Como o Supabase concede privilegios aos papeis `anon` e
-- `authenticated` nas tabelas de `public`, o PostgREST
-- (https://<projeto>.supabase.co/rest/v1/flights) responde a qualquer pessoa
-- que tenha a anon key — e a anon key e publica, esta no bundle do frontend.
-- Sem RLS isso significa leitura E escrita de todos os voos de todos os
-- usuarios por qualquer visitante.
--
-- POR QUE ISSO NAO QUEBRA O APP:
-- O frontend NUNCA consulta tabelas via supabase-js (confira:
-- `grep -rn "supabase\.from" frontend/src/` nao retorna nada). Ele usa o
-- Supabase apenas para autenticacao. Todo dado passa pela API FastAPI, que
-- fala com o Postgres direto pela DATABASE_URL, com o mesmo papel que criou as
-- tabelas (`Base.metadata.create_all`, backend/main.py:36). No Postgres, o DONO
-- da tabela IGNORA RLS — a menos que se use FORCE ROW LEVEL SECURITY, que esta
-- migration deliberadamente NAO usa.
--
-- CONFIRA ANTES DE APLICAR (no SQL Editor do Supabase):
--     SELECT tablename, tableowner FROM pg_tables
--      WHERE schemaname = 'public'
--        AND tablename IN ('profiles','aircraft','flights','airports');
-- O `tableowner` precisa ser o mesmo papel da DATABASE_URL do Render
-- (normalmente `postgres`). Se for OUTRO papel, PARE: o backend passaria a ser
-- filtrado pelas policies e a API quebraria. Nesse caso me avise.
-- =============================================================================

BEGIN;

-- ── 1. Liga o RLS ────────────────────────────────────────────────────────────
-- A partir daqui, para papeis que NAO sao donos da tabela, vale a regra
-- "negado por padrao": sem policy que permita, nada passa.
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.aircraft ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.flights  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.airports ENABLE ROW LEVEL SECURITY;

-- ── 2. profiles — cada um enxerga e edita so o proprio perfil ────────────────
-- profiles.id E o auth.users.id do Supabase (models.py:12), guardado como texto,
-- por isso o cast. `(SELECT auth.uid())` em vez de `auth.uid()` puro e a forma
-- recomendada pelo Supabase: o planner avalia uma vez so, em vez de por linha.
--
-- Nao ha policy de INSERT nem de DELETE: criar e apagar perfil e trabalho do
-- backend (auth.py e purge_account), que passa por fora do RLS.
CREATE POLICY profiles_select_own ON public.profiles
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid())::text = id);

CREATE POLICY profiles_update_own ON public.profiles
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid())::text = id)
  WITH CHECK ((SELECT auth.uid())::text = id);

-- ── 3. aircraft — escopo pelo dono ──────────────────────────────────────────
-- USING filtra o que ja esta na tabela (SELECT/UPDATE/DELETE);
-- WITH CHECK valida o que entra (INSERT/UPDATE), impedindo que alguem grave uma
-- linha com owner_id de outra pessoa.
CREATE POLICY aircraft_select_own ON public.aircraft
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid())::text = owner_id);

CREATE POLICY aircraft_insert_own ON public.aircraft
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid())::text = owner_id);

CREATE POLICY aircraft_update_own ON public.aircraft
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid())::text = owner_id)
  WITH CHECK ((SELECT auth.uid())::text = owner_id);

CREATE POLICY aircraft_delete_own ON public.aircraft
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid())::text = owner_id);

-- ── 4. flights — escopo pelo dono ───────────────────────────────────────────
CREATE POLICY flights_select_own ON public.flights
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid())::text = owner_id);

CREATE POLICY flights_insert_own ON public.flights
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid())::text = owner_id);

CREATE POLICY flights_update_own ON public.flights
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid())::text = owner_id)
  WITH CHECK ((SELECT auth.uid())::text = owner_id);

CREATE POLICY flights_delete_own ON public.flights
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid())::text = owner_id);

-- ── 5. airports — catalogo compartilhado, leitura para logados ──────────────
-- airports NAO tem owner_id (models.py:40): e dado de referencia publico do
-- DECEA/AISWEB, igual para todo mundo. Por isso a unica tabela com leitura
-- ampla. Escrita fica so com o backend (sync_airports.py), que passa por fora
-- do RLS — nao ha policy de INSERT/UPDATE/DELETE aqui de proposito.
CREATE POLICY airports_select_authenticated ON public.airports
  FOR SELECT TO authenticated
  USING (true);

-- ── 6. Defesa em profundidade: tira os privilegios do papel anonimo ─────────
-- O RLS acima ja barra o `anon` (nenhuma policy concede nada a ele). Isto e um
-- segundo cadeado, caso alguem no futuro crie uma policy com `TO public` sem
-- perceber que `public` inclui o `anon`.
-- Nada usa `anon` para dados: o frontend so o usa para login.
REVOKE ALL ON public.profiles FROM anon;
REVOKE ALL ON public.aircraft FROM anon;
REVOKE ALL ON public.flights  FROM anon;
REVOKE ALL ON public.airports FROM anon;

COMMIT;

-- ── Verificacao pos-aplicacao ───────────────────────────────────────────────
-- 1) RLS ligado nas 4 tabelas (rowsecurity = true, forcerowsecurity = false):
--     SELECT relname, relrowsecurity, relforcerowsecurity
--       FROM pg_class
--      WHERE relname IN ('profiles','aircraft','flights','airports');
--
-- 2) Policies criadas (esperado: 11 linhas):
--     SELECT tablename, policyname, cmd, roles FROM pg_policies
--      WHERE schemaname = 'public' ORDER BY tablename, policyname;
--
-- 3) O buraco fechou de fato (rode no terminal, trocando o projeto e a chave):
--     curl -s "https://<projeto>.supabase.co/rest/v1/flights?select=id&limit=1" \
--       -H "apikey: <anon key>"
--    Antes: devolvia voos. Depois: lista vazia ou erro de permissao.
--
-- 4) A API continua funcionando:
--     curl -s -o /dev/null -w "%{http_code}\n" \
--       https://flightlog-api-owav.onrender.com/health
