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
import { X } from 'lucide-react'
import { getMapRoutes } from '../api'
import { semVoosLocais } from '../lib/rotas'
import { useCachedQuery } from '../hooks/useCachedQuery'
import { MapSkeleton } from '../components/Skeleton'
import { useToast } from '../components/Toast'
import { minutesToHHMM as toHHMM } from '../lib/utils'
import { PERIODS, buildRange } from '../lib/periods'
import { useFiltrosNaUrl } from '../hooks/useFiltrosNaUrl'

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

/**
 * Conteúdo do cartão de uma rota — os mesmos números no hover do desktop e no
 * painel de toque do celular. Um lugar só: antes, acrescentar um campo exigiria
 * lembrar de mexer nos dois.
 */
function DetalhesDaRota({ rota }) {
  const sentidos = rota.directions?.length > 0 ? rota.directions : [{
    origin_icao:      rota.origin?.icao,
    destination_icao: rota.destination?.icao,
    count:            rota.count,
    total_minutes:    rota.total_minutes,
    aircraft:         rota.aircraft ?? [],
  }]

  return sentidos.map((dir, i) => (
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
  ))
}

export default function MapView() {
  const [hovered, setHovered]   = useState(null)
  const [mousePos, setMousePos] = useState(null)
  const containerRef = useRef(null)
  const toast = useToast()
  // Período na URL e na sessão: voltar ao mapa devolve o recorte escolhido.
  const [filtros, setFiltros] = useFiltrosNaUrl('mapa', {
    periodo: 'all', de: '', ate: '',
  })
  const period = filtros.periodo
  const setPeriod = v => setFiltros({ periodo: v })
  const [customFrom, setCustomFrom] = useState(filtros.de)
  const [customTo, setCustomTo]     = useState(filtros.ate)

  /*
   * O que está NO AR é o que está na URL -- não uma cópia em useState.
   *
   * Havia um `applied` separado, iniciado com os filtros do PRIMEIRO render.
   * Nesse momento a URL ainda está pelada: a restauração da sessão só escreve
   * nela no efeito seguinte. O resultado é que o chip passava para "Mês
   * atual" e o mapa continuava mostrando tudo, porque `applied` tinha nascido
   * em "all" e ninguém o atualizava.
   *
   * Não há o que duplicar: a URL só recebe datas quando "Aplicar" é clicado;
   * o que está sendo digitado mora em `customFrom`/`customTo` e não dispara
   * busca nenhuma.
   */
  const applied = { period: filtros.periodo, from: filtros.de, to: filtros.ate }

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
  const trechos = data ?? []
  // O que se conta e se desenha. Os voos locais ficam só em `trechos`, de onde
  // saem os pontos: o aeródromo aparece, mas não infla o número de rotas.
  const routes = semVoosLocais(trechos)

  useEffect(() => {
    if (error) toast('Não consegui carregar as rotas do mapa.', 'error')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error])

  /*
   * Sair de "personalizado" limpa as datas da URL.
   *
   * Sem isso, escolher "Mês atual" depois de um intervalo manual deixaria
   * ?de=&ate= pendurados, e a sessão guardaria um recorte que a tela não
   * está mais mostrando. Só a URL muda: o período em si já vem dela.
   */
  useEffect(() => {
    // `filtros.de || filtros.ate`: só mexe na URL se houver data para tirar.
    //
    // Sem essa condição o efeito disparava na MONTAGEM, quando não havia
    // data nenhuma, e escrevia uma URL vazia por cima da que o hook tinha
    // acabado de restaurar da sessão -- apagando o período guardado um
    // instante depois de ele ser recuperado. Era o que fazia o Mapa voltar
    // sempre em "Tudo" mesmo com a escolha bem gravada.
    if (period !== 'custom' && (filtros.de || filtros.ate)) setFiltros({ de: '', ate: '' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [period, filtros.de, filtros.ate])

  const applyCustom = () => setFiltros({ periodo: 'custom', de: customFrom, ate: customTo })

  // Aeroportos únicos para markers (inclui os que só têm voo local)
  const airports = {}
  trechos.forEach(r => {
    airports[r.origin.icao]      = r.origin
    airports[r.destination.icao] = r.destination
  })
  const airportList = Object.values(airports)

  /*
   * Rota tocada, para o painel que funciona SEM mouse.
   *
   * O cartão que já existia seguia o cursor e tinha `pointer-events: none` —
   * no celular, onde não há `mousemove`, tocar uma rota não produzia nada.
   * Agora o toque fixa a rota num painel ancorado no rodapé do mapa.
   */
  const [selecionada, setSelecionada] = useState(null)

  /*
   * Mantém o chip ativo à vista.
   *
   * A fileira rola na horizontal e nem sempre cabe inteira. Se o período
   * escolhido estiver fora da parte visível, a tela mostra um mapa filtrado
   * sem dizer por quê — então ele é trazido para dentro quando muda.
   */
  const chipAtivoRef = useRef(null)
  useEffect(() => {
    chipAtivoRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [period])

  /*
   * IDs das camadas de TOQUE (não das visíveis).
   *
   * O hover entra e sai pela camada invisível larga; se o limpador observasse
   * a camada fina visível, ele apagaria o hover assim que o cursor saísse da
   * linha desenhada, mesmo ainda dentro da área sensível — o cartão piscaria.
   */
  const layerIds = routes.map((_, i) => `route-hit-r${i}`)

  return (
    /*
      Tela cheia: o mapa É a tela, e os controles flutuam por cima.

      Antes o mapa era um cartão embaixo de 255px de cabeçalho, título e
      chips — 57% da tela num celular de 812px, para a única página cujo
      conteúdo é inteiramente espacial. Agora ele ocupa tudo o que existe
      entre o topo e a barra inferior.

      `flex-1 min-h-0`, não `h-screen`: o <main> é uma coluna flex e já
      desconta a barra de baixo, então esta tela só pede o que sobra. Com
      `h-screen` o mapa media uma tela inteira A PARTIR do topo do <main> e
      terminava fora dela, com a atribuição do OpenStreetMap atrás da barra.
      `min-h-0` é obrigatório: sem ele um item de flex não encolhe abaixo do
      conteúdo e o mapa voltaria a vazar.
    */
    <div className="relative flex-1 min-h-0">
      {/*
        Camada de controles, sobre o mapa.

        `pointer-events-none` no invólucro e `pointer-events-auto` em cada
        controle: o espaço VAZIO entre a etiqueta e os chips continua sendo
        mapa, arrastável. Sem isso, uma faixa invisível no topo engoliria o
        gesto de deslocar o mapa.
      */}
      <div className="absolute inset-x-0 top-0 z-20 p-3 md:p-4 flex flex-col gap-2 pointer-events-none">
        {/* Etiqueta do título: o nome da tela e quantas rotas ela mostra. */}
        <div className="pointer-events-auto self-start bg-background/85 backdrop-blur-sm
                        border border-white/10 rounded-xl px-3 py-2 shadow-xl">
          <h1 className="text-base md:text-lg font-bold text-white leading-tight">Mapa de Rotas</h1>
          <p className="text-xs text-slate-400">
            {/* Durante o carregamento não aparece "0 rotas" — o zero parecia
                resultado real e assustava por ~2s até os dados chegarem. */}
            {loading
              ? <span className="text-muted-dim">carregando rotas…</span>
              : `${routes.length} rota${routes.length !== 1 ? 's' : ''} única${routes.length !== 1 ? 's' : ''} voada${routes.length !== 1 ? 's' : ''}`}
          </p>
        </div>

      </div>

      {/*
        Chips de período na BASE, não no topo.

        No topo eles esbarravam nos botões de zoom e na bússola do MapLibre,
        que moram no canto superior direito -- o chip ativo chegava a ficar
        escondido atrás deles. Embaixo não há concorrência, e num celular é
        onde o polegar alcança sem trocar a mão de posição.

        `bottom-7` deixa a atribuição do OpenStreetMap visível logo abaixo:
        ela é obrigatória por licença e não pode ser encoberta.
      */}
      <div className="absolute inset-x-0 bottom-7 z-20 px-3 md:px-4 flex flex-col gap-2 pointer-events-none">
        {/*
          O intervalo personalizado fica colado no chip que o abre. Ele estava
          na camada de cima, do outro lado da tela do botão "Personalizado" —
          clicar aqui embaixo e a resposta aparecer lá em cima não liga uma
          coisa à outra.
        */}
        {period === 'custom' && (
          <div className="pointer-events-auto self-start flex flex-wrap items-center gap-2
                          bg-background/90 backdrop-blur-sm border border-white/10 rounded-xl p-2 shadow-xl">
            <input type="date" aria-label="Data inicial"
              className="bg-surface border border-white/10 rounded-lg px-2 py-1.5 text-white text-xs focus:outline-none focus:border-blue-500"
              value={customFrom} onChange={e => setCustomFrom(e.target.value)} />
            <span className="text-muted-dim text-xs">até</span>
            <input type="date" aria-label="Data final"
              className="bg-surface border border-white/10 rounded-lg px-2 py-1.5 text-white text-xs focus:outline-none focus:border-blue-500"
              value={customTo} onChange={e => setCustomTo(e.target.value)} />
            <button onClick={applyCustom}
              className="bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded-lg text-xs font-medium transition-colors">
              Aplicar
            </button>
          </div>
        )}

        <div className="pointer-events-auto flex items-center gap-2 overflow-x-auto pb-1
                        [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {PERIODS.map(p => (
            <button
              key={p.id}
              onClick={() => setPeriod(p.id)}
              ref={p.id === period ? chipAtivoRef : undefined}
              className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors backdrop-blur-sm ${
                period === p.id
                  ? 'bg-blue-600 border-blue-500 text-white'
                  : 'bg-background/85 border-white/10 text-slate-300 hover:bg-background hover:text-white'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div
        ref={containerRef}
        className="absolute inset-0 overflow-hidden"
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
            <DetalhesDaRota rota={hovered} />
          </div>
        )}

        {/*
          Painel da rota TOCADA. Ancorado no rodapé do mapa, não seguindo o
          cursor — é o que torna a rota consultável num celular, onde não
          existe `mousemove` e o cartão de hover nunca aparecia.
        */}
        {selecionada && (
          /* `bottom-20`: acima da fileira de chips, que agora mora na base. */
          <div className="absolute z-30 left-3 right-3 bottom-20 sm:left-auto sm:right-3 sm:w-72
                          bg-background border border-white/15 rounded-xl px-4 py-3 shadow-2xl text-sm">
            <button
              onClick={() => setSelecionada(null)}
              aria-label="Fechar detalhes da rota"
              className="absolute top-2 right-2 p-1 text-muted-dim hover:text-white"
            >
              <X size={16} />
            </button>
            <DetalhesDaRota rota={selecionada} />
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
                onClick={() => setSelecionada(route)}
              />
            )
          })}

          {/* Marcadores nos aeroportos */}
          {airportList.map(ap => (
            <MapMarker key={ap.icao} longitude={ap.lng} latitude={ap.lat}>
              <MarkerContent>
                <div className="size-1.5 rounded-full bg-blue-400" />
              </MarkerContent>
              {/*
                O padrão do <MarkerTooltip> é `bg-foreground text-background`
                — uma inversão herdada do shadcn que, num tema escuro, desenha
                um cartão BRANCO. Junto do rótulo preto do ICAO logo abaixo do
                marcador, aparecia como dois cartões empilhados. Aqui ele é
                escuro como o resto do app.
              */}
              <MarkerTooltip className="bg-surface text-slate-100 border border-white/15 rounded-lg px-2.5 py-1.5 shadow-xl">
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
