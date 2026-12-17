import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { getStats, getFlights, getDetailedStats } from '../api'
import { hoursToHHMM, greeting, primeiroNome } from '../lib/utils'
import { useToast } from '../components/Toast'
import { useAuth } from '../context/AuthContext'
import { useCachedQuery } from '../hooks/useCachedQuery'
import { DashboardSkeleton } from '../components/Skeleton'
import { buildRange } from '../lib/periods'
import CartaoVoo from '../components/CartaoVoo'
import MiniBarras from '../components/MiniBarras'

/**
 * Dashboard.
 *
 * Antes eram sete cartões de peso igual numa grade — nenhum deles respondia à
 * pergunta que se faz ao abrir o app. Agora há UM elemento dominante (o total
 * da carreira) e o resto se organiza abaixo dele, como no mockup aprovado.
 */

const RotuloSecao = ({ children }) => (
  <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-dim mb-3">
    {children}
  </h2>
)

/**
 * Explica de onde vem o total de horas.
 *
 * O Dashboard mostra a carreira inteira (voos registrados + horas de logbooks
 * anteriores, cadastradas em Configurações); o Logbook mostra só o registrado.
 * Os dois números divergiam sem nenhuma explicação na tela.
 */
function ComposicaoDasHoras({ stats }) {
  const voos = `${stats.total_flights} voo${stats.total_flights === 1 ? '' : 's'}`
  if (!stats.prior_hours) return <>{voos}</>
  return (
    <>
      {hoursToHHMM(stats.logged_block_hours)} registradas + {hoursToHHMM(stats.prior_hours)}{' '}
      <Link to="/settings" className="pointer-events-auto underline decoration-dotted
                                      underline-offset-2 hover:text-slate-200">
        anteriores
      </Link>
      {' · '}{voos}
    </>
  )
}

/** Cartão que leva a outra tela, com a seta de "tem mais ali". */
function CartaoLink({ to, children, aria }) {
  return (
    <Link
      to={to}
      aria-label={aria}
      className="block bg-surface border border-white/10 rounded-card p-4
                 hover:border-white/20 transition-colors"
    >
      {children}
    </Link>
  )
}

export default function Dashboard() {
  const toast = useToast()
  const { profile } = useAuth()

  // Cache compartilhado: voltar ao Dashboard não repete a espera. As chaves são
  // as mesmas usadas pelo Logbook/Estatísticas, então uma tela aquece a outra.
  const stats  = useCachedQuery('stats', getStats)
  const recent = useCachedQuery('flights:recent:5', () => getFlights({ limit: 5 }))

  // Mesma chave que a tela de Estatísticas usa no período "Ano atual": as duas
  // dividem a resposta em vez de buscar duas vezes. Traz o resumo E as horas
  // por mês, que alimentam o mini gráfico sem nenhuma chamada nova.
  const doAno = useCachedQuery('detailed-stats:year::', () => getDetailedStats(buildRange('year')))

  // Só o essencial bloqueia a tela. Os resumos são complemento: se demorarem ou
  // falharem, o Dashboard aparece do mesmo jeito, sem os cartões deles.
  const loading = stats.loading || recent.loading
  const erro = stats.error || recent.error

  const anoAtual = new Date().getFullYear()
  // As horas do ano saem do MESMO resumo que a tela de Estatísticas mostra.
  // /flights/hours-by-year também traria esse número, mas arredonda para uma
  // casa decimal (54,2 em vez de 54,25), e o cartão apareceria com 54:12 ao
  // lado dos 54:15 de Estatísticas.
  const resumoDoAno = doAno.data?.summary
  const mesesDoAno = doAno.data?.hours_by_month
  const mesAtual = new Date().toISOString().slice(0, 7)
  const nome = primeiroNome(profile)

  useEffect(() => {
    if (erro) toast('Não consegui carregar o dashboard. Verifique sua conexão.', 'error')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [erro])

  // Só a primeira visita mostra a silhueta; nas seguintes o cache já responde.
  if (loading) return <DashboardSkeleton />

  const voos = recent.data ?? []

  return (
    <div className="p-4 md:p-8 pb-8 max-w-6xl mx-auto space-y-6">
      <h1 className="text-lg font-semibold text-white">
        {greeting()}{nome && `, ${nome}`}!
      </h1>

      {/*
        No desktop os blocos se espalham em duas colunas: o herói e os voos
        recentes à esquerda, os recortes à direita. No celular tudo empilha.
        Sem voltar à grade de cartões de peso igual, que é o que se queria
        desfazer.
      */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-6 items-start">
        <div className="space-y-6">
          {stats.data && (
            <div className="bg-surface border border-white/10 rounded-card p-5 md:p-6">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-dim">
                Horas totais
              </p>
              {/*
                O número-herói. `leading-none` e o tamanho grande são o que faz
                a hierarquia existir: é a única coisa na tela que se lê de longe.
              */}
              <p className="mt-1 text-5xl md:text-6xl font-bold text-white leading-none">
                {hoursToHHMM(stats.data.total_block_hours)}
              </p>
              <p className="mt-2 text-[13px] text-muted-foreground">
                <ComposicaoDasHoras stats={stats.data} />
              </p>
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            {resumoDoAno && (
              <CartaoLink
                to="/statistics"
                aria={`Estatísticas: ${hoursToHHMM(resumoDoAno.total_hours)} em ${anoAtual}`}
              >
                <p className="text-2xl font-bold text-white leading-none">
                  {hoursToHHMM(resumoDoAno.total_hours)}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  em {anoAtual} · {resumoDoAno.total_flights} voo{resumoDoAno.total_flights === 1 ? '' : 's'}
                </p>
                <div className="mt-3">
                  <MiniBarras meses={mesesDoAno} mesAtual={mesAtual} />
                </div>
              </CartaoLink>
            )}

            {stats.data && (
              <CartaoLink
                to="/map"
                aria={`Mapa: ${stats.data.unique_airports} aeroportos e ${stats.data.unique_routes} rotas`}
              >
                <p className="text-2xl font-bold text-white leading-none">
                  {stats.data.unique_airports}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">aeroportos</p>
                <p className="mt-4 text-2xl font-bold text-white leading-none">
                  {stats.data.unique_routes}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  rotas · mapa <span aria-hidden="true">→</span>
                </p>
              </CartaoLink>
            )}
          </div>
        </div>

        <div className="lg:sticky lg:top-8">
          <RotuloSecao>Voos recentes</RotuloSecao>
          {voos.length === 0 ? (
            <div className="bg-surface border border-white/10 rounded-card p-8 text-center text-muted-dim">
              Nenhum voo registrado ainda.{' '}
              <Link to="/new-flight" className="text-primary-soft hover:underline">
                Registre o primeiro!
              </Link>
            </div>
          ) : (
            <>
              <div className="space-y-3">
                {voos.map(f => <CartaoVoo key={f.id} voo={f} />)}
              </div>
              <Link
                to="/logbook"
                className="mt-3 inline-block text-sm text-primary-soft hover:underline"
              >
                Ver todos no Logbook <span aria-hidden="true">→</span>
              </Link>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
