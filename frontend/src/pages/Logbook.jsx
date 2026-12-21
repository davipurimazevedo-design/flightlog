import { useEffect, useState, useCallback, useRef, useMemo } from 'react'
import { getFlights, countFlights, deleteFlight, getAircraft, getAirportsUsed } from '../api'
import { Trash2, Pencil, ChevronUp, ChevronDown, ChevronsUpDown, Search, X, FileDown, SlidersHorizontal, Upload, FileSpreadsheet } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import logoSrc from '../assets/logo.png'
import { useDebounce } from '../hooks/useDebounce'
import { useToast } from '../components/Toast'
import ConfirmModal from '../components/ConfirmModal'
import { useCachedQuery, invalidateCache } from '../hooks/useCachedQuery'
import { LogbookSkeleton } from '../components/Skeleton'
import ImportModal from '../components/ImportModal'

import { minutesToHHMM as toHHMM, fmtDateBR, fmtTimeHHMM, flightDurationMinutes, aircraftLabel, chaveMes, fmtMesAno } from '../lib/utils'
import { useFiltrosNaUrl } from '../hooks/useFiltrosNaUrl'
import CartaoVoo from '../components/CartaoVoo'

const PAGE_SIZE = 20

function SortIcon({ col, sortBy, sortDir }) {
  if (sortBy !== col) return <ChevronsUpDown size={12} className="inline ml-1 text-muted-dim" />
  return sortDir === 'asc'
    ? <ChevronUp size={12} className="inline ml-1 text-blue-400" />
    : <ChevronDown size={12} className="inline ml-1 text-blue-400" />
}

export default function Logbook() {
  const navigate = useNavigate()
  const toast = useToast()
  const [confirmId, setConfirmId] = useState(null) // id do voo a excluir
  const [importOpen, setImportOpen] = useState(false)

  // ── Filtros ──────────────────────────────────────────────────────────────
  // Vão para a URL e para a sessão: abrir um voo e voltar não apaga mais o
  // que a pessoa estava garimpando.
  const [filtros, setFiltros] = useFiltrosNaUrl('logbook', {
    busca: '', de: '', ate: '', aeronave: '', ordem: 'date', dir: 'desc',
  })
  const { busca: search, de: dateFrom, ate: dateTo, aeronave: aircraftId } = filtros
  const setSearch     = v => setFiltros({ busca: v })
  const setDateFrom   = v => setFiltros({ de: v })
  const setDateTo     = v => setFiltros({ ate: v })
  const setAircraftId = v => setFiltros({ aeronave: v })

  const [showFilters, setShowFilters] = useState(false)
  // A planilha baixa uma biblioteca grande e só então monta o arquivo: sem
  // aviso, o clique parece não ter funcionado.
  const [exportandoExcel, setExportandoExcel] = useState(false)

  // Debounce: só dispara a busca 400ms após parar de digitar
  const debouncedSearch = useDebounce(search, 400)

  // ── Ordenação ─────────────────────────────────────────────────────────────
  const sortBy  = filtros.ordem
  const sortDir = filtros.dir
  const setSortBy  = v => setFiltros({ ordem: v })
  const setSortDir = v => setFiltros({ dir: v })

  // ── Paginação ─────────────────────────────────────────────────────────────
  const [page, setPage]                 = useState(1)

  // ── Dados ─────────────────────────────────────────────────────────────────


  // ── Params de filtro — usa debouncedSearch para evitar chamadas a cada tecla ──
  const buildParams = useCallback(() => {
    const p = {}
    if (debouncedSearch.trim()) p.search      = debouncedSearch.trim()
    if (aircraftId)             p.aircraft_id = aircraftId
    if (dateFrom)               p.date_from   = dateFrom
    if (dateTo)                 p.date_to     = dateTo
    return p
  }, [debouncedSearch, aircraftId, dateFrom, dateTo])

  // ── Chave do cache ────────────────────────────────────────
  // Serializar os filtros dá uma chave estável: voltar do detalhe de um voo para
  // a mesma página, com os mesmos filtros, responde do cache em vez de esperar.
  const filtrosKey = JSON.stringify({ ...buildParams(), sortBy, sortDir })

  // ── Contagem + horas totais ────────────────────────────────
  const countQuery = useCachedQuery(
    `flights:count:${JSON.stringify(buildParams())}`,
    () => countFlights(buildParams()),
  )

  // ── Voos da página ──────────────────────────────────────
  const flightsQuery = useCachedQuery(
    `flights:list:${filtrosKey}:p${page}`,
    () => getFlights({
      ...buildParams(),
      skip: (page - 1) * PAGE_SIZE,
      limit: PAGE_SIZE,
      sort_by:  sortBy,
      sort_dir: sortDir,
    }),
  )

  const flights = flightsQuery.data ?? []
  const loading = flightsQuery.loading
  const totalFlights = countQuery.data?.total ?? 0
  const totalMinutes = countQuery.data?.total_minutes ?? 0
  /*
   * Na primeira visita a contagem ainda não chegou, e os `?? 0` acima faziam a
   * tela anunciar "0 voos · Total 00:00" por um instante — um número errado,
   * que é pior do que número nenhum para quem abre o próprio diário de bordo.
   * Enquanto não há resposta nem cache, o lugar fica reservado em branco.
   */
  const contagemPronta = countQuery.data != null
  const totalPages = Math.max(1, Math.ceil(totalFlights / PAGE_SIZE))

  // Lista de aeronaves do filtro — mesma chave do formulário de voo.
  const aircraftQuery = useCachedQuery('aircraft', getAircraft)
  const aircraftList = aircraftQuery.data ?? []

  /*
   * ICAO -> cidade, para os cartões dizerem "Campo Grande → Brasília".
   *
   * Vem numa chamada só, separada dos voos: o aeródromo de um piloto se
   * repete muito, e mandar a cidade dentro de cada voo repetiria a mesma
   * string em toda linha da página. Sai do cache, então custa uma requisição
   * por sessão.
   *
   * Enquanto não chega (ou se falhar), o cartão cai sozinho nos horários Z —
   * nenhuma linha fica sem a informação secundária.
   */
  const aeroportosQuery = useCachedQuery('airports:used', getAirportsUsed)
  const cidadePorIcao = useMemo(() => {
    const mapa = {}
    for (const a of aeroportosQuery.data ?? []) {
      if (a.city) mapa[a.icao] = a.city
    }
    return mapa
  }, [aeroportosQuery.data])

  // ── Efeitos ─────────────────────────────────────────────
  // Mudou o filtro → volta para a primeira página (a página 7 do resultado antigo
  // provavelmente nem existe no novo).
  useEffect(() => {
    setPage(1)
  }, [filtrosKey])

  // ── Exportar PDF ───────────────────────────────────────────────────────────
  const exportPDF = async () => {
    // jspdf é pesado (~250KB) — baixa só quando o usuário realmente exporta
    const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
      import('jspdf'),
      import('jspdf-autotable'),
    ])
    // Busca TODOS os voos com os filtros ativos (sem paginação)
    const allFlights = await getFlights({ ...buildParams(), skip: 0, limit: 9999, sort_by: sortBy, sort_dir: sortDir })

    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
    const pageW = doc.internal.pageSize.getWidth()   // 210mm
    const pageH = doc.internal.pageSize.getHeight()  // 297mm
    const margin = 14
    const now = new Date()
    const dateStr = `${String(now.getDate()).padStart(2,'0')}/${String(now.getMonth()+1).padStart(2,'0')}/${now.getFullYear()}`

    // ── Cabeçalho ──────────────────────────────────────────────────────────
    const headerH = 28
    doc.setFillColor(12, 31, 61)
    doc.rect(0, 0, pageW, headerH, 'F')

    // Logo (18x18mm, centrada verticalmente no cabeçalho)
    try {
      doc.addImage(logoSrc, 'PNG', margin, 5, 18, 18)
    } catch {}

    // Título e subtítulo ao lado da logo
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(18)
    doc.setTextColor(255, 255, 255)
    doc.text('FLIGHT LOGBOOK', margin + 22, 14)

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(148, 163, 184)
    doc.text('Diário de Bordo Digital · Davi Purim', margin + 22, 21)

    // Data de geração + totais no canto direito
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9)
    doc.setTextColor(255, 255, 255)
    doc.text(`${totalFlights} voos  ·  ${toHHMM(totalMinutes)}`, pageW - margin, 13, { align: 'right' })

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7)
    doc.setTextColor(148, 163, 184)
    doc.text(`Gerado em ${dateStr}`, pageW - margin, 20, { align: 'right' })

    // Filtros ativos
    const filterParts = []
    if (search)     filterParts.push(`ICAO: ${search}`)
    if (dateFrom)   filterParts.push(`De: ${dateFrom}`)
    if (dateTo)     filterParts.push(`Até: ${dateTo}`)
    if (aircraftId) {
      const ac = aircraftList.find(a => String(a.id) === String(aircraftId))
      if (ac) filterParts.push(`Aeronave: ${ac.registration}`)
    }
    if (filterParts.length) {
      doc.setFont('helvetica', 'italic')
      doc.setFontSize(7)
      doc.setTextColor(100, 160, 220)
      doc.text(`Filtros: ${filterParts.join('  |  ')}`, pageW - margin, 26, { align: 'right' })
    }

    // ── Tabela ─────────────────────────────────────────────────────────────
    // Larguras ajustadas para A4 retrato (182mm utilizáveis)
    const rows = allFlights.map(f => {
      const diffMin = flightDurationMinutes(f.departure_time, f.arrival_time)
      return [
        fmtDateBR(f.date),
        // "»" no lugar de "→": a Helvetica embutida do jsPDF é Latin-1 e não tem a seta
        `${f.origin_icao} » ${f.destination_icao}`,
        f.aircraft.registration,
        f.aircraft.model,
        `${fmtTimeHHMM(f.departure_time)}Z`,
        `${fmtTimeHHMM(f.arrival_time)}Z`,
        toHHMM(diffMin),
      ]
    })

    autoTable(doc, {
      startY: headerH + 4,
      margin: { left: margin, right: margin },
      head: [['Data', 'Rota', 'Matrícula', 'Modelo', 'Decolagem', 'Pouso', 'Tempo']],
      body: rows,
      foot: [['', `Total: ${totalFlights} voo${totalFlights !== 1 ? 's' : ''}`, '', '', '', '', toHHMM(totalMinutes)]],

      styles: {
        font: 'helvetica',
        fontSize: 8,
        cellPadding: 2.5,
        textColor: [220, 230, 240],
        fillColor: [10, 22, 40],
        lineColor: [30, 50, 80],
        lineWidth: 0.1,
      },
      headStyles: {
        fillColor: [30, 64, 120],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 8,
      },
      footStyles: {
        fillColor: [20, 40, 80],
        textColor: [150, 200, 255],
        fontStyle: 'bold',
        fontSize: 8,
      },
      alternateRowStyles: {
        fillColor: [14, 28, 52],
      },
      columnStyles: {
        0: { cellWidth: 22 },  // Data
        1: { cellWidth: 38 },  // Rota
        2: { cellWidth: 22 },  // Matrícula
        3: { cellWidth: 32 },  // Modelo
        4: { cellWidth: 20 },  // Decolagem
        5: { cellWidth: 20 },  // Pouso
        6: { cellWidth: 28, fontStyle: 'bold', textColor: [100, 200, 255] }, // Tempo
      },
      didDrawPage: (data) => {
        // Rodapé de página
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(7)
        doc.setTextColor(100, 100, 120)
        doc.text(
          `Página ${data.pageNumber} de ${doc.internal.getNumberOfPages()}`,
          pageW / 2, pageH - 6,
          { align: 'center' }
        )
      },
    })

    const fname = `logbook_${now.getFullYear()}${String(now.getMonth()+1).padStart(2,'0')}${String(now.getDate()).padStart(2,'0')}.pdf`
    doc.save(fname)
  }

  // ── Exportar CSV ───────────────────────────────────────────────────────────
  /* Colunas e linhas da exportação — mesmas no CSV e no Excel, num lugar só. */
  const COLUNAS = ['Data', 'Origem', 'Destino', 'Matricula', 'Modelo', 'Decolagem (UTC)', 'Pouso (UTC)', 'Tempo (HH:MM)']

  const linhasParaExportar = (voos) => voos.map(f => {
    const diffMin = flightDurationMinutes(f.departure_time, f.arrival_time)
    return [
      fmtDateBR(f.date),
      f.origin_icao,
      f.destination_icao,
      f.aircraft.registration,
      f.aircraft.model,
      `${fmtTimeHHMM(f.departure_time)}Z`,
      `${fmtTimeHHMM(f.arrival_time)}Z`,
      toHHMM(diffMin),
    ]
  })

  /* Todos os voos que casam com os filtros ativos, sem paginação. */
  const todosOsVoosFiltrados = () =>
    getFlights({ ...buildParams(), skip: 0, limit: 9999, sort_by: sortBy, sort_dir: sortDir })

  /* "logbook_20261221" — nome de arquivo das três exportações. */
  const nomeDoArquivo = () => {
    const d = new Date()
    return `logbook_${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`
  }

  const baixar = (blob, nome) => {
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = nome
    a.click()
    URL.revokeObjectURL(url)
  }

  const exportCSV = async () => {
    const allFlights = await todosOsVoosFiltrados()
    const header = COLUNAS
    const lines = linhasParaExportar(allFlights)
    // Separador ";" e BOM: é o que o Excel pt-BR espera (vírgula é decimal aqui)
    const esc = (v) => `"${String(v).replace(/"/g, '""')}"`
    const csv = '﻿' + [header, ...lines].map(row => row.map(esc).join(';')).join('\r\n')
    baixar(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `${nomeDoArquivo()}.csv`)
  }

  /*
   * Exportação em Excel (.xlsx).
   *
   * O CSV já abre no Excel, mas chega como texto puro: sem largura de coluna,
   * sem cabeçalho fixo, e com os horários virando outra coisa dependendo da
   * configuração regional da máquina. A planilha resolve isso de vez.
   *
   * O exceljs é grande (~900KB), então entra por import dinâmico: quem nunca
   * clica em Excel não baixa um byte dele.
   */
  const exportXLSX = async () => {
    setExportandoExcel(true)
    try {
      const [{ default: ExcelJS }, allFlights] = await Promise.all([
        import('exceljs'),
        todosOsVoosFiltrados(),
      ])

      const wb = new ExcelJS.Workbook()
      wb.creator = 'FlightLog Brasil'
      wb.created = new Date()
      const ws = wb.addWorksheet('Voos', {
        // Cabeçalho congelado: rolar 150 voos sem perder os nomes das colunas.
        views: [{ state: 'frozen', ySplit: 1 }],
      })

      ws.addRow(COLUNAS)
      for (const linha of linhasParaExportar(allFlights)) ws.addRow(linha)

      const cabecalho = ws.getRow(1)
      cabecalho.font = { bold: true, color: { argb: 'FFFFFFFF' } }
      cabecalho.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0C1F3D' } }
      cabecalho.alignment = { vertical: 'middle' }
      cabecalho.height = 20

      // Largura por coluna: o conteúdo mais longo, com um respiro e um teto.
      ws.columns.forEach((coluna, i) => {
        let maior = COLUNAS[i].length
        coluna.eachCell({ includeEmpty: false }, c => {
          maior = Math.max(maior, String(c.value ?? '').length)
        })
        coluna.width = Math.min(maior + 2, 28)
      })

      // Total das horas no rodapé — é o número que se procura num logbook.
      ws.addRow([])
      const total = ws.addRow(['Total', '', '', '', '', '', '', toHHMM(totalMinutes)])
      total.font = { bold: true }
      total.getCell(1).value = `Total (${allFlights.length} voo${allFlights.length !== 1 ? 's' : ''})`

      const buffer = await wb.xlsx.writeBuffer()
      baixar(
        new Blob([buffer], {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        }),
        `${nomeDoArquivo()}.xlsx`,
      )
    } catch {
      toast('Não consegui gerar a planilha. Tente novamente.', 'error')
    } finally {
      setExportandoExcel(false)
    }
  }

  // Qual voo está em confirmação — a mensagem precisa nomear o que some.
  const confirmVoo = flights.find(f => f.id === confirmId)

  // ── Ações ──────────────────────────────────────────────────────────────────
  const handleDelete = async () => {
    await deleteFlight(confirmId)
    setConfirmId(null)
    toast('Voo excluído.', 'warning')
    // Apagar um voo mexe na lista, na contagem e nas estatísticas: descarta tudo
    // que deriva de voos, senão o Dashboard mostraria o total antigo.
    invalidateCache('flights')
    invalidateCache('stats')
    invalidateCache('detailed-stats')
    invalidateCache('hours-by-year')
    invalidateCache('map-routes')
    await Promise.all([
      flightsQuery.refetch().catch(() => {}),
      countQuery.refetch().catch(() => {}),
    ])
  }

  const handleSort = (col) => {
    if (sortBy === col) {
      /*
       * `sortDir`, não uma função.
       *
       * Isto era `setSortDir(d => ...)`, no estilo do useState que havia aqui
       * antes de os filtros irem para a URL. `setFiltros` não recebe função:
       * ela era convertida em texto e ia parar na barra de endereços como
       * ?dir=(d)%20%3D%3E%20d%20%3D%3D%3D%20%22asc%22..., e inverter a ordem
       * simplesmente não funcionava.
       */
      setSortDir(sortDir === 'asc' ? 'desc' : 'asc')
    } else {
      setSortBy(col)
      setSortDir('desc')
    }
    setPage(1)
  }

  const clearFilters = () => {
    setFiltros({ busca: '', de: '', ate: '', aeronave: '' })
    setPage(1)
  }

  const activeCount = [search, dateFrom, dateTo, aircraftId].filter(Boolean).length
  const hasFilters = activeCount > 0

  /*
   * Filtro restaurado abre o painel, uma vez só.
   *
   * Não dá para decidir isso no estado inicial: na primeira renderização os
   * filtros ainda não voltaram da sessão. E não dá para deixar "aberto
   * enquanto houver filtro", senão o botão Filtros não fecharia nada. Então:
   * abre quando o primeiro filtro aparece, e daí em diante quem manda é a
   * pessoa — ver 22 de 82 voos sem enxergar o porquê é que não serve.
   */
  const jaAbriuPorFiltro = useRef(false)
  useEffect(() => {
    if (jaAbriuPorFiltro.current || !hasFilters) return
    jaAbriuPorFiltro.current = true
    setShowFilters(true)
  }, [hasFilters])

  /*
   * Os voos da página, fatiados por mês. A fatia respeita a ordem que veio do
   * servidor — não reordena nada, só insere as divisórias.
   */
  const gruposDoMes = useMemo(() => {
    if (sortBy !== 'date') return [{ chave: 'tudo', titulo: null, voos: flights, minutos: 0 }]

    const grupos = []
    for (const f of flights) {
      const chave = chaveMes(f.date)
      let grupo = grupos[grupos.length - 1]
      if (!grupo || grupo.chave !== chave) {
        grupo = { chave, titulo: fmtMesAno(f.date), voos: [], minutos: 0 }
        grupos.push(grupo)
      }
      grupo.voos.push(f)
      grupo.minutos += flightDurationMinutes(f.departure_time, f.arrival_time)
    }
    return grupos
  }, [flights, sortBy])

  const inputCls = "bg-background border border-white/10 rounded-lg px-3 py-1.5 text-white text-sm focus:outline-none focus:border-blue-500 placeholder-slate-500"
  const thCls = "px-5 py-3 text-left cursor-pointer select-none hover:text-white transition-colors whitespace-nowrap"

  return (
    <div className="p-4 md:p-8 space-y-5">

      {/* Cabeçalho */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Logbook</h1>
          {contagemPronta ? (
            <p className="text-slate-400 text-sm mt-1">
              {totalFlights} voo{totalFlights !== 1 ? 's' : ''} · Total {toHHMM(totalMinutes)}
            </p>
          ) : (
            <div
              className="h-5 w-40 mt-1 rounded bg-white/5 animate-pulse"
              role="status"
              aria-label="Contando os voos"
            />
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setShowFilters(v => !v)}
            className={`flex items-center gap-2 border px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
              hasFilters
                ? 'bg-blue-600/20 border-blue-500/30 text-blue-300'
                : 'bg-white/5 hover:bg-white/10 border-white/10 text-slate-300 hover:text-white'
            }`}
          >
            <SlidersHorizontal size={15} />
            Filtros{hasFilters ? ` (${activeCount})` : ''}
          </button>
          <button
            onClick={() => setImportOpen(true)}
            className="flex items-center gap-2 bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
          >
            <Upload size={15} /> Importar
          </button>
          <button
            onClick={exportCSV}
            disabled={totalFlights === 0}
            className="flex items-center gap-2 bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <FileDown size={15} /> CSV
          </button>
          <button
            onClick={exportXLSX}
            disabled={totalFlights === 0 || exportandoExcel}
            className="flex items-center gap-2 bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <FileSpreadsheet size={15} /> {exportandoExcel ? 'Gerando…' : 'Excel'}
          </button>
          <button
            onClick={exportPDF}
            disabled={totalFlights === 0}
            className="flex items-center gap-2 bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <FileDown size={15} /> PDF
          </button>
          <button
            onClick={() => navigate('/new-flight')}
            className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
          >
            + Novo Voo
          </button>
        </div>
      </div>

      {/* Barra de filtros — escondida por padrão, revelada pelo botão "Filtros" */}
      {showFilters && (
      <div className="bg-surface border border-white/10 rounded-xl p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">

          <div>
            <label className="text-xs text-slate-400 mb-1 block">Origem / Destino</label>
            <div className="relative">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-dim" />
              <input
                type="text"
                placeholder="Ex: SBBR"
                value={search}
                onChange={e => setSearch(e.target.value.toUpperCase())}
                maxLength={4}
                className={`${inputCls} pl-8 w-full`}
              />
            </div>
          </div>

          <div>
            <label className="text-xs text-slate-400 mb-1 block">Data início</label>
            <input
              type="date"
              value={dateFrom}
              onChange={e => setDateFrom(e.target.value)}
              className={`${inputCls} w-full`}
            />
          </div>

          <div>
            <label className="text-xs text-slate-400 mb-1 block">Data fim</label>
            <input
              type="date"
              value={dateTo}
              onChange={e => setDateTo(e.target.value)}
              className={`${inputCls} w-full`}
            />
          </div>

          <div>
            <label className="text-xs text-slate-400 mb-1 block">Aeronave</label>
            <select
              value={aircraftId}
              onChange={e => setAircraftId(e.target.value)}
              className={`${inputCls} w-full`}
            >
              <option value="">Todas</option>
              {aircraftList.map(ac => (
                <option key={ac.id} value={ac.id}>{aircraftLabel(ac)}</option>
              ))}
            </select>
          </div>

          {hasFilters && (
            <button
              onClick={clearFilters}
              className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-white bg-white/5 hover:bg-white/10 px-3 py-1.5 rounded-lg transition-colors self-end"
            >
              <X size={12} /> Limpar
            </button>
          )}
        </div>
      </div>
      )}

      {/* Tabela */}
      {loading ? (
        <LogbookSkeleton />
      ) : flights.length === 0 ? (
        <div className="bg-surface border border-white/10 rounded-xl p-12 text-center text-muted-dim">
          {hasFilters ? 'Nenhum voo encontrado com os filtros selecionados.' : 'Nenhum voo registrado ainda.'}
        </div>
      ) : (
      <>
        {/*
          Mobile: cartões agrupados por mês.

          Era uma fita contínua de cartões iguais: rolando 50 voos não dava
          para saber se ainda era dezembro. Os cabeçalhos de mês dão o ponto
          de referência, e cada um traz quantos voos e quantas horas tem —
          que é a pergunta que se faz ao olhar um mês do logbook.

          Só agrupa quando a lista está em ordem de data (o padrão). Ordenada
          por rota ou por aeronave, um cabeçalho de mês mentiria.
        */}
        <div className="md:hidden space-y-5">
          {gruposDoMes.map(grupo => (
            <section key={grupo.chave}>
              {grupo.titulo && (
                <div className="flex items-baseline justify-between px-1 mb-2">
                  <h2 className="text-sm font-semibold text-white">{grupo.titulo}</h2>
                  <span className="text-xs text-muted-dim font-mono">
                    {grupo.voos.length} · {toHHMM(grupo.minutos)}
                  </span>
                </div>
              )}
              <div className="space-y-2">
                {grupo.voos.map(f => (
                  <CartaoVoo key={f.id} voo={f} cidades={cidadePorIcao} comCidades />
                ))}
              </div>
            </section>
          ))}
          <div className="p-3 flex items-center justify-between text-xs text-slate-400 bg-surface border border-white/10 rounded-xl">
            <span>Total ({totalFlights} voo{totalFlights !== 1 ? 's' : ''})</span>
            <span className="font-mono text-white font-semibold">{toHHMM(totalMinutes)}</span>
          </div>
        </div>

        {/* Desktop: tabela */}
        <div className="hidden md:block bg-surface border border-white/10 rounded-xl overflow-auto">
          <table className="w-full text-sm min-w-[640px]">
            <thead>
              <tr className="border-b border-white/10 text-slate-400 text-xs uppercase tracking-wider">
                <th className={thCls} onClick={() => handleSort('date')}>
                  Data <SortIcon col="date" sortBy={sortBy} sortDir={sortDir} />
                </th>
                <th className={thCls} onClick={() => handleSort('origin')}>
                  Rota <SortIcon col="origin" sortBy={sortBy} sortDir={sortDir} />
                </th>
                <th className="px-5 py-3 text-left">Aeronave</th>
                <th className={thCls} onClick={() => handleSort('departure')}>
                  Decolagem <SortIcon col="departure" sortBy={sortBy} sortDir={sortDir} />
                </th>
                <th className={thCls} onClick={() => handleSort('arrival')}>
                  Pouso <SortIcon col="arrival" sortBy={sortBy} sortDir={sortDir} />
                </th>
                <th className="px-5 py-3 text-left">Tempo de Voo</th>
                <th className="px-5 py-3 text-left"></th>
              </tr>
            </thead>
            {/*
              Um <tbody> por mês, cada um com uma linha de cabeçalho.

              A divisória é uma linha da tabela, não um elemento solto entre
              tabelas: assim as colunas continuam alinhadas de ponta a ponta --
              com tabelas separadas, cada mês calcularia a largura das colunas
              pelo próprio conteúdo e o Logbook viraria uma escada.

              `colSpan={7}` acompanha as sete colunas do cabeçalho.
            */}
            {gruposDoMes.map(grupo => (
            <tbody key={grupo.chave}>
              {grupo.titulo && (
                <tr className="bg-white/[0.03]">
                  <th
                    scope="colgroup" colSpan={7}
                    className="px-5 py-2 text-left text-xs font-semibold text-white
                               border-y border-white/10"
                  >
                    {grupo.titulo}
                    <span className="ml-2 font-normal text-muted-dim font-mono">
                      · {grupo.voos.length} voo{grupo.voos.length !== 1 ? 's' : ''} · {toHHMM(grupo.minutos)}
                    </span>
                  </th>
                </tr>
              )}
              {grupo.voos.map(f => {
                const diffMin = flightDurationMinutes(f.departure_time, f.arrival_time)
                const depZ = fmtTimeHHMM(f.departure_time)
                const arrZ = fmtTimeHHMM(f.arrival_time)
                return (
                  <tr
                    key={f.id}
                    onClick={() => navigate(`/flight/${f.id}`)}
                    className="border-b border-white/5 hover:bg-white/5 transition-colors cursor-pointer"
                  >
                    <td className="px-5 py-3 text-slate-300 whitespace-nowrap">
                      {fmtDateBR(f.date)}
                    </td>
                    <td className="px-5 py-3 font-mono whitespace-nowrap">
                      <span className="text-blue-300">{f.origin_icao}</span>
                      <span className="text-muted-dim mx-1">→</span>
                      <span className="text-blue-300">{f.destination_icao}</span>
                    </td>
                    <td className="px-5 py-3 text-slate-300">{aircraftLabel(f.aircraft)}</td>
                    <td className="px-5 py-3 text-slate-400 font-mono text-xs">{depZ}Z</td>
                    <td className="px-5 py-3 text-slate-400 font-mono text-xs">{arrZ}Z</td>
                    <td className="px-5 py-3 text-white font-semibold font-mono">{toHHMM(diffMin)}</td>
                    <td className="px-5 py-3" onClick={e => e.stopPropagation()}>
                      <div className="flex gap-2">
                        <button
                          onClick={() => navigate(`/edit-flight/${f.id}`)}
                          title={`Editar ${f.origin_icao} → ${f.destination_icao}`}
                          aria-label={`Editar o voo ${f.origin_icao} para ${f.destination_icao} de ${fmtDateBR(f.date)}`}
                          className="text-slate-400 hover:text-blue-400 transition-colors"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          onClick={() => setConfirmId(f.id)}
                          title={`Excluir ${f.origin_icao} → ${f.destination_icao}`}
                          aria-label={`Excluir o voo ${f.origin_icao} para ${f.destination_icao} de ${fmtDateBR(f.date)}`}
                          className="text-slate-400 hover:text-red-400 transition-colors"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
            ))}

            {/* Rodapé com totais */}
            <tfoot>
              <tr className="border-t border-white/10 bg-white/5 text-xs text-slate-400 font-medium">
                <td className="px-5 py-2" colSpan={5}>
                  Total ({totalFlights} voo{totalFlights !== 1 ? 's' : ''})
                </td>
                <td className="px-5 py-2 font-mono text-white font-semibold">{toHHMM(totalMinutes)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      </>
      )}

      {/* Modal de confirmação de exclusão */}
      <ImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={(r) => {
          const partes = [`${r.criados} voo${r.criados !== 1 ? 's' : ''} importado${r.criados !== 1 ? 's' : ''}`]
          if (r.duplicados) partes.push(`${r.duplicados} já existia${r.duplicados !== 1 ? 'm' : ''}`)
          if (r.erros) partes.push(`${r.erros} com erro`)
          toast(partes.join(' · '), r.criados ? 'success' : 'warning')
          flightsQuery.refetch().catch(() => {})
          countQuery.refetch().catch(() => {})
        }}
      />

      <ConfirmModal
        open={confirmId !== null}
        title="Excluir voo"
        message={confirmVoo
          ? `Excluir o voo ${confirmVoo.origin_icao} → ${confirmVoo.destination_icao} de ${fmtDateBR(confirmVoo.date)}? Esta ação não pode ser desfeita.`
          : 'Esta ação não pode ser desfeita. Deseja continuar?'}
        onConfirm={handleDelete}
        onCancel={() => setConfirmId(null)}
      />

      {/* Paginação */}
      {totalPages > 1 && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between text-sm">
          <span className="text-muted-dim text-xs sm:text-sm">
            Página {page} de {totalPages} · {totalFlights} voos
          </span>
          <div className="flex gap-1.5 flex-wrap">
            <button onClick={() => setPage(1)} disabled={page === 1}
              className="px-2.5 py-1.5 rounded-lg bg-white/5 text-slate-400 hover:bg-white/10 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors">«</button>
            <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}
              className="px-2.5 py-1.5 rounded-lg bg-white/5 text-slate-400 hover:bg-white/10 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors">‹</button>

            {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
              const start = Math.max(1, Math.min(page - 2, totalPages - 4))
              const pg = start + i
              return (
                <button key={pg} onClick={() => setPage(pg)}
                  className={`px-2.5 py-1.5 rounded-lg transition-colors ${
                    pg === page ? 'bg-blue-600 text-white' : 'bg-white/5 text-slate-400 hover:bg-white/10 hover:text-white'
                  }`}>{pg}</button>
              )
            })}

            <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages}
              className="px-2.5 py-1.5 rounded-lg bg-white/5 text-slate-400 hover:bg-white/10 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors">›</button>
            <button onClick={() => setPage(totalPages)} disabled={page === totalPages}
              className="px-2.5 py-1.5 rounded-lg bg-white/5 text-slate-400 hover:bg-white/10 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors">»</button>
          </div>
        </div>
      )}
    </div>
  )
}
