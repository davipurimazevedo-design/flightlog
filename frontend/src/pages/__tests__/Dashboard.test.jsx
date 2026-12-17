import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { __resetCache } from '../../hooks/useCachedQuery'

// A API é mockada: o teste é sobre o que a tela mostra, não sobre a rede.
vi.mock('../../api', () => ({
  getStats: vi.fn(),
  getFlights: vi.fn(),
  getDetailedStats: vi.fn(),
}))
vi.mock('../../components/Toast', () => ({ useToast: () => () => {} }))
vi.mock('../../context/AuthContext', () => ({ useAuth: vi.fn(() => ({ profile: null })) }))

import { getStats, getFlights, getDetailedStats } from '../../api'
import { useAuth } from '../../context/AuthContext'
import Dashboard from '../Dashboard'

const renderDashboard = () =>
  render(<MemoryRouter><Dashboard /></MemoryRouter>)

const STATS_BASE = {
  total_flights: 1, total_block_hours: 3, logged_block_hours: 3,
  prior_hours: 0, unique_airports: 2, unique_aircraft: 1, unique_routes: 1,
}

describe('Dashboard — número-herói e composição das horas', () => {
  beforeEach(() => {
    __resetCache()
    vi.clearAllMocks()
    useAuth.mockReturnValue({ profile: null })
    getFlights.mockResolvedValue([])
    // Os resumos são complemento: por padrão vazios, cada teste liga o que precisa.
    getDetailedStats.mockResolvedValue({ summary: null, hours_by_month: [] })
  })

  it('explica a soma quando há horas anteriores', async () => {
    // O caso reportado: 330:55 no Dashboard contra 202:15 no Logbook.
    getStats.mockResolvedValue({
      ...STATS_BASE,
      total_flights: 82,
      total_block_hours: 330.9167,    // 330:55
      logged_block_hours: 202.25,     // 202:15
      prior_hours: 128.6667,          // 128:40
    })

    renderDashboard()

    await waitFor(() => expect(screen.getByText('330:55')).toBeInTheDocument())
    // A explicação precisa citar as duas parcelas, senão a divergência com o
    // Logbook continua sem resposta na tela.
    expect(screen.getByText(/202:15 registradas/)).toBeInTheDocument()
    expect(screen.getByText(/128:40/)).toBeInTheDocument()
    expect(screen.getByText(/82 voos/)).toBeInTheDocument()
  })

  it('leva às Configurações, onde as horas anteriores são editadas', async () => {
    getStats.mockResolvedValue({ ...STATS_BASE, total_block_hours: 110, logged_block_hours: 10, prior_hours: 100 })

    renderDashboard()

    await waitFor(() => expect(screen.getByRole('link', { name: 'anteriores' })).toBeInTheDocument())
    expect(screen.getByRole('link', { name: 'anteriores' })).toHaveAttribute('href', '/settings')
  })

  it('sem horas anteriores mostra só a contagem de voos', async () => {
    getStats.mockResolvedValue({ ...STATS_BASE, total_flights: 5, total_block_hours: 20, logged_block_hours: 20 })

    renderDashboard()

    await waitFor(() => expect(screen.getByText('20:00')).toBeInTheDocument())
    // Sem arrasto os totais batem com o Logbook; a frase seria ruído.
    expect(screen.queryByText(/registradas/)).not.toBeInTheDocument()
    expect(screen.getByText('5 voos')).toBeInTheDocument()
  })

  it('saúda pelo primeiro nome, e sem nome cadastrado só saúda', async () => {
    getStats.mockResolvedValue(STATS_BASE)
    useAuth.mockReturnValue({ profile: { full_name: 'Davi Purim Azevedo' } })

    const { unmount } = renderDashboard()
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/, Davi!$/))
    unmount()

    __resetCache()
    useAuth.mockReturnValue({ profile: { full_name: '', email: 'piloto@x.z' } })
    renderDashboard()
    // Melhor "Boa tarde!" do que saudar o trecho antes do @ do e-mail.
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 }).textContent).not.toMatch(/piloto/))
  })
})

describe('Dashboard — cartões e voos recentes', () => {
  const voo = {
    id: 42,
    date: '2026-06-10T00:00:00Z',
    origin_icao: 'SBBR',
    destination_icao: 'SBCY',
    departure_time: '2026-06-10T18:50:00Z',
    arrival_time: '2026-06-10T21:50:00Z',
    aircraft: { registration: '2720', model: 'C-98A' },
  }

  beforeEach(() => {
    __resetCache()
    vi.clearAllMocks()
    useAuth.mockReturnValue({ profile: null })
    getStats.mockResolvedValue(STATS_BASE)
    getFlights.mockResolvedValue([voo])
    getDetailedStats.mockResolvedValue({ summary: null, hours_by_month: [] })
  })

  it('o voo recente usa o cartão e abre o detalhe', async () => {
    renderDashboard()

    const link = await screen.findByRole('link', { name: /Abrir voo SBBR para SBCY/ })
    expect(link).toHaveAttribute('href', '/flight/42')
    // Mesmo formato de aeronave das outras telas.
    expect(screen.getByText('2720 · C-98A')).toBeInTheDocument()
  })

  it('mostra as horas do ano, da mesma fonte que Estatísticas', async () => {
    const ano = new Date().getFullYear()
    // 54,25 h = 54:15. /flights/hours-by-year devolveria 54,2 (54:12) por
    // arredondar a uma casa; o cartão usa o resumo, igual a Estatísticas.
    getDetailedStats.mockResolvedValue({
      summary: { total_hours: 54.25, total_flights: 25, prior_hours: 0 },
      hours_by_month: [],
    })

    renderDashboard()

    expect(await screen.findByText('54:15')).toBeInTheDocument()
    expect(screen.getByText(`em ${ano} · 25 voos`)).toBeInTheDocument()
  })

  it('o cartão do mapa conta ROTAS, não aeronaves', async () => {
    // O mapa agrupa ida e volta como uma rota só. Se este cartão mostrasse
    // unique_aircraft (como mostrava antes), o número não teria relação
    // nenhuma com o que o mapa desenha.
    getStats.mockResolvedValue({ ...STATS_BASE, unique_airports: 33, unique_aircraft: 10, unique_routes: 49 })

    renderDashboard()

    await waitFor(() => expect(screen.getByText('49')).toBeInTheDocument())
    expect(screen.getByText(/rotas · mapa/)).toBeInTheDocument()
    expect(screen.queryByText('10')).not.toBeInTheDocument()
  })

  it('resumo do ano que falha não derruba o Dashboard', async () => {
    // Os resumos são complemento: o essencial (stats + voos) tem que aparecer.
    getDetailedStats.mockRejectedValue(new Error('timeout'))

    renderDashboard()

    expect(await screen.findByText('Voos recentes')).toBeInTheDocument()
    expect(screen.getByText('SBBR')).toBeInTheDocument()
  })
})
