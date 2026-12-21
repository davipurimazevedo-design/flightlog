import { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react'
import { supabase, AUTH_ENABLED } from '../lib/supabase'
import { getMe } from '../api'
import { invalidateCache, configurarPersistencia, limparPersistencia } from '../hooks/useCachedQuery'

const AuthContext = createContext(null)

export function useAuth() {
  return useContext(AuthContext)
}

/*
 * Modo local (desktop/dev): liga o cache em disco ANTES do primeiro render.
 *
 * Com auth ligada da para fazer isso num efeito, porque o ProtectedRoute
 * segura as telas num splash ate a sessao resolver. Sem auth nao ha o que
 * esperar: as telas renderizam de cara, e efeito de pai roda DEPOIS de efeito
 * de filho -- a reidratacao chegaria tarde e o app abriria vazio sem conexao,
 * mesmo com tudo guardado. Foi o que aconteceu no teste.
 *
 * Usuario unico, entao escopo fixo: nao ha de quem separar.
 */
if (!AUTH_ENABLED) configurarPersistencia('local')

/*
 * Quanto esperar getSession() antes de desconfiar, e quantas vezes tentar.
 *
 * getSession() costuma ler do localStorage e voltar na hora, mas quando o
 * token está vencido ela sai para a rede para renovar -- e aí pode ficar
 * pendurada sem nunca rejeitar. Era esse o "login fica carregando e só entra
 * depois do F5": a promessa não voltava, `loading` nunca virava false e a
 * splash ficava para sempre. O F5 "resolvia" porque recomeçava a consulta.
 */
const ESPERA_DA_SESSAO = 8000
const TENTATIVAS_DE_SESSAO = 2

function comPrazo(promessa, ms) {
  return Promise.race([
    promessa,
    new Promise((_, rejeitar) =>
      setTimeout(() => rejeitar(new Error('tempo esgotado')), ms)),
  ])
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)   // { id, email, role, status, full_name }
  const [loading, setLoading] = useState(AUTH_ENABLED)
  const [profileError, setProfileError] = useState(false)  // getMe() falhou (backend dormindo, rede, CORS)
  const [sessionError, setSessionError] = useState(false)  // getSession() não respondeu nem na segunda tentativa
  const [tentativaDeSessao, setTentativaDeSessao] = useState(0)  // muda → o efeito refaz a consulta

  // Qual usuário o cache de dados está servindo no momento.
  const usuarioIdRef = useRef(null)

  // Busca o perfil (role/status) do backend depois que há sessão.
  // Marca profileError no fracasso para o portão de acesso poder oferecer "Tentar
  // novamente" em vez de ficar preso na splash para sempre.
  const refreshProfile = useCallback(async () => {
    try {
      setProfile(await getMe())
      setProfileError(false)
    } catch {
      setProfile(null)
      setProfileError(true)
    }
  }, [])

  useEffect(() => {
    if (!AUTH_ENABLED) return

    // Sessão inicial, com prazo. Nunca fica pendurada: ou resolve, ou tenta de
    // novo, ou cai num erro com botão de tentar -- jamais numa splash eterna.
    let cancelado = false
    ;(async () => {
      for (let tentativa = 1; tentativa <= TENTATIVAS_DE_SESSAO; tentativa++) {
        try {
          const { data } = await comPrazo(supabase.auth.getSession(), ESPERA_DA_SESSAO)
          if (cancelado) return
          usuarioIdRef.current = data.session?.user?.id ?? null
          // Liga o cache em disco e reidrata o que ficou da visita anterior: é
          // o que faz o app abrir preenchido, inclusive sem conexão.
          configurarPersistencia(usuarioIdRef.current)
          setSession(data.session)
          setSessionError(false)
          if (data.session) await refreshProfile()
          if (!cancelado) setLoading(false)
          return
        } catch {
          // Primeira falha: tenta de novo em silêncio, que costuma bastar.
          if (tentativa === TENTATIVAS_DE_SESSAO && !cancelado) {
            setSessionError(true)
            setLoading(false)
          }
        }
      }
    })()

    // Reage a login/logout/refresh de token
    const { data: sub } = supabase.auth.onAuthStateChange(async (_event, newSession) => {
      // Mudou de usuário (ou saiu) sem passar pelo botão de logout — sessão
      // expirada, login em outra aba: o cache do anterior não pode sobreviver.
      // A comparação vai numa ref, e não dentro do setState: em StrictMode o
      // updater roda duas vezes, e limpar cache é efeito colateral.
      const novoId = newSession?.user?.id ?? null
      if (usuarioIdRef.current !== novoId) {
        invalidateCache()
        // Troca de usuário: o escopo em disco do anterior some inteiro antes de
        // o novo começar a gravar o dele.
        limparPersistencia()
        usuarioIdRef.current = novoId
        configurarPersistencia(novoId)
      }
      setSession(newSession)
      if (newSession) await refreshProfile()
      else setProfile(null)
    })

    return () => {
      cancelado = true
      sub.subscription.unsubscribe()
    }
  }, [refreshProfile, tentativaDeSessao])

  // ── Ações expostas ──────────────────────────────────────────────────────────
  const login = (email, password) =>
    supabase.auth.signInWithPassword({ email, password })

  const signup = (email, password, fullName) =>
    supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName } },  // vira user_metadata.full_name no JWT
    })

  // Esvazia o cache de dados ANTES de encerrar a sessão. Sem isso, outro piloto
  // que entrasse no mesmo navegador veria voos e estatísticas de quem saiu, até
  // a revalidação chegar — vazamento entre contas, por mais curto que fosse.
  const logout = () => {
    invalidateCache()
    limparPersistencia()
    usuarioIdRef.current = null
    return supabase.auth.signOut()
  }

  const resetPassword = (email) =>
    supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    })

  const updatePassword = (newPassword) =>
    supabase.auth.updateUser({ password: newPassword })

  const value = {
    authEnabled: AUTH_ENABLED,
    session,
    user: session?.user ?? null,
    profile,
    loading,
    profileError,
    sessionError,
    refreshProfile,
    // Refaz a consulta de sessão do zero, para o botão "Tentar novamente".
    recarregarSessao: () => {
      setSessionError(false)
      setLoading(true)
      setTentativaDeSessao(n => n + 1)
    },
    login,
    signup,
    logout,
    resetPassword,
    updatePassword,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
