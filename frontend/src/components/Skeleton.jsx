/**
 * Skeletons: silhueta do conteúdo que está chegando.
 *
 * Substituem o "Carregando..." centralizado, que não dizia nada sobre a tela e
 * causava um salto de layout quando o conteúdo real entrava. A silhueta imita o
 * layout de verdade (mesmos cartões, mesma grade, mesmo número de linhas), então
 * a transição é quase imperceptível.
 *
 * `aria-hidden` em tudo: para quem usa leitor de tela, barra cinza não é
 * informação. Quem anuncia o carregamento é o contêiner da página, com
 * `aria-busy` e um texto em `sr-only`.
 */

/** Bloco cinza pulsante. `className` define tamanho e formato. */
export function Skeleton({ className = '' }) {
  return <div aria-hidden="true" className={`animate-pulse rounded bg-white/10 ${className}`} />
}

/** Casca de cartão, igual à do StatCard e dos blocos de gráfico. */
function Card({ children, className = '' }) {
  return (
    <div aria-hidden="true" className={`bg-surface border border-white/10 rounded-xl ${className}`}>
      {children}
    </div>
  )
}

/** Fileira de StatCards. Mesma grade do Dashboard/Estatísticas. */
export function StatCardsSkeleton({ count = 4 }) {
  return (
    <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
      {Array.from({ length: count }, (_, i) => (
        <Card key={i} className="p-5 flex items-start gap-4">
          <Skeleton className="h-9 w-9 shrink-0 rounded-lg" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-6 w-16" />
          </div>
        </Card>
      ))}
    </div>
  )
}

/** Tabela com cabeçalho e linhas. */
export function TableSkeleton({ rows = 5, cols = 4 }) {
  return (
    <Card className="overflow-hidden">
      <div className="border-b border-white/10 px-3 md:px-5 py-3 flex gap-4">
        {Array.from({ length: cols }, (_, i) => (
          <Skeleton key={i} className="h-3 flex-1" />
        ))}
      </div>
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="border-b border-white/5 px-3 md:px-5 py-3 flex gap-4">
          {Array.from({ length: cols }, (_, c) => (
            <Skeleton key={c} className="h-4 flex-1" />
          ))}
        </div>
      ))}
    </Card>
  )
}

// Alturas fixas, não aleatórias: aleatório mudaria a cada render e faria a
// silhueta tremer em vez de pulsar.
const ALTURAS_BARRAS = [55, 80, 40, 95, 65, 75, 45, 85, 60, 70, 50, 90]

/** Gráfico de barras: título e barras de alturas variadas. */
export function ChartSkeleton({ bars = 8, height = 220 }) {
  return (
    <Card className="p-5">
      <Skeleton className="h-3 w-40 mb-5" />
      <div className="flex items-end gap-2" style={{ height }}>
        {Array.from({ length: bars }, (_, i) => (
          <div
            key={i}
            aria-hidden="true"
            className="animate-pulse flex-1 rounded bg-white/10"
            style={{ height: `${ALTURAS_BARRAS[i % ALTURAS_BARRAS.length]}%` }}
          />
        ))}
      </div>
    </Card>
  )
}

// ── Skeletons por tela ──────────────────────────────────────────────────────

export function DashboardSkeleton() {
  return (
    <div className="p-4 md:p-8 space-y-8" aria-busy="true">
      <span className="sr-only">Carregando o dashboard…</span>
      <div className="space-y-2">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-4 w-56" />
      </div>
      <StatCardsSkeleton />
      <div>
        <Skeleton className="h-5 w-36 mb-4" />
        <TableSkeleton rows={5} cols={4} />
      </div>
    </div>
  )
}

export function LogbookSkeleton({ rows = 8 }) {
  return (
    <div className="space-y-4" aria-busy="true">
      <span className="sr-only">Carregando os voos…</span>
      <TableSkeleton rows={rows} cols={6} />
    </div>
  )
}

export function StatisticsSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true">
      <span className="sr-only">Carregando as estatísticas…</span>
      <StatCardsSkeleton />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <ChartSkeleton />
        <ChartSkeleton />
      </div>
    </div>
  )
}

export function FlightDetailSkeleton() {
  return (
    <div className="p-4 md:p-8 space-y-5" aria-busy="true">
      <span className="sr-only">Carregando o voo…</span>
      <div aria-hidden="true" className="space-y-5">
        <Skeleton className="h-4 w-28" />
        {/* O cartão da rota: é o que domina a tela quando o voo chega. */}
        <div className="bg-surface border border-white/10 rounded-card p-5 space-y-3">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-4 w-44" />
          <div className="grid grid-cols-3 gap-3 pt-2">
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
          </div>
        </div>
        <Skeleton className="h-48 rounded-card" />
      </div>
    </div>
  )
}

export function AdminTableSkeleton({ rows = 5, cols = 6 }) {
  return (
    <div aria-busy="true">
      <span className="sr-only">Carregando os pilotos…</span>
      <TableSkeleton rows={rows} cols={cols} />
    </div>
  )
}

export function MapSkeleton() {
  return (
    <div className="absolute inset-0 z-10 grid place-items-center bg-background" aria-busy="true">
      <span className="sr-only">Carregando o mapa de rotas…</span>
      <div className="w-full max-w-md space-y-3 px-6" aria-hidden="true">
        <Skeleton className="h-2 w-full" />
        <Skeleton className="h-2 w-5/6" />
        <Skeleton className="h-2 w-4/6" />
      </div>
    </div>
  )
}

/*
 * Esqueletos de PÁGINA, usados enquanto o chunk da rota baixa.
 *
 * Diferentes dos de dentro da tela: aqui nem o componente existe ainda, então
 * é preciso reproduzir também a moldura da página -- o espaçamento e o
 * cabeçalho. O que a pessoa vê enquanto espera tem a forma do que vai chegar,
 * em vez de uma bolinha girando que serviria para qualquer tela.
 */
export function MapViewSkeleton() {
  // O mapa ocupa a tela toda, como a página de verdade.
  return (
    <div className="relative flex-1 min-h-0">
      <MapSkeleton />
    </div>
  )
}

export function StatisticsPageSkeleton() {
  return (
    <div className="p-4 md:p-8">
      <Skeleton className="h-8 w-44 mb-6" aria-hidden="true" />
      <StatisticsSkeleton />
    </div>
  )
}

export function AdminSkeleton() {
  return (
    <div className="p-4 md:p-8 space-y-6">
      <Skeleton className="h-8 w-40" aria-hidden="true" />
      <AdminTableSkeleton />
    </div>
  )
}
