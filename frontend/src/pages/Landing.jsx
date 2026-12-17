import { Link } from 'react-router-dom'
import {
  Plane, Clock, BookOpen, Upload, Map, BarChart2, CloudOff, Search,
} from 'lucide-react'
import { APP_VERSION } from '../version'

/**
 * Página pública da raiz, para quem ainda não entrou.
 *
 * Não faz UMA chamada à API, de propósito: nada aqui sai do banco de usuários,
 * nem agregado ("X voos registrados", "Y pilotos"). É página de visitante e
 * fica fora de qualquer rota autenticada.
 *
 * Quem já tem sessão nunca chega aqui — o portão de acesso manda direto para o
 * Dashboard.
 */

const RECURSOS = [
  {
    Icon: Clock,
    titulo: 'Registro rápido',
    texto: 'Data, rota, aeronave e horários em Zulu. O tempo de voo é calculado ' +
           'sozinho, inclusive quando o voo cruza a meia-noite.',
  },
  {
    Icon: BookOpen,
    titulo: 'Logbook completo',
    texto: 'Filtre por período, aeródromo ou aeronave, ordene por qualquer coluna ' +
           'e exporte em CSV ou PDF quando precisar apresentar.',
  },
  {
    Icon: Upload,
    titulo: 'Importe o que já tem',
    texto: 'Traga seu histórico de uma planilha em CSV. Você confere linha a linha ' +
           'antes de gravar, e voos repetidos são identificados.',
  },
  {
    Icon: Map,
    titulo: 'Mapa das suas rotas',
    texto: 'Todas as pernas voadas desenhadas sobre o mapa, com filtro por período.',
  },
  {
    Icon: BarChart2,
    titulo: 'Estatísticas e retrospectiva',
    texto: 'Horas por mês, por ano e por aeronave, aeródromos mais visitados e um ' +
           'retrospecto do seu ano.',
  },
  {
    Icon: CloudOff,
    titulo: 'Funciona sem internet',
    texto: 'Instale no celular e abra em qualquer lugar: o app mostra os dados já ' +
           'carregados mesmo sem sinal.',
  },
]

function Marca({ tamanho = 26 }) {
  return (
    <div className="flex items-center gap-2">
      <Plane className="text-blue-400" size={tamanho} />
      <div className="flex flex-col items-end">
        <span className="text-white font-bold text-2xl tracking-wide leading-none">FlightLog</span>
        <span className="text-xs font-semibold text-amber-400 leading-none mt-0.5">Brasil</span>
      </div>
    </div>
  )
}

function BotaoPrimario({ to, children }) {
  return (
    <Link
      to={to}
      className="inline-flex items-center justify-center bg-blue-600 hover:bg-blue-700
                 text-white text-sm font-medium px-5 py-2.5 rounded-lg transition-colors"
    >
      {children}
    </Link>
  )
}

function BotaoSecundario({ to, children }) {
  return (
    <Link
      to={to}
      className="inline-flex items-center justify-center bg-white/5 hover:bg-white/10
                 border border-white/10 text-slate-300 hover:text-white text-sm font-medium
                 px-5 py-2.5 rounded-lg transition-colors"
    >
      {children}
    </Link>
  )
}

export default function Landing() {
  return (
    <div className="min-h-screen bg-[#060f1e] text-slate-300">
      {/* Topo */}
      <header className="border-b border-white/5">
        <div className="max-w-5xl mx-auto px-5 py-4 flex items-center justify-between gap-4">
          <Marca tamanho={24} />
          <div className="flex items-center gap-3">
            <Link to="/login" className="text-sm text-slate-400 hover:text-white transition-colors">
              Entrar
            </Link>
            <BotaoPrimario to="/signup">Criar conta</BotaoPrimario>
          </div>
        </div>
      </header>

      <main>
        {/* Herói */}
        <section className="max-w-5xl mx-auto px-5 pt-16 pb-14 sm:pt-24 sm:pb-20 text-center">
          <h1 className="text-3xl sm:text-5xl font-bold text-white tracking-tight">
            Seu diário de bordo, organizado.
          </h1>
          <p className="mt-5 text-base sm:text-lg text-slate-400 max-w-2xl mx-auto">
            Registre voos, acompanhe suas horas e veja para onde você já voou — num app
            feito para a aviação brasileira.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <BotaoPrimario to="/signup">Criar conta</BotaoPrimario>
            <BotaoSecundario to="/login">Já tenho conta</BotaoSecundario>
          </div>
          {/* A ressalva fica aqui, e não escondida no rodapé: está nos Termos, e
              omitir seria vender o app como o que ele não é. */}
          <p className="mt-8 text-xs text-slate-500 max-w-xl mx-auto">
            Ferramenta de apoio. Não substitui o diário de bordo oficial nem
            documentação exigida pela ANAC ou pelo DECEA.
          </p>
        </section>

        {/* Recursos */}
        <section className="max-w-5xl mx-auto px-5 pb-16">
          <h2 className="text-xl font-semibold text-white mb-6">O que dá para fazer</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {RECURSOS.map(({ Icon, titulo, texto }) => (
              <div
                key={titulo}
                className="bg-[#0c1f3d] border border-white/10 rounded-xl p-5"
              >
                <Icon className="text-blue-400 mb-3" size={20} />
                <h3 className="text-white font-semibold text-sm">{titulo}</h3>
                <p className="text-sm text-slate-400 mt-2 leading-relaxed">{texto}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Aeródromos */}
        <section className="max-w-5xl mx-auto px-5 pb-16">
          <div className="bg-[#0c1f3d] border border-white/10 rounded-xl p-6 sm:p-8 flex flex-col sm:flex-row items-start gap-5">
            <Search className="text-amber-400 shrink-0" size={24} />
            <div>
              <h2 className="text-lg font-semibold text-white">Aeródromos do Brasil</h2>
              <p className="text-sm text-slate-400 mt-2 leading-relaxed">
                Os aeródromos brasileiros já vêm prontos — digite o código e o resto se
                preenche, com nome, cidade e coordenadas.
              </p>
            </div>
          </div>
        </section>

        {/* Fechamento */}
        <section className="max-w-5xl mx-auto px-5 pb-20 text-center">
          <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Comece pelo próximo voo.
          </h2>
          <div className="mt-6">
            <BotaoPrimario to="/signup">Criar conta</BotaoPrimario>
          </div>
          {/* Sem este aviso a pessoa cria conta, não entra e acha que quebrou. */}
          <p className="mt-5 text-xs text-slate-500">
            Novas contas passam por aprovação antes da liberação.
          </p>
        </section>
      </main>

      <footer className="border-t border-white/5">
        <div className="max-w-5xl mx-auto px-5 py-6 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs text-slate-600">
          <span>Criado por Davi Purim</span>
          <span className="text-slate-700">·</span>
          <Link to="/termos" className="hover:text-slate-400 transition-colors">Termos de Uso</Link>
          <span className="text-slate-700">·</span>
          <Link to="/privacidade" className="hover:text-slate-400 transition-colors">
            Política de Privacidade
          </Link>
          <span className="text-slate-700">·</span>
          <span>v{APP_VERSION}</span>
        </div>
      </footer>
    </div>
  )
}
