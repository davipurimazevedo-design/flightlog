import { Link, useLocation } from 'react-router-dom'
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

/**
 * Que item da barra lateral corresponde à tela atual.
 *
 * Esta regra é nossa, e não do <NavLink>, por causa do detalhe de voo:
 * /flight/123 não tem item próprio e deixava a barra inteira apagada. Ele
 * pertence ao Logbook. Dava para pintar o Logbook pelo className do NavLink,
 * mas o aria-current continuaria em branco — o NavLink calcula o dele e
 * ignora o que a gente passa —, e aí a barra ficaria certa no olho e errada
 * no leitor de tela.
 */
export function estaAtivo(destino, pathname) {
  if (destino === '/') return pathname === '/'
  if (destino === '/logbook' && pathname.startsWith('/flight/')) return true
  return pathname === destino || pathname.startsWith(`${destino}/`)
}

const linkClass = ({ isActive }) =>
  `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors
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
