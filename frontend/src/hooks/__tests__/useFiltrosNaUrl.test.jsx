import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { useFiltrosNaUrl } from '../useFiltrosNaUrl'

/*
 * Logbook e Mapa perdiam os filtros ao sair e voltar. A URL guarda o estado
 * desta navegação; a sessão faz o filtro sobreviver a um clique no menu, que
 * leva para a rota pelada.
 */

let definirExterno

function Tela() {
  const [filtros, definir] = useFiltrosNaUrl('teste', { busca: '', ano: 'todos' })
  definirExterno = definir
  return <p data-testid="valores">{JSON.stringify(filtros)}</p>
}

const valores = () => JSON.parse(screen.getByTestId('valores').textContent)

describe('useFiltrosNaUrl', () => {
  beforeEach(() => sessionStorage.clear())

  it('usa os padrões quando não há nada na URL nem na sessão', () => {
    render(<MemoryRouter initialEntries={['/x']}><Tela /></MemoryRouter>)
    expect(valores()).toEqual({ busca: '', ano: 'todos' })
  })

  it('lê o que veio na URL', () => {
    render(<MemoryRouter initialEntries={['/x?busca=SBBR']}><Tela /></MemoryRouter>)
    expect(valores().busca).toBe('SBBR')
  })

  it('guarda na sessão o que chegou pela URL', () => {
    render(<MemoryRouter initialEntries={['/x?busca=SBBR']}><Tela /></MemoryRouter>)
    expect(JSON.parse(sessionStorage.getItem('flightlog:filtros:teste')).busca).toBe('SBBR')
  })

  it('restaura da sessão ao chegar sem parâmetro nenhum', () => {
    sessionStorage.setItem('flightlog:filtros:teste', JSON.stringify({ busca: 'SBCT', ano: '2025' }))
    render(<MemoryRouter initialEntries={['/x']}><Tela /></MemoryRouter>)
    expect(valores()).toEqual({ busca: 'SBCT', ano: '2025' })
  })

  it('valor igual ao padrão não suja a URL nem a memória', () => {
    render(<MemoryRouter initialEntries={['/x?busca=SBBR']}><Tela /></MemoryRouter>)
    act(() => definirExterno({ busca: '' }))
    expect(valores().busca).toBe('')
    expect(JSON.parse(sessionStorage.getItem('flightlog:filtros:teste')).busca).toBe('')
  })
})
