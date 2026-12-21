import { Link, useLocation } from 'react-router-dom'
import { estaAtivo } from '../lib/navegacao'
import { LayoutDashboard, BookOpen, Map, Plane, PlusCircle, BarChart2, Settings, Shield, LogOut } from 'lucide-react'
import Marca from './Marca'
import { useAuth } from '../context/AuthContext'
import { APP_VERSION } from '../version'
import { greeting } from '../lib/utils'

const links = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/logbook', label: 'Logbook', icon: BookOpen },
  { to: '/map', label: 'Mapa de Rotas', icon: Map },
  { to: '/statistics', label: 'Estatísticas', icon: BarChart2 },
  { to: '/aircraft', label: 'Aeronaves', icon: Plane },
  { to: '/new-flight', label: 'Novo Voo', icon: PlusCircle },
]

// A regra mora em lib/navegacao: a barra inferior usa a mesma.
export { estaAtivo }

/*
 * Sem `transition-colors`: o destaque troca na hora.
 *
 * Com a transição, sair de uma tela e entrar em outra fazia um crossfade de
 * background entre os dois itens -- o antigo desbotando de azul, o novo
 * surgindo. Em rota pesada (Estatísticas, Mapa) o carregamento do chunk trava
 * a thread principal, e a animação, que roda nela, CONGELA no meio: os dois
 * itens ficam azuis ao mesmo tempo pelo tempo todo do carregamento. Medido:
 * o item antigo em rgb(37,99,235) e o novo em rgba(37,99,235,0.13), parados
 * por cerca de um segundo.
 *
 * Realce de navegação não é lugar de animação: ele responde a um clique e
 * precisa estar certo no primeiro quadro.
 */
const linkClass = ({ isActive }) =>
  `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium
  ${isActive ? 'bg-blue-600 text-white' : 'text-slate-400 hover:bg-white/5 hover:text-white'}`

export default function Sidebar() {
  const { authEnabled, profile, logout } = useAuth()
  const { pathname } = useLocation()
  const isAdmin = profile?.role === 'admin'

  const bottomLinks = [
    ...(isAdmin ? [{ to: '/admin', label: 'Administrador', icon: Shield }] : []),
    { to: '/settings', label: 'Configurações', icon: Settings },
  ]

  return (
    <aside className="hidden md:flex w-56 h-screen sticky top-0 bg-surface border-r border-white/10 flex-col py-6 px-3 shrink-0 overflow-y-auto">
      {/*
        Link, não NavLink: a marca leva para a home, mas não é um item de
        navegação. Como NavLink, ela também ganhava aria-current="page" no
        Dashboard — e a barra passava a anunciar DOIS lugares atuais, o que
        confunde tanto quem lê a tela quanto quem a ouve.
      */}
      <Link to="/" className="px-3 mb-8 flex items-center gap-2 group" title="Ir para o Dashboard">
        <Marca tamanho="pequeno" />
        <span className="text-[11px] text-muted-dim font-mono leading-none self-end mb-0.5">
          v{APP_VERSION}
        </span>
      </Link>

      <nav className="flex flex-col gap-1 flex-1">
        {links.map(({ to, label, icon: Icon }) => {
          const ativo = estaAtivo(to, pathname)
          return (
            <Link
              key={to}
              to={to}
              className={linkClass({ isActive: ativo })}
              aria-current={ativo ? 'page' : undefined}
            >
              <Icon size={16} />
              {label}
            </Link>
          )
        })}
      </nav>

      <div className="flex flex-col gap-1 mt-2 border-t border-white/5 pt-2">
        {bottomLinks.map(({ to, label, icon: Icon }) => {
          const ativo = estaAtivo(to, pathname)
          return (
            <Link
              key={to}
              to={to}
              className={linkClass({ isActive: ativo })}
              aria-current={ativo ? 'page' : undefined}
            >
              <Icon size={16} />
              {label}
            </Link>
          )
        })}
      </div>

      {authEnabled && profile ? (
        <div className="px-3 mt-3 border-t border-white/5 pt-3">
          <div className="text-xs text-slate-300 truncate" title={profile.email}>
            {greeting()}{profile.full_name ? `, ${profile.full_name.trim().split(' ')[0]}` : ''}!
          </div>
          <button
            onClick={logout}
            className="mt-2 flex items-center gap-2 text-xs text-muted-dim hover:text-white transition-colors"
          >
            <LogOut size={13} /> Sair
          </button>
        </div>
      ) : (
        <div className="px-3 mt-3 text-xs text-muted-dim">
          <div>Criado por Davi Purim</div>
        </div>
      )}

      {/* Rodapé legal — fora do ternário de propósito: vale logado e deslogado.
          Antes Termos e Privacidade só eram alcançáveis pelo Cadastro e por
          Configurações, então quem já usava o app não tinha como reler o que
          aceitou sem sair procurando. */}
      <div className="px-3 mt-3 flex flex-wrap items-center gap-x-2 text-[11px] text-muted-dim">
        <Link to="/termos" className="hover:text-slate-400">Termos</Link>
        <span className="text-slate-700">·</span>
        <Link to="/privacidade" className="hover:text-slate-400">Privacidade</Link>
      </div>
    </aside>
  )
}
