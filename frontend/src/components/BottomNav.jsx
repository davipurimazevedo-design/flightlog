import { useState } from 'react'
import { Link, NavLink, useNavigate, useLocation } from 'react-router-dom'
import { estaAtivo } from '../lib/navegacao'
import {
  Plus, Map, Plane, BarChart2, Settings, ShieldCheck, LogOut, X,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'

/**
 * Navegação mobile: barra inferior + menu "Mais". Escondida no desktop (md+).
 *
 * O mockup aprovado traz a barra SÓ COM TEXTO, com um botão circular azul
 * elevado no meio. Segui o mockup: os rótulos são curtos, o alvo fica maior
 * sem o ícone ocupando metade da altura, e o único elemento com forma própria
 * — o "+" — vira o ponto de entrada óbvio da ação mais frequente.
 *
 * O Mapa subiu para a barra e as Estatísticas desceram para o "Mais", como o
 * mockup pede: mapa se consulta em voo, estatística se lê sentado.
 */

// Dois de cada lado do "+" central.
const esquerda = [
  { to: '/', label: 'Início', end: true },
  { to: '/logbook', label: 'Logbook' },
]
const direita = [
  { to: '/map', label: 'Mapa' },
]

const maisLinks = [
  { to: '/statistics', label: 'Estatísticas', icon: BarChart2 },
  { to: '/aircraft', label: 'Aeronaves', icon: Plane },
  { to: '/map', label: 'Mapa de Rotas', icon: Map },
  { to: '/settings', label: 'Configurações', icon: Settings },
]

// Sem transição, pela mesma razão da barra lateral: o realce de navegação
// precisa estar certo no primeiro quadro, e uma animação que roda na thread
// principal congela no meio enquanto o chunk da rota baixa.
const abaClass = (ativo) =>
  `flex items-center justify-center flex-1 px-1 text-[13px]
   ${ativo ? 'text-white font-semibold' : 'text-muted-dim font-medium hover:text-slate-300'}`

const linkDoMenu =
  'flex items-center gap-3 px-3 py-3 rounded-lg text-sm text-slate-300 hover:bg-white/5 transition-colors'

/*
 * As telas que NÃO são abas da barra. Estando numa delas, "Mais" fica marcado
 * como ativo — antes a barra ficava sem nenhum item aceso em Estatísticas,
 * Aeronaves, Configurações, Admin, detalhe do voo e Novo Voo, e a navegação
 * parava de dizer onde se está.
 *
 * É a lista das abas (invertida), não uma lista de telas: tela nova entra
 * sozinha no "Mais" sem ninguém precisar lembrar de cadastrá-la aqui.
 */
const ABAS = ['/', '/logbook', '/map']

const ehAba = pathname => ABAS.some(rota => estaAtivo(rota, pathname))

export default function BottomNav() {
  const [maisAberto, setMaisAberto] = useState(false)
  const { authEnabled, profile, logout } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const isAdmin = profile?.role === 'admin'
  const fechar = () => setMaisAberto(false)

  // "Novo voo" tem o botão "+" próprio, então não deixa o "Mais" aceso.
  const maisAtivo = !ehAba(pathname) && pathname !== '/new-flight'

  const sair = async () => {
    fechar()
    await logout()
    navigate('/login')
  }

  return (
    <>
      <nav
        aria-label="Navegação principal"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 flex items-stretch h-14
                   bg-surface/95 backdrop-blur border-t border-white/10
                   pb-[env(safe-area-inset-bottom)]"
      >
        {/*
          `Link` com regra própria, não `NavLink`.

          O NavLink calcula o próprio ativo e não sabe que /flight/123
          pertence ao Logbook: o detalhe do voo acendia "Logbook" na barra
          lateral e "Mais" aqui embaixo, e as duas navegações discordavam
          sobre onde a pessoa estava. Agora as duas leem `estaAtivo`.
        */}
        {esquerda.map(({ to, label }) => {
          const ativo = estaAtivo(to, pathname)
          return (
            <Link key={to} to={to} className={abaClass(ativo)} aria-current={ativo ? 'page' : undefined}>
              {label}
            </Link>
          )
        })}

        {/*
          O "+" é mais alto que a barra e por isso precisa de um vão próprio:
          sem este espaçador ele cobriria o rótulo do vizinho.
        */}
        <div className="w-16 shrink-0" aria-hidden="true" />

        {direita.map(({ to, label }) => {
          const ativo = estaAtivo(to, pathname)
          return (
            <Link key={to} to={to} className={abaClass(ativo)} aria-current={ativo ? 'page' : undefined}>
              {label}
            </Link>
          )
        })}

        <button
          onClick={() => setMaisAberto(true)}
          aria-expanded={maisAberto}
          aria-current={maisAtivo ? 'page' : undefined}
          className={`flex items-center justify-center flex-1 px-1 text-[13px]
                      ${maisAtivo
                        ? 'text-white font-semibold'
                        : 'text-muted-dim font-medium hover:text-slate-300'}`}
        >
          Mais
        </button>

        {/*
          Fora do fluxo das abas para poder subir acima da barra. `bottom` soma
          a safe-area senão, num iPhone, o botão encosta na barra de gestos.
        */}
        <NavLink
          to="/new-flight"
          aria-label="Registrar novo voo"
          className="absolute left-1/2 -translate-x-1/2 bottom-[calc(0.75rem+env(safe-area-inset-bottom))]
                     flex h-14 w-14 items-center justify-center rounded-full
                     bg-primary text-white shadow-float ring-4 ring-background
                     hover:bg-blue-700 transition-colors"
        >
          <Plus size={26} strokeWidth={2.5} />
        </NavLink>
      </nav>

      {maisAberto && (
        <div className="md:hidden fixed inset-0 z-50" onClick={fechar}>
          <div className="absolute inset-0 bg-black/60" />
          <div
            role="dialog"
            aria-label="Mais"
            className="absolute bottom-0 inset-x-0 bg-surface border-t border-white/10 rounded-t-2xl
                       p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm font-semibold text-slate-300">Mais</span>
              <button onClick={fechar} aria-label="Fechar" className="text-muted-dim hover:text-white p-1">
                <X size={18} />
              </button>
            </div>

            <div className="flex flex-col gap-1">
              {maisLinks.map(({ to, label, icon: Icon }) => (
                <NavLink key={label} to={to} onClick={fechar} className={linkDoMenu}>
                  <Icon size={18} />
                  {label}
                </NavLink>
              ))}
              {isAdmin && (
                <NavLink to="/admin" onClick={fechar} className={linkDoMenu}>
                  <ShieldCheck size={18} />
                  Administração
                </NavLink>
              )}
            </div>

            {authEnabled && profile && (
              <div className="mt-3 pt-3 border-t border-white/5">
                <div className="text-xs text-muted-foreground truncate px-3" title={profile.email}>
                  {profile.email}
                </div>
                <button
                  onClick={sair}
                  className="mt-2 flex items-center gap-2 px-3 py-2 text-sm text-red-400 hover:text-red-300"
                >
                  <LogOut size={16} />
                  Sair
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}
