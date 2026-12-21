import { lazy, Suspense } from 'react'
import { Routes, Route, Link, useLocation } from 'react-router-dom'
import Sidebar from './components/Sidebar'
import OfflineBanner from './components/OfflineBanner'
import Marca from './components/Marca'
import {
  MapViewSkeleton, StatisticsPageSkeleton, FlightDetailSkeleton, AdminSkeleton,
} from './components/Skeleton'
import Dashboard from './pages/Dashboard'
import Logbook from './pages/Logbook'
import Aircraft from './pages/Aircraft'
import FlightForm from './pages/FlightForm'
import Settings from './pages/Settings'
import Login from './pages/Login'
import Signup from './pages/Signup'
import ForgotPassword from './pages/ForgotPassword'
import ResetPassword from './pages/ResetPassword'
import Privacy from './pages/Privacy'
import Terms from './pages/Terms'
import ErrorBoundary from './components/ErrorBoundary'
import BottomNav from './components/BottomNav'
import PendingReviewModal from './components/PendingReviewModal'
import { Protected, RequireAdmin } from './components/ProtectedRoute'
import { useDocumentTitle } from './hooks/useDocumentTitle'
import { useAuth } from './context/AuthContext'
import { usePendingFlights } from './hooks/usePendingFlights'
import { useToast } from './components/Toast'
import { markReviewed } from './api'
import { useCachedQuery } from './hooks/useCachedQuery'
import { getAircraft } from './api'

// Páginas pesadas em chunks separados (lazy): MapView e FlightDetail puxam o
// maplibre-gl (~300KB), Statistics puxa o recharts (~180KB). Assim o bundle
// inicial fica leve e essas libs só baixam quando a página é visitada.
const MapView = lazy(() => import('./pages/MapView'))
const FlightDetail = lazy(() => import('./pages/FlightDetail'))
const Statistics = lazy(() => import('./pages/Statistics'))
const Admin = lazy(() => import('./pages/Admin'))

/*
 * Cada rota pesada espera com o esqueleto DELA, não com um spinner anônimo.
 *
 * Havia um <Suspense> só, em volta de todas as rotas, com uma bolinha girando.
 * O resultado eram dois estágios de espera: a bolinha enquanto o chunk
 * baixava e, logo depois, o esqueleto nomeado da tela. Dois carregamentos
 * seguidos para a mesma navegação, e o primeiro sem dizer o que vinha.
 *
 * Com um <Suspense> por rota, a espera é uma só e já tem a forma da tela.
 */


// Layout principal do app (sidebar + páginas), já autenticado.
function AppShell() {
  const { pending, dismiss, dismissAll } = usePendingFlights()
  const toast = useToast()

  // O mapa é a única tela que ocupa tudo: nada de cabeçalho acima dele.
  const ehMapa = useLocation().pathname === '/map'

  /*
   * Aeronaves carregadas assim que o app abre.
   *
   * O seletor do formulário de voo nascia desabilitado com "Carregando
   * aeronaves…", e quem vem registrar um voo quer digitar, não esperar. A
   * lista é pequena e muda raramente, então buscá-la uma vez no início sai
   * praticamente de graça.
   *
   * A chave é a mesma que o formulário e o filtro do Logbook usam, então o
   * cache compartilhado entrega a resposta pronta nos três lugares.
   */
  useCachedQuery('aircraft', getAircraft)

  const handleConfirm = async (id) => {
    try {
      await markReviewed(id)
      dismiss(id)
    } catch {
      // NÃO remove da lista: a confirmação não foi salva no servidor.
      toast('Não consegui confirmar o voo. Tente novamente.', 'error')
    }
  }

  return (
    <div className="flex h-screen overflow-hidden">
      <Sidebar />
      {/* A faixa fica dentro do <main> e acima do conteudo: no celular a
          sidebar vira barra inferior, entao aqui ela e vista em qualquer
          largura, sem empurrar a navegacao. */}
      {/*
          `flex flex-col` aqui para que uma tela que precisa ocupar a altura
          toda (o Mapa) possa pedir `flex-1` e receber exatamente o que sobra,
          sem ter de descontar na mão o cabeçalho da marca e a barra inferior.
          Para as demais telas nada muda: item de flex com altura automática se
          comporta como bloco.
        */}
        <main className="flex-1 overflow-y-auto pb-20 md:pb-0 flex flex-col">
        <OfflineBanner />
        {/*
          Cabeçalho da marca no celular. No desktop ela já está na sidebar;
          abaixo de 768px a sidebar some e, até aqui, a marca sumia junto — o
          app abria sem dizer que app era. O mockup aprovado a traz no topo das
          três telas, e é um link para o início.
        */}
        {/*
          No mapa a marca não aparece: aquela tela é o mapa inteiro, e a
          própria camada flutuante já diz onde a pessoa está. Qualquer coisa
          aqui em cima empurraria o mapa para baixo de novo.
        */}
        <Link
          to="/"
          className={`${ehMapa ? 'hidden' : 'md:hidden flex'} px-4 pt-5 pb-1 w-fit`}
          aria-label="Ir para o início"
        >
          <Marca tamanho="pequeno" comIcone={false} />
        </Link>
        <ErrorBoundary>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/logbook" element={<Logbook />} />
            <Route path="/aircraft" element={<Aircraft />} />
            <Route path="/new-flight" element={<FlightForm />} />
            <Route path="/edit-flight/:id" element={<FlightForm />} />
            <Route path="/settings" element={<Settings />} />

            {/* As quatro rotas em chunk separado, cada uma com seu esqueleto. */}
            <Route path="/map" element={
              <Suspense fallback={<MapViewSkeleton />}><MapView /></Suspense>} />
            <Route path="/statistics" element={
              <Suspense fallback={<StatisticsPageSkeleton />}><Statistics /></Suspense>} />
            <Route path="/flight/:id" element={
              <Suspense fallback={<FlightDetailSkeleton />}><FlightDetail /></Suspense>} />
            <Route path="/admin" element={
              <RequireAdmin>
                <Suspense fallback={<AdminSkeleton />}><Admin /></Suspense>
              </RequireAdmin>} />
          </Routes>
        </ErrorBoundary>
      </main>

      <BottomNav />

      <PendingReviewModal
        flights={pending}
        onConfirm={handleConfirm}
        onDismiss={dismiss}
        onDismissAll={dismissAll}
      />
    </div>
  )
}

export default function App() {
  const { authEnabled, session } = useAuth()

  // Um único ponto cuidando do título da aba: fica fora das telas, então
  // nenhuma pode esquecer de setar o seu. A raiz é a exceção: ela mostra o
  // Dashboard para quem entrou e a landing para o visitante.
  const naRaiz = !authEnabled || session ? 'Dashboard' : null
  useDocumentTitle({ naRaiz })

  return (
    <Routes>
      {/* Rotas públicas de autenticação */}
      <Route path="/login" element={<Login />} />
      <Route path="/signup" element={<Signup />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />

      {/* Páginas legais — públicas (linkadas no cadastro e nas Configurações) */}
      <Route path="/privacidade" element={<Privacy />} />
      <Route path="/termos" element={<Terms />} />

      {/* Todo o resto exige sessão + conta ativa (ou libera, se auth desligada) */}
      <Route path="/*" element={<Protected><AppShell /></Protected>} />
    </Routes>
  )
}
