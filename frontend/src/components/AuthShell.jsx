import { Check } from 'lucide-react'
import { Link } from 'react-router-dom'
import Marca from './Marca'
import { APP_VERSION } from '../version'

/*
 * Três linhas sobre o app, mostradas ao lado do formulário em tela larga.
 * São as mesmas promessas da landing, encurtadas: quem chega por um link
 * direto de /login nunca passou pela landing e merece saber onde está.
 */
const PROMESSAS = [
  'Registre voos e acompanhe suas horas',
  'Importe o histórico que você já tem em planilha',
  'Veja suas rotas no mapa, com ou sem internet',
]

/** Card usado nas telas de login/cadastro/senha. */
export default function AuthShell({ title, subtitle, children, footer }) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-surface-sunken p-4">
      {/*
        Em tela larga vira duas colunas: a apresentação à esquerda, o formulário
        à direita. Abaixo de 1024px a coluna da esquerda some por completo e o
        layout volta a ser exatamente o de antes — num celular ela só empurraria
        os campos para fora da primeira dobra.
      */}
      <div className="w-full max-w-sm lg:max-w-4xl lg:grid lg:grid-cols-2 lg:gap-14 lg:items-center">
        <div className="hidden lg:block">
          <Marca tamanho="grande" />
          <h2 className="mt-7 text-3xl font-bold text-white tracking-tight leading-tight">
            Seu diário de bordo, organizado.
          </h2>
          <ul className="mt-6 space-y-3">
            {PROMESSAS.map((linha) => (
              <li key={linha} className="flex items-start gap-2.5 text-sm text-slate-400">
                <Check size={16} className="text-blue-400 shrink-0 mt-0.5" />
                {linha}
              </li>
            ))}
          </ul>
          <p className="mt-7 text-xs text-muted-dim max-w-sm">
            Ferramenta de apoio. Não substitui o diário de bordo oficial nem
            documentação exigida pela ANAC ou pelo DECEA.
          </p>
        </div>

      <div className="w-full max-w-sm mx-auto lg:max-w-none">
        {/* O logo acompanha o formulário só quando não há a coluna da esquerda. */}
        <div className="flex justify-center mb-6 lg:hidden">
          <Marca tamanho="medio" />
        </div>

        <div className="bg-surface border border-white/10 rounded-xl shadow-2xl p-7">
          <h1 className="text-lg font-semibold text-white">{title}</h1>
          {subtitle && <p className="text-sm text-slate-400 mt-1 mb-5">{subtitle}</p>}
          {!subtitle && <div className="mb-5" />}
          {children}
        </div>

        {footer && <div className="text-center text-sm text-slate-400 mt-5">{footer}</div>}

        {/*
          Termos, privacidade e versão em TODAS as telas de auth.
          Estavam só no Login, escritos à mão ali: quem caía direto em
          "Esqueci minha senha" não tinha por onde reler o que aceitou, nem
          como dizer qual versão estava usando ao relatar um problema.
        */}
        <div className="mt-6 text-center text-xs text-muted-dim flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
          <Link to="/termos" className="hover:text-slate-300">Termos de Uso</Link>
          <span className="text-slate-700">·</span>
          <Link to="/privacidade" className="hover:text-slate-300">Privacidade</Link>
          <span className="text-slate-700">·</span>
          <span>v{APP_VERSION}</span>
        </div>
      </div>
      </div>
    </div>
  )
}

/** Input padrão das telas de auth. */
export function AuthInput({ label, ...props }) {
  return (
    <label className="block mb-4">
      <span className="text-xs text-slate-400 uppercase tracking-wide">{label}</span>
      <input
        {...props}
        className="mt-1 w-full bg-black/30 border border-white/10 rounded-lg px-3 py-2.5
                   text-white text-sm outline-none focus:border-blue-500 transition-colors"
      />
    </label>
  )
}

/** Botão primário full-width com estado de loading. */
export function AuthButton({ loading, children, ...props }) {
  return (
    <button
      {...props}
      disabled={loading || props.disabled}
      className="w-full flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700
                 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-medium
                 px-4 py-2.5 rounded-lg transition-colors"
    >
      {loading && <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />}
      {children}
    </button>
  )
}
