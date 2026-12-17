import { useEffect, useState, useRef } from 'react'
import {
  Map,
  MapControls,
  MapRoute,
  MapMarker,
  MarkerContent,
  MarkerTooltip,
  MarkerLabel,
  useMap,
} from '@/components/ui/map'
import { getMapRoutes } from '../api'
import { useCachedQuery } from '../hooks/useCachedQuery'
import { MapSkeleton } from '../components/Skeleton'
import { useToast } from '../components/Toast'
import { minutesToHHMM as toHHMM } from '../lib/utils'
import { PERIODS, buildRange } from '../lib/periods'

/**
 * Componente interno ao <Map> que escuta o mousemove nativo do MapLibre.
 * Detecta quando o cursor saiu de todas as camadas de rota e limpa o hover.
 */
function RouteHoverCleaner({ layerIds, onClear }) {
  const { map, isLoaded } = useMap()

  useEffect(() => {
    if (!map || !isLoaded || layerIds.length === 0) return

    const handleMove = (e) => {
      const activeLayers = layerIds.filter(id => map.getLayer(id))
      if (activeLayers.length === 0) return
      const features = map.queryRenderedFeatures(e.point, { layers: activeLayers })
      if (features.length === 0) onClear()
    }

    map.on('mousemove', handleMove)
    return () => map.off('mousemove', handleMove)
  }, [map, isLoaded, layerIds.join(',')])

  return null
}

export default function MapView() {
  const [hovered, setHovered]   = useState(null)
  const [mousePos, setMousePos] = useState(null)
  const containerRef = useRef(null)
  const toast = useToast()
  const [period, setPeriod]         = useState('all')
  const [customFrom, setCustomFrom] = useState('')
  const [customTo, setCustomTo]     = useState('')

  // O período que está NO AR, separado do que está digitado nos campos de data:
  // em "personalizado" a busca só acontece quando o usuário clica em Aplicar.
  const [applied, setApplied] = useState({ period: 'all', from: '', to: '' })

  const periodParams = (pid, from, to) =>
    pid === 'custom'
      ? { ...(from && { date_from: from }), ...(to && { date_to: to }) }
      : buildRange(pid)

  const { data, loading, error } = useCachedQuery(
    `map-routes:${applied.period}:${applied.from}:${applied.to}`,
    () => getMapRoutes(periodParams(applied.period, applied.from, applied.to)),
  )

  // Enquanto a primeira busca não volta, `routes` fica vazio de propósito, mas
  // NADA que dependa da contagem é renderizado (veja `loading` mais abaixo).
  const routes = data ?? []

  useEffect(() => {
    if (error) toast('Não consegui carregar as rotas do mapa.', 'error')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error])

  // Trocar de botão de período busca na hora; "personalizado" espera o Aplicar.
  useEffect(() => {
    if (period !== 'custom') setApplied({ period, from: '', to: '' })
  }, [period])

  const applyCustom = () => setApplied({ period: 'custom', from: customFrom, to: customTo })

  // Aeroportos únicos para markers
  const airports = {}
  routes.forEach(r => {
    airports[r.origin.icao]      = r.origin
    airports[r.destination.icao] = r.destination
  })
  const airportList = Object.values(airports)

  // IDs das camadas de rota (usados pelo RouteHoverCleaner)
  const layerIds = routes.map((_, i) => `route-layer-r${i}`)

  return (
    <div className="p-8 flex flex-col gap-4 h-screen">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Mapa de Rotas</h1>
          <p className="text-slate-400 text-sm mt-1">
            {/* Durante o carregamento mostra um traço, nunca "0 rotas" — o zero
                parecia resultado real e assustava por ~2s até os dados chegarem. */}
            {loading
              ? <span className="text-muted-dim">carregando rotas…</span>
              : `${routes.length} rota${routes.length !== 1 ? 's' : ''} única${routes.length !== 1 ? 's' : ''} voada${routes.length !== 1 ? 's' : ''}`}
          </p>
        </div>

        {/* Filtro de período */}
        <div className="flex flex-wrap items-center gap-2">
          {PERIODS.map(p => (
            <button
              key={p.id}
              onClick={() => setPeriod(p.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                period === p.id ? 'bg-blue-600 text-white' : 'bg-white/5 text-slate-400 hover:bg-white/10 hover:text-white'
              }`}
            >
              {p.label}
            </button>
          ))}
          {period === 'custom' && (
            <div className="flex items-center gap-2 ml-1">
              <input type="date" className="bg-background border border-white/10 rounded-lg px-2 py-1.5 text-white text-xs focus:outline-none focus:border-blue-500"
                value={customFrom} onChange={e => setCustomFrom(e.target.value)} />
              <span className="text-muted-dim text-xs">até</span>
              <input type="date" className="bg-background border border-white/10 rounded-lg px-2 py-1.5 text-white text-xs focus:outline-none focus:border-blue-500"
                value={customTo} onChange={e => setCustomTo(e.target.value)} />
              <button onClick={applyCustom} className="bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded-lg text-xs font-medium transition-colors">
                Aplicar
              </button>
            </div>
          )}
        </div>
      </div>

      <div
        ref={containerRef}
        className="flex-1 rounded-xl overflow-hidden border border-white/10 min-h-[500px] relative"
        onMouseMove={e => {
          const rect = containerRef.current.getBoundingClientRect()
          setMousePos({ x: e.clientX - rect.left, y: e.clientY - rect.top })
        }}
        onMouseLeave={() => { setHovered(null); setMousePos(null) }}
      >
        {/* Silhueta por cima do mapa enquanto as rotas não chegam. Fica sobre o
            <Map> (que já está montado) em vez de substituí-lo: remontar o MapLibre
            a cada troca de período custaria bem mais que a espera. */}
        {loading && <MapSkeleton />}

        {/* Tooltip flutuante — pointer-events:none para não interferir no mapa */}
        {hovered && mousePos && (
          <div
            className="absolute z-20 bg-background border border-white/15 rounded-xl px-4 py-3 shadow-2xl text-sm pointer-events-none min-w-[200px]"
            style={{ left: mousePos.x + 16, top: mousePos.y + 16 }}
          >
            {/* Sentidos da rota */}
            {(hovered.directions?.length > 0 ? hovered.directions : [{
              origin_icao:      hovered.origin?.icao,
              destination_icao: hovered.destination?.icao,
              count:            hovered.count,
              total_minutes:    hovered.total_minutes,
              aircraft:         hovered.aircraft ?? [],
            }]).map((dir, i) => (
              <div key={i} className={i > 0 ? 'mt-3 pt-3 border-t border-white/10' : ''}>
                <p className="font-mono font-bold text-blue-300 mb-1.5">
                  {dir.origin_icao}
                  <span className="text-muted-dim mx-1">→</span>
                  {dir.destination_icao}
                </p>
                <div className="space-y-1 text-xs">
                  <div className="flex justify-between gap-6">
                    <span className="text-slate-400">Voos</span>
                    <span className="font-semibold text-white">{dir.count}</span>
                  </div>
                  <div className="flex justify-between gap-6">
                    <span className="text-slate-400">Tempo total</span>
                    <span className="font-semibold text-white font-mono">{toHHMM(dir.total_minutes ?? 0)}</span>
                  </div>
                  {(dir.aircraft ?? []).length > 0 && (
                    <div className="flex justify-between gap-6">
                      <span className="text-slate-400">Aeronave{dir.aircraft.length > 1 ? 's' : ''}</span>
                      <span className="font-semibold text-white">{dir.aircraft.join(', ')}</span>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        <Map theme="dark" center={[-47.9, -15.8]} zoom={3.5} className="h-full w-full">
          <MapControls position="top-right" showZoom showCompass />

          {/* Limpa o hover quando o cursor sai de todas as rotas */}
          <RouteHoverCleaner layerIds={layerIds} onClear={() => setHovered(null)} />

          {/* Rotas */}
          {routes.map((route, i) => {
            const isHovered = hovered?.origin?.icao === route.origin.icao &&
                              hovered?.destination?.icao === route.destination.icao
            const baseWidth = route.count > 1 ? 2 + Math.min(route.count, 6) : 2
            return (
              <MapRoute
                key={i}
                id={`r${i}`}
                coordinates={[
                  [route.origin.lng, route.origin.lat],
                  [route.destination.lng, route.destination.lat],
                ]}
                color={isHovered ? '#60a5fa' : '#3b82f6'}
                width={isHovered ? baseWidth + 2 : baseWidth}
                opacity={isHovered ? 1 : 0.7}
                onMouseEnter={() => setHovered(route)}
              />
            )
          })}

          {/* Marcadores nos aeroportos */}
          {airportList.map(ap => (
            <MapMarker key={ap.icao} longitude={ap.lng} latitude={ap.lat}>
              <MarkerContent>
                <div className="size-1.5 rounded-full bg-blue-400" />
              </MarkerContent>
              <MarkerTooltip>
                <span className="font-mono font-bold">{ap.icao}</span>
                <br />
                <span className="text-[10px] opacity-80">{ap.name}</span>
              </MarkerTooltip>
              <MarkerLabel position="bottom">
                <span className="font-mono text-[9px] text-blue-300 bg-black/60 px-1 rounded">
                  {ap.icao}
                </span>
              </MarkerLabel>
            </MapMarker>
          ))}
        </Map>
      </div>
    </div>
  )
}
