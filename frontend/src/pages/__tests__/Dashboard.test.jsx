import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { __resetCache } from '../../hooks/useCachedQuery'

// A API é mockada: o teste é sobre o que a tela mostra, não sobre a rede.
vi.mock('../../api', () => ({
  getStats: vi.fn(),
  getFlights: vi.fn(),
}))
vi.mock('../../components/Toast', () => ({ useToast: () => () => {} }))

import { getStats, getFlights } from '../../api'
import Dashboard from '../Dashboard'

const renderDashboard = () =>
  render(<MemoryRouter><Dashboard /></MemoryRouter>)

describe('Dashboard — composição das horas', () => {
  beforeEach(() => {
    __resetCache()
    vi.clearAllMocks()
    getFlights.mockResolvedValue([])
  })

  it('explica a soma quando há horas anteriores', async () => {
    // O caso reportado: 330:55 no Dashboard contra 202:15 no Logbook.
    getStats.mockResolvedValue({
      total_flights: 82,
      total_block_hours: 330.9167,    // 330:55
      logged_block_hours: 202.25,     // 202:15
      prior_hours: 128.6667,          // 128:40
      unique_airports: 23,
      unique_aircraft: 10,
    })

    renderDashboard()

    await waitFor(() => expect(screen.getByText('330:55')).toBeInTheDocument())
    // A explicação precisa citar as duas parcelas, senão a divergência com o
    // Logbook continua sem resposta na tela.
    expect(screen.getByText(/202:15 registradas/)).toBeInTheDocument()
    expect(screen.getByText(/128:40/)).toBeInTheDocument()
  })

  it('leva às Configurações, onde as horas anteriores são editadas', async () => {
    getStats.mockResolvedValue({
      total_flights: 1, total_block_hours: 110, logged_block_hours: 10,
      prior_hours: 100, unique_airports: 1, unique_aircraft: 1,
    })

    renderDashboard()

    await waitFor(() => expect(screen.getByRole('link', { name: 'anteriores' })).toBeInTheDocument())
    expect(screen.getByRole('link', { name: 'anteriores' })).toHaveAttribute('href', '/settings')
  })

  it('sem horas anteriores não mostra explicação nenhuma', async () => {
    getStats.mockResolvedValue({
      total_flights: 5, total_block_hours: 20, logged_block_hours: 20,
      prior_hours: 0, unique_airports: 3, unique_aircraft: 2,
    })

    renderDashboard()

    await waitFor(() => expect(screen.getByText('20:00')).toBeInTheDocument())
    // Sem arrasto os totais batem com o Logbook; a frase seria ruído.
    expect(screen.queryByText(/registradas/)).not.toBeInTheDocument()
  })

  it('identifica a aeronave com matrícula e modelo, igual às outras telas', async () => {
    getStats.mockResolvedValue({
      total_flights: 1, total_block_hours: 3, logged_block_hours: 3,
      prior_hours: 0, unique_airports: 2, unique_aircraft: 1,
    })
    getFlights.mockResolvedValue([{
      id: 1,
      date: '2026-06-10T00:00:00Z',
      origin_icao: 'SBBR',
      destination_icao: 'SBCY',
      departure_time: '2026-06-10T18:50:00Z',
      arrival_time: '2026-06-10T21:50:00Z',
      aircraft: { registration: '2720', model: 'C-98A' },
    }])

    renderDashboard()

    await waitFor(() => expect(screen.getByText('2720 · C-98A')).toBeInTheDocument())
  })
})
