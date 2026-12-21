import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'

vi.mock('../../api', () => ({ getAirport: vi.fn() }))
import { getAirport } from '../../api'
import { useIcaoExiste, marcarIcaoConhecido, __limparIcaosConhecidos } from '../useIcaoExiste'

describe('useIcaoExiste', () => {
  beforeEach(() => {
    __limparIcaosConhecidos()
    vi.mocked(getAirport).mockReset()
  })

  it('não pergunta nada enquanto o campo está vazio', () => {
    const { result } = renderHook(() => useIcaoExiste(''))
    expect(result.current).toBe('vazio')
    expect(getAirport).not.toHaveBeenCalled()
  })

  it('não pergunta por texto que não tem cara de ICAO', () => {
    const { result } = renderHook(() => useIcaoExiste('BRASIL'))
    expect(result.current).toBe('formato')
    expect(getAirport).not.toHaveBeenCalled()
  })

  it('confirma um código que existe', async () => {
    vi.mocked(getAirport).mockResolvedValue({ icao: 'SBBR' })
    const { result } = renderHook(() => useIcaoExiste('SBBR'))
    await waitFor(() => expect(result.current).toBe('existe'))
  })

  it('reprova "BRAS": tem o formato de ICAO, mas não existe', async () => {
    // É este o caso que passava batido: quatro caracteres, dois primeiros
    // letras, e o voo era salvo apontando para um aeroporto inventado.
    vi.mocked(getAirport).mockRejectedValue({ response: { status: 404 } })
    const { result } = renderHook(() => useIcaoExiste('BRAS'))
    await waitFor(() => expect(result.current).toBe('nao-encontrado'))
  })

  it('não condena um código quando quem falhou foi a rede', async () => {
    vi.mocked(getAirport).mockRejectedValue(new Error('Network Error'))
    const { result } = renderHook(() => useIcaoExiste('SBGR'))
    await waitFor(() => expect(getAirport).toHaveBeenCalled())
    // Sem resposta do servidor não dá para dizer que não existe: segue
    // "verificando" e a próxima tecla tenta de novo.
    expect(result.current).toBe('verificando')
  })

  it('aceita de graça o código que veio da lista de sugestões', () => {
    marcarIcaoConhecido('sbsp')
    const { result } = renderHook(() => useIcaoExiste('SBSP'))
    expect(result.current).toBe('existe')
    expect(getAirport).not.toHaveBeenCalled()
  })

  it('pergunta uma vez só pelo mesmo código', async () => {
    vi.mocked(getAirport).mockResolvedValue({ icao: 'SBBR' })
    const a = renderHook(() => useIcaoExiste('SBBR'))
    await waitFor(() => expect(a.result.current).toBe('existe'))
    renderHook(() => useIcaoExiste('SBBR'))
    expect(getAirport).toHaveBeenCalledTimes(1)
  })
})
