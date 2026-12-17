import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { APP_VERSION } from '../version'

/** Layout simples para páginas estáticas (Privacidade, Termos) — acessíveis sem login. */
export default function LegalPage({ title, updated, children }) {
  const navigate = useNavigate()

  // "Voltar" usa o histórico de verdade, então volta para onde o usuário estava
  // (Configurações, Cadastro, Login...).
  //
  // Só que o Cadastro abre estas páginas em ABA NOVA, e aba nova não tem
  // histórico: o botão caía num /login fixo, o que explica o relato de que o
  // "Voltar" sempre levava para a mesma tela. Nesse caso o botão passa a dizer
  // para onde vai, em vez de prometer uma volta que não existe.
  const temHistorico = window.history.length > 1

  const handleBack = () => {
    if (temHistorico) navigate(-1)
    else navigate('/')
  }

  return (
    <div className="min-h-screen bg-background text-slate-300">
      <div className="max-w-3xl mx-auto px-5 py-10">
        <button onClick={handleBack} className="inline-flex items-center gap-2 text-sm text-blue-400 hover:text-blue-300 mb-8">
          <ArrowLeft size={16} /> {temHistorico ? 'Voltar' : 'Ir para o início'}
        </button>
        <h1 className="text-2xl font-bold text-white mb-1">{title}</h1>
        {updated && <p className="text-xs text-muted-dim mb-8">Última atualização: {updated}</p>}
        <div className="space-y-6 text-sm leading-relaxed">{children}</div>
        <div className="mt-12 pt-6 border-t border-white/5 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-dim">
          <span>FlightLog v{APP_VERSION}</span>
          <Link to="/termos" className="hover:text-slate-400">Termos de Uso</Link>
          <Link to="/privacidade" className="hover:text-slate-400">Política de Privacidade</Link>
        </div>
      </div>
    </div>
  )
}

/** Bloco de seção com título. */
export function LegalSection({ title, children }) {
  return (
    <section>
      <h2 className="text-white font-semibold text-base mb-2">{title}</h2>
      <div className="space-y-2 text-slate-400">{children}</div>
    </section>
  )
}
