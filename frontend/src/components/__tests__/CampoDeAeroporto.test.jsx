import { useState } from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'

vi.mock('../../api', () => ({ searchAirports: vi.fn() }))
import { searchAirports } from '../../api'
import CampoDeAeroporto from '../CampoDeAeroporto'

const SUGESTOES = [
  { icao: 'SBBE', city: 'Belém', name: 'Val de Cans' },
  { icao: 'SBBH', city: 'Belo Horizonte', name: 'Pampulha' },
  { icao: 'SBBR', city: 'Brasília', name: 'Juscelino Kubitschek' },
]

/* O componente é controlado: quem o usa guarda o texto. O teste faz esse papel. */
function montar({ valor = '', estado = 'vazio' } = {}) {
  const aoMudar = vi.fn()
  function Hospedeiro() {
    const [v, setV] = useState(valor)
    return (
      <CampoDeAeroporto
        rotulo="Origem (ICAO)" placeholder="SBGR"
        valor={v} aoMudar={t => { aoMudar(t); setV(t) }}
        estado={estado} classeRotulo="" classeInput=""
      />
    )
  }
  render(<Hospedeiro />)
  return { aoMudar }
}

const campo = () => screen.getByRole('combobox')
const digitar = texto => fireEvent.change(campo(), { target: { value: texto } })
const tecla = key => fireEvent.keyDown(campo(), { key })

async function abrirLista() {
  digitar('SBB')
  await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(3), { timeout: 2500 })
}

describe('CampoDeAeroporto', () => {
  beforeEach(() => {
    vi.mocked(searchAirports).mockReset()
    vi.mocked(searchAirports).mockResolvedValue(SUGESTOES)
  })

  it('não abre a lista sozinha quando o campo já vem preenchido', async () => {
    // O pré-preenchimento de "próxima perna" chega com a origem escrita; a
    // lista abria em cima dos horários assim que a tela montava.
    montar({ valor: 'SBSV' })
    await new Promise(r => setTimeout(r, 600))
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(searchAirports).not.toHaveBeenCalled()
  })

  it('fecha a lista com Esc', async () => {
    montar()
    await abrirLista()
    tecla('Escape')
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument())
  })

  it('fecha a lista ao clicar fora', async () => {
    montar()
    await abrirLista()
    fireEvent.mouseDown(document.body)
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument())
  })

  it('anda pela lista com as setas e escolhe com Enter', async () => {
    const { aoMudar } = montar()
    await abrirLista()
    tecla('ArrowDown'); tecla('ArrowDown')
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent('SBBH')
    tecla('ArrowUp')
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent('SBBE')
    tecla('Enter')
    expect(aoMudar).toHaveBeenLastCalledWith('SBBE')
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument())
  })

  it('dá a volta na lista com a seta para baixo no último item', async () => {
    montar()
    await abrirLista()
    for (let i = 0; i < 4; i++) tecla('ArrowDown')
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent('SBBE')
  })

  it('escreve em maiúsculas o que for digitado', async () => {
    const { aoMudar } = montar()
    digitar('sbbr')
    expect(aoMudar).toHaveBeenLastCalledWith('SBBR')
  })

  it('mostra o código recusado quando o aeroporto não existe', () => {
    montar({ valor: 'BRAS', estado: 'nao-encontrado' })
    expect(screen.getByText('Aeroporto não encontrado: BRAS')).toBeInTheDocument()
    expect(campo()).toHaveAttribute('aria-invalid', 'true')
  })

  it('não acusa erro enquanto ainda está verificando', () => {
    montar({ valor: 'SBBR', estado: 'verificando' })
    expect(screen.queryByText(/não encontrado/)).not.toBeInTheDocument()
  })
})
