import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { getStats, getFlights } from '../api'
import StatCard from '../components/StatCard'
import { Clock, Plane, MapPin } from 'lucide-react'
import { hoursToHHMM, durationHHMM, fmtDateBR, aircraftLabel } from '../lib/utils'
import { useToast } from '../components/Toast'
import { useCachedQuery } from '../hooks/useCachedQuery'
import { DashboardSkeleton } from '../components/Skeleton'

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

  // Cache compartilhado: voltar ao Dashboard não repete a espera. As chaves são
  // as mesmas usadas pelo Logbook/Estatísticas, então uma tela aquece a outra.
  const stats  = useCachedQuery('stats', getStats)
  const recent = useCachedQuery('flights:recent:5', () => getFlights({ limit: 5 }))

  const loading = stats.loading || recent.loading
  const erro = stats.error || recent.error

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
                    <tr key={f.id} className="border-b border-white/5 hover:bg-white/5 transition-colors">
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
