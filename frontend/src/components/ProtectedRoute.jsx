import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import Landing from '../pages/Landing'
import PendingApproval from '../pages/PendingApproval'
import SplashScreen from './SplashScreen'
import ProfileLoadError from './ProfileLoadError'

/**
 * Portão de acesso ao app. Sem auth (desktop/dev) libera direto.
 * Visitante sem sessão na RAIZ vê a landing pública; em qualquer outra rota vai
 * para o login. A decisão mora aqui porque é aqui que já se sabe se há sessão --
 * uma rota separada para '/' teria de duplicar a espera pela sessão e o
 * tratamento de perfil, e as duas cópias sairiam de sincronia.
 * Com auth: exige sessão + conta ativa; senão manda pro login ou tela de espera.
 * Enquanto sessão/perfil carregam (inclui o cold start do backend), mostra a splash.
 * Se há sessão mas o perfil falhou ao carregar, oferece "Tentar novamente" em vez
 * de ficar preso na splash para sempre.
 */
export function Protected({ children }) {
  const {
    authEnabled, loading, session, profile,
    profileError, refreshProfile, sessionError, recarregarSessao,
  } = useAuth()
  const { pathname } = useLocation()

  if (!authEnabled) return children
  // A consulta de sessão não respondeu nem na segunda tentativa. Antes disso
  // acabava numa splash sem fim; agora tem nome e um botão.
  if (sessionError) {
    return (
      <ProfileLoadError
        onRetry={recarregarSessao}
        titulo="Não consegui verificar seu acesso"
        texto="A conexão não respondeu a tempo. Tente de novo em alguns segundos."
      />
    )
  }
  if (loading) return <SplashScreen />
  if (!session) {
    if (pathname === '/') return <Landing />
    return <Navigate to="/login" replace />
  }
  if (!profile) {
    if (profileError) return <ProfileLoadError onRetry={refreshProfile} />
    return <SplashScreen />
  }
  if (profile.status !== 'active') return <PendingApproval status={profile.status} />
  return children
}

/** Envolve rotas só-admin. */
export function RequireAdmin({ children }) {
  const { authEnabled, profile } = useAuth()
  if (!authEnabled) return children              // dev/desktop: sem restrição
  if (profile?.role !== 'admin') return <Navigate to="/" replace />
  return children
}
