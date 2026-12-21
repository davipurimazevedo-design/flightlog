import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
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

  it('não apaga o filtro guardado ao sair da tela', async () => {
    /*
     * Ao navegar para fora, a tela ainda renderiza uma vez com a localização
     * NOVA antes de desmontar. Nesse render a URL não tem mais os parâmetros
     * dela, e o efeito que grava escrevia os padrões por cima do que acabara
     * de ser guardado -- o Mapa voltava sempre em "Tudo".
     */
    render(
      <MemoryRouter initialEntries={['/tela?busca=SBBR']}>
        <Routes>
          <Route path="/tela" element={<><Tela /><Link to="/outra">sair</Link></>} />
          <Route path="/outra" element={<p>outra tela</p>} />
        </Routes>
      </MemoryRouter>,
    )
    expect(valores()).toEqual({ busca: 'SBBR', ano: 'todos' })

    await act(async () => { screen.getByText('sair').click() })
    expect(screen.getByText('outra tela')).toBeInTheDocument()

    const guardado = JSON.parse(sessionStorage.getItem('flightlog:filtros:teste'))
    expect(guardado.busca).toBe('SBBR')
  })

  it('recusa uma função como valor, em vez de gravá-la na URL', () => {
    // Era o bug da inversão de ordem do Logbook: setSortDir(d => ...) virava
    // ?dir=(d)%20%3D%3E%20... e inverter simplesmente não funcionava.
    render(<MemoryRouter initialEntries={['/x']}><Tela /></MemoryRouter>)
    expect(() => definirExterno({ busca: b => b + 'x' }))
      .toThrow(/não aceita atualização funcional/)
  })
})
