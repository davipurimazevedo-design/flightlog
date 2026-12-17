import { useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { getStats, getFlights, getDetailedStats } from '../api'
import StatCard from '../components/StatCard'
import { Clock, Plane, MapPin, CalendarClock, Route as RouteIcon, History } from 'lucide-react'
import { hoursToHHMM, durationHHMM, fmtDateBR, aircraftLabel } from '../lib/utils'
import { useToast } from '../components/Toast'
import { useCachedQuery } from '../hooks/useCachedQuery'
import { DashboardSkeleton } from '../components/Skeleton'
import { buildRange } from '../lib/periods'

/**
 * Explica de onde vem o total de horas.
 *
 * O Dashboard mostra a carreira inteira (voos registrados + horas de logbooks
 * anteriores, cadastradas em Configurações); o Logbook mostra só o registrado.
 * Os dois números divergiam sem nenhuma explicação na tela — 330:55 aqui e
 * 202:15 lá — e não havia como saber que a diferença era o arrasto.
 *
 * Só aparece quando há horas anteriores: sem elas os totais batem e a frase
 * seria ruído.
 */
function ComposicaoDasHoras({ stats }) {
  if (!stats.prior_hours) return null
  return (
    <>
      {hoursToHHMM(stats.logged_block_hours)} registradas + {hoursToHHMM(stats.prior_hours)}{' '}
      <Link to="/settings" className="text-blue-400 hover:underline">anteriores</Link>
    </>
  )
}

export default function Dashboard() {
  const toast = useToast()
  const navigate = useNavigate()

  // Cache compartilhado: voltar ao Dashboard não repete a espera. As chaves são
  // as mesmas usadas pelo Logbook/Estatísticas, então uma tela aquece a outra.
  const stats  = useCachedQuery('stats', getStats)
  const recent = useCachedQuery('flights:recent:8', () => getFlights({ limit: 8 }))

  // Resumos que já existem em Estatísticas, sem métrica nova: a chave abaixo é
  // exatamente a que a tela de Estatísticas usa no período "Ano atual", então
  // as duas telas dividem a mesma resposta em vez de buscar duas vezes.
  const doAno = useCachedQuery('detailed-stats:year::', () => getDetailedStats(buildRange('year')))

  // Só o essencial bloqueia a tela. Os resumos são complemento: se demorarem ou
  // falharem, o Dashboard aparece do mesmo jeito, sem os cartões deles.
  const loading = stats.loading || recent.loading
  const erro = stats.error || recent.error

  const anoAtual = new Date().getFullYear()
  // As horas do ano saem do MESMO resumo que a tela de Estatísticas mostra.
  // /flights/hours-by-year também traria esse número, mas arredonda para uma
  // casa decimal (54,2 em vez de 54,25), e o cartão apareceria com 54:12 ao
  // lado dos 54:15 de Estatísticas — uma divergência nova, logo na fase que
  // existe para acabar com elas.
  const resumoDoAno = doAno.data?.summary
  const topRota = resumoDoAno?.top_route
  const ultimoVoo = (recent.data ?? [])[0]

  useEffect(() => {
    if (erro) toast('Não consegui carregar o dashboard. Verifique sua conexão.', 'error')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [erro])

  // Só a primeira visita mostra a silhueta; nas seguintes o cache já responde.
  if (loading) return <DashboardSkeleton />

  return (
    <div className="p-4 md:p-8 space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-white">Dashboard</h1>
        <p className="text-slate-400 text-sm mt-1">Resumo do seu histórico de voos</p>
      </div>

      {stats.data && (
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
          <StatCard label="Total de Voos" value={stats.data.total_flights} icon={Plane} color="blue" />
          <StatCard
            label="Horas Totais"
            value={hoursToHHMM(stats.data.total_block_hours)}
            sub={<ComposicaoDasHoras stats={stats.data} />}
            icon={Clock}
            color="green"
          />
          <StatCard label="Aeroportos Visitados" value={stats.data.unique_airports} icon={MapPin} color="purple" />
          <StatCard label="Aeronaves Utilizadas" value={stats.data.unique_aircraft} icon={Plane} color="amber" />
        </div>
      )}

      {/* Segunda fileira: recortes que já existem em Estatísticas, trazidos para
          cá porque metade da tela ficava vazia. Cada cartão só aparece quando o
          dado existe — nada de "0" ou traço ocupando espaço à toa. */}
      {(resumoDoAno || ultimoVoo || topRota) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {resumoDoAno && (
            <StatCard
              label={`Horas em ${anoAtual}`}
              value={hoursToHHMM(resumoDoAno.total_hours)}
              sub={resumoDoAno.prior_hours > 0
                ? `inclui ${hoursToHHMM(resumoDoAno.prior_hours)} de logbook anterior`
                : undefined}
              icon={CalendarClock}
              color="green"
            />
          )}
          {ultimoVoo && (
            <Link to={`/flight/${ultimoVoo.id}`} className="block rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500">
              <StatCard
                label="Último Voo"
                value={`${ultimoVoo.origin_icao} → ${ultimoVoo.destination_icao}`}
                sub={`${fmtDateBR(ultimoVoo.date)} · ${aircraftLabel(ultimoVoo.aircraft)}`}
                icon={History}
                color="blue"
              />
            </Link>
          )}
          {topRota && (
            <StatCard
              label={`Rota Mais Frequente em ${anoAtual}`}
              value={topRota.route}
              sub={`${topRota.count} voo${topRota.count !== 1 ? 's' : ''}`}
              icon={RouteIcon}
              color="purple"
            />
          )}
        </div>
      )}

      <div>
        <h2 className="text-lg font-semibold text-white mb-4">Voos Recentes</h2>
        {(recent.data ?? []).length === 0 ? (
          <div className="bg-[#0c1f3d] border border-white/10 rounded-xl p-8 text-center text-slate-500">
            Nenhum voo registrado ainda. <a href="/new-flight" className="text-blue-400 hover:underline">Registre o primeiro!</a>
          </div>
        ) : (
          <div className="bg-[#0c1f3d] border border-white/10 rounded-xl overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-white/10 text-slate-400 text-xs uppercase">
                  <th className="px-3 md:px-5 py-3 text-left">Data</th>
                  <th className="px-3 md:px-5 py-3 text-left">Rota</th>
                  <th className="px-3 md:px-5 py-3 text-left">Aeronave</th>
                  <th className="px-3 md:px-5 py-3 text-left hidden sm:table-cell">Tempo de Voo</th>
                </tr>
              </thead>
              <tbody>
                {(recent.data ?? []).map(f => {
                  const block = durationHHMM(f.departure_time, f.arrival_time)
                  return (
                    // Mesma interação do Logbook: a linha inteira abre o voo. Antes
                    // só o Logbook era clicável, e aqui o clique não fazia nada.
                    <tr
                      key={f.id}
                      onClick={() => navigate(`/flight/${f.id}`)}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); navigate(`/flight/${f.id}`) } }}
                      tabIndex={0}
                      role="link"
                      aria-label={`Abrir voo ${f.origin_icao} para ${f.destination_icao} em ${fmtDateBR(f.date)}`}
                      className="border-b border-white/5 hover:bg-white/5 focus:bg-white/5 focus:outline-none cursor-pointer transition-colors"
                    >
                      <td className="px-3 md:px-5 py-3 text-slate-300">
                        {fmtDateBR(f.date)}
                      </td>
                      <td className="px-3 md:px-5 py-3">
                        <span className="font-mono text-blue-300">{f.origin_icao}</span>
                        <span className="text-slate-500 mx-1">→</span>
                        <span className="font-mono text-blue-300">{f.destination_icao}</span>
                      </td>
                      <td className="px-3 md:px-5 py-3 text-slate-300">{aircraftLabel(f.aircraft)}</td>
                      <td className="px-3 md:px-5 py-3 text-slate-300 font-mono hidden sm:table-cell">{block}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
