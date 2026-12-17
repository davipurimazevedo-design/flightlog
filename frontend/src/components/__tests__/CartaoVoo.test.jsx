import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import CartaoVoo from '../CartaoVoo'

const voo = {
  id: 42,
  date: '2026-12-16T00:00:00Z',
  origin_icao: 'SBCG',
  destination_icao: 'SBBR',
  departure_time: '2026-12-16T14:15:00Z',
  arrival_time: '2026-12-16T17:35:00Z',
  role: 'SIC',
  flight_rules: 'IFR',
  day_night: 'Diurno',
  aircraft: { registration: '2720', model: 'C-98A' },
}

const montar = (props = {}) =>
  render(<MemoryRouter><CartaoVoo voo={voo} {...props} /></MemoryRouter>)

describe('CartaoVoo', () => {
  it('mostra a rota, a duração e a aeronave no formato padrão', () => {
    montar()
    expect(screen.getByText('SBCG')).toBeInTheDocument()
    expect(screen.getByText('SBBR')).toBeInTheDocument()
    expect(screen.getByText('03:20')).toBeInTheDocument()
    expect(screen.getByText('2720 · C-98A')).toBeInTheDocument()
  })

  it('o cartão inteiro leva ao detalhe do voo', () => {
    montar()
    const link = screen.getByRole('link', { name: /Abrir voo SBCG para SBBR/ })
    expect(link).toHaveAttribute('href', '/flight/42')
  })

  it('PIC ganha o amarelo da marca; SIC fica neutro', () => {
    const { unmount } = montar()
    expect(screen.getByText('SIC').className).not.toMatch(/gold/)
    unmount()

    render(<MemoryRouter><CartaoVoo voo={{ ...voo, role: 'PIC' }} /></MemoryRouter>)
    expect(screen.getByText('PIC').className).toMatch(/gold/)
  })

  it('não cria chip para "Diurno" — só o noturno é notícia', () => {
    montar()
    expect(screen.queryByText('Diurno')).not.toBeInTheDocument()

    render(<MemoryRouter><CartaoVoo voo={{ ...voo, day_night: 'Noturno' }} /></MemoryRouter>)
    expect(screen.getByText('Noturno')).toBeInTheDocument()
  })

  it('mostra horários Z por padrão e cidades quando pedido', () => {
    const { unmount } = montar()
    expect(screen.getByText('14:15Z → 17:35Z')).toBeInTheDocument()
    unmount()

    render(
      <MemoryRouter>
        <CartaoVoo voo={voo} comCidades cidades={{ SBCG: 'Campo Grande', SBBR: 'Brasília' }} />
      </MemoryRouter>,
    )
    expect(screen.getByText('Campo Grande → Brasília')).toBeInTheDocument()
    expect(screen.queryByText('14:15Z → 17:35Z')).not.toBeInTheDocument()
  })

  it('sem cidade conhecida, cai nos horários em vez de mostrar vazio', () => {
    montar({ comCidades: true, cidades: { SBCG: 'Campo Grande' } })
    expect(screen.getByText('14:15Z → 17:35Z')).toBeInTheDocument()
  })
})
