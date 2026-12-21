import { useEffect, useMemo, useState, lazy, Suspense } from 'react'
import { getDetailedStats, getHoursByYear } from '../api'
import StatCard from '../components/StatCard'
import { Clock, Plane, Route, TrendingUp, Sparkles } from 'lucide-react'
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  Cell, CartesianGrid, ReferenceLine,
} from 'recharts'
import { PERIODS, buildRange } from '../lib/periods'
import { useCachedQuery } from '../hooks/useCachedQuery'
import { StatisticsSkeleton } from '../components/Skeleton'

// Puxa MapLibre — carrega só quando o usuário abre a retrospectiva
const Retrospective = lazy(() => import('../components/retrospective/Retrospective'))

// ── Tooltip customizado ─────────────────────────────────────────────────────
const CustomTooltip = ({ active, payload, label, unit = '' }) => {
  if (!active || !payload?.length) return null
  return (
    <div className="bg-background border border-white/10 rounded-lg px-3 py-2 text-sm shadow-xl">
      <p className="text-slate-400 mb-1">{label}</p>
      <p className="text-white font-bold">{payload[0].value}{unit}</p>
    </div>
  )
}

// ── Bloco de gráfico ────────────────────────────────────────────────────────
function ChartCard({ title, aside, children }) {
  return (
    <div className="bg-surface border border-white/10 rounded-xl p-5">
      {/* O `aside` existe para informação que antes era desenhada DENTRO da área
          do gráfico (a legenda da média), onde cobria as barras mais altas. */}
      <div className="flex items-baseline justify-between gap-3 mb-5">
        <h3 className="text-sm font-semibold text-slate-300 uppercase tracking-wider">{title}</h3>
        {aside}
      </div>
      {children}
    </div>
  )
}

/*
 * Média de horas por mês: total do período dividido pelos meses MOSTRADOS.
 *
 * Divide por `linhas.length`, como antes -- o que mudou é o que chega aqui.
 * O backend omitia os meses sem voo, então 2026 vinha com 11 linhas e a média
 * saía dividida por 11: quem tirou um mês de folga via a média subir. Agora a
 * série traz os 12 meses, zerados inclusive, e a divisão bate com as barras
 * que estão na tela e com a linha vermelha desenhada sobre elas.
 */
function mediaHoras(linhas) {
  if (!linhas?.length) return 0
  return linhas.reduce((soma, l) => soma + l.hours, 0) / linhas.length
}

/**
 * Largura do eixo Y para rótulos em HH:MM.
 *
 * Com width=38 um rótulo de três dígitos de hora ("118:05") não cabia e saía
 * cortado. 56px acomoda HHH:MM na fonte 11 usada nos ticks.
 */
const LARGURA_EIXO_HHMM = 56

// ── Helper HH:MM (fonte única em lib/utils) ─────────────────────────────────
import { hoursToHHMM as toHHMM, aircraftLabel } from '../lib/utils'

// ── Cores das barras ────────────────────────────────────────────────────────
const BAR_COLORS = ['#3b82f6', '#60a5fa', '#93c5fd', '#bfdbfe', '#6366f1', '#818cf8', '#a5b4fc', '#c7d2fe']

// ═══════════════════════════════════════════════════════════════════════════
export default function Statistics() {
  const [period, setPeriod]         = useState('year')
  const [customFrom, setCustomFrom] = useState('')
  const [customTo, setCustomTo]     = useState('')
  const [retroOpen, setRetroOpen]   = useState(false)

  // Período que está no ar, separado do que está digitado: em "personalizado" a
  // busca só acontece ao clicar em Aplicar.
  const [applied, setApplied] = useState({ period: 'year', from: '', to: '' })

  const periodParams = ({ period: pid, from, to }) => {
    if (pid !== 'custom') return buildRange(pid)
    const params = {}
    if (from) params.date_from = from
    if (to)   params.date_to   = to
    return params
  }

  const stats = useCachedQuery(
    `detailed-stats:${applied.period}:${applied.from}:${applied.to}`,
    () => getDetailedStats(periodParams(applied)),
  )
  const data = stats.data ?? null

  /*
   * Matrícula -> "2720 · C-98A". O eixo do gráfico recebe só a matrícula
   * (é a chave dos dados), então precisa deste mapa para escrever o rótulo
   * inteiro sem mudar a forma dos dados que alimentam as barras.
   */
  const rotuloPorMatricula = useMemo(() => {
    const mapa = new Map()
    for (const a of data?.hours_by_aircraft ?? []) {
      mapa.set(a.registration, aircraftLabel(a))
    }
    return mapa
  }, [data])
  const loading = stats.loading

  // Horas por ano da carreira — all-time, não muda com o filtro de período.
  const byYearQuery = useCachedQuery('hours-by-year', getHoursByYear)
  const byYear = byYearQuery.data ?? []

  useEffect(() => {
    if (period !== 'custom') setApplied({ period, from: '', to: '' })
  }, [period])

  const applyCustom = () => setApplied({ period: 'custom', from: customFrom, to: customTo })

  const inputCls = "bg-background border border-white/10 rounded-lg px-3 py-1.5 text-white text-sm focus:outline-none focus:border-blue-500"

  return (
    <div className="p-4 md:p-8 space-y-6">

      {/* Cabeçalho */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Estatísticas</h1>
          <p className="text-slate-400 text-sm mt-1">Análise do seu histórico de voos</p>
        </div>

        {/* Filtros de período */}
        <div className="flex flex-wrap items-center gap-2">
          {PERIODS.map(p => (
            <button
              key={p.id}
              onClick={() => setPeriod(p.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                period === p.id
                  ? 'bg-blue-600 text-white'
                  : 'bg-white/5 text-slate-400 hover:bg-white/10 hover:text-white'
              }`}
            >
              {p.label}
            </button>
          ))}

          <button
            onClick={() => setRetroOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium
                       bg-amber-500/15 text-amber-300 border border-amber-500/30
                       hover:bg-amber-500/25 transition-colors"
          >
            <Sparkles size={14} /> Retrospectiva
          </button>

          {period === 'custom' && (
            <div className="flex items-center gap-2 ml-2">
              <input type="date" className={inputCls} value={customFrom} onChange={e => setCustomFrom(e.target.value)} />
              <span className="text-muted-dim text-sm">até</span>
              <input type="date" className={inputCls} value={customTo} onChange={e => setCustomTo(e.target.value)} />
              <button
                onClick={applyCustom}
                className="bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded-lg text-xs font-medium transition-colors"
              >
                Aplicar
              </button>
            </div>
          )}
        </div>
      </div>

      {loading && <StatisticsSkeleton />}

      {!loading && data && data.summary.total_flights === 0 && (
        <div className="bg-surface border border-white/10 rounded-xl p-12 text-center text-muted-dim">
          Nenhum voo encontrado no período selecionado.
        </div>
      )}

      {!loading && data && data.summary.total_flights > 0 && (
        <>
          {/* Cards de resumo */}
          <div className="grid grid-cols-2 xl:grid-cols-5 gap-4">
            <StatCard
              icon={Plane}
              label="Total de Voos"
              value={data.summary.total_flights}
              color="blue"
            />
            <StatCard
              icon={Clock}
              label="Horas Totais"
              value={toHHMM(data.summary.total_hours)}
              sub={data.summary.prior_hours > 0
                ? `inclui ${toHHMM(data.summary.prior_hours)} de horas anteriores`
                : undefined}
              color="green"
            />
            <StatCard
              icon={Route}
              label="Milhas Náuticas"
              value={`${(data.summary.total_nm || 0).toLocaleString('pt-BR')} NM`}
              color="blue"
            />
            <StatCard
              icon={TrendingUp}
              label="Voo Mais Longo"
              value={toHHMM(data.summary.longest_flight?.hours)}
              sub={`${data.summary.longest_flight?.route} · ${data.summary.longest_flight?.date}`}
              color="purple"
            />
            <StatCard
              icon={Route}
              label="Rota Mais Frequente"
              value={data.summary.top_route?.route}
              sub={`${data.summary.top_route?.count} voo${data.summary.top_route?.count !== 1 ? 's' : ''}`}
              color="amber"
            />
          </div>

          {/* Gráficos */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">

            {/* Horas por mês */}
            <ChartCard
              title="Horas por Mês"
              aside={data.hours_by_month.length > 0 && (
                <span
                  className="text-xs font-medium text-red-400 whitespace-nowrap"
                  title={`Total do período dividido pelos ${data.hours_by_month.length} meses mostrados`}
                >
                  Média mensal {toHHMM(mediaHoras(data.hours_by_month))}
                </span>
              )}
            >
              {data.hours_by_month.length > 0 ? (() => {
                const avg = data.hours_by_month.reduce((s, m) => s + m.hours, 0) / data.hours_by_month.length
                return (
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={data.hours_by_month} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#ffffff08" />
                    <XAxis dataKey="label" tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={v => toHHMM(v)} width={LARGURA_EIXO_HHMM} />
                    <Tooltip content={({ active, payload, label }) => {
                      if (!active || !payload?.length) return null
                      return (
                        <div className="bg-background border border-white/10 rounded-lg px-3 py-2 text-sm shadow-xl">
                          <p className="text-slate-400 mb-1">{label}</p>
                          <p className="text-white font-bold font-mono">{toHHMM(payload[0].value)}</p>
                        </div>
                      )
                    }} cursor={{ fill: '#ffffff08' }} />
                    <Bar dataKey="hours" radius={[4, 4, 0, 0]} fill="#3b82f6" />
                    <ReferenceLine y={avg} stroke="#ef4444" strokeDasharray="4 4" />
                  </BarChart>
                </ResponsiveContainer>
                )
              })() : (
                <p className="text-muted-dim text-sm text-center py-16">Sem dados</p>
              )}
            </ChartCard>

            {/* Top aeroportos */}
            <ChartCard title="Top Aeroportos">
              {data.top_airports.length > 0 ? (
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart
                    data={data.top_airports}
                    layout="vertical"
                    margin={{ top: 0, right: 10, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#ffffff08" horizontal={false} />
                    <XAxis type="number" tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} allowDecimals={false} />
                    <YAxis type="category" dataKey="icao" tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} width={45} />
                    <Tooltip content={<CustomTooltip unit=" pousos" />} cursor={{ fill: '#ffffff08' }} />
                    <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                      {data.top_airports.map((_, i) => (
                        <Cell key={i} fill={BAR_COLORS[i % BAR_COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <p className="text-muted-dim text-sm text-center py-16">Sem dados</p>
              )}
            </ChartCard>

            {/* Horas por aeronave — ocupa linha inteira se só 1 aeronave, senão metade */}
            {/* Matrícula -> "2720 · C-98A", para o eixo e nada mais. */}
            <ChartCard title="Horas por Aeronave">
              {data.hours_by_aircraft.length > 0 ? (
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={data.hours_by_aircraft} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#ffffff08" />
                    {/*
                      O eixo mostrava só a matrícula ("2720", "2709"), que não
                      diz nada a quem não decorou a frota. Agora traz matrícula
                      e modelo, como o resto do app — a altura extra e a
                      inclinação acomodam o rótulo mais longo no celular.
                    */}
                    <XAxis
                      dataKey="registration"
                      tickFormatter={m => rotuloPorMatricula.get(m) ?? m}
                      tick={{ fill: '#94a3b8', fontSize: 10 }}
                      interval={0}
                      angle={-20}
                      textAnchor="end"
                      height={54}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={v => toHHMM(v)} width={LARGURA_EIXO_HHMM} />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null
                        const d = payload[0].payload
                        return (
                          <div className="bg-background border border-white/10 rounded-lg px-3 py-2 text-sm shadow-xl">
                            <p className="text-slate-400 mb-1">{aircraftLabel(d)}</p>
                            <p className="text-white font-bold font-mono">{toHHMM(d.hours)}</p>
                          </div>
                        )
                      }}
                      cursor={{ fill: '#ffffff08' }}
                    />
                    <Bar dataKey="hours" radius={[4, 4, 0, 0]}>
                      {data.hours_by_aircraft.map((_, i) => (
                        <Cell key={i} fill={BAR_COLORS[i % BAR_COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <p className="text-muted-dim text-sm text-center py-16">Sem dados</p>
              )}
            </ChartCard>

          </div>
        </>
      )}

      {/* Horas por ano da carreira (voado + anterior) — sempre por último, independe do período */}
      {byYear.length > 0 && (
        <ChartCard title="Horas por Ano (carreira completa)">
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={byYear} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#ffffff08" />
              <XAxis dataKey="year" tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={v => `${Math.round(v)}h`} width={44} />
              <Tooltip
                cursor={{ fill: '#ffffff08' }}
                content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null
                  const d = payload[0].payload
                  return (
                    <div className="bg-background border border-white/10 rounded-lg px-3 py-2 text-sm shadow-xl">
                      <p className="text-slate-400 mb-1">{label}</p>
                      {d.logged > 0 && <p className="text-blue-300 font-mono text-xs">Voado: {toHHMM(d.logged)}</p>}
                      {d.prior > 0 && <p className="text-slate-400 font-mono text-xs">Anterior: {toHHMM(d.prior)}</p>}
                      <p className="text-white font-bold font-mono mt-1">Total: {toHHMM(d.total)}</p>
                    </div>
                  )
                }}
              />
              <Bar dataKey="logged" stackId="a" fill="#3b82f6" name="Voado" />
              <Bar dataKey="prior" stackId="a" fill="#64748b" radius={[4, 4, 0, 0]} name="Anterior" />
            </BarChart>
          </ResponsiveContainer>
          <div className="flex items-center gap-4 mt-3 text-xs text-muted-dim">
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-blue-500" /> Registrado aqui</span>
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-slate-500" /> Horas anteriores</span>
          </div>
        </ChartCard>
      )}

      {retroOpen && (
        <Suspense fallback={null}>
          <Retrospective open onClose={() => setRetroOpen(false)} />
        </Suspense>
      )}
    </div>
  )
}
