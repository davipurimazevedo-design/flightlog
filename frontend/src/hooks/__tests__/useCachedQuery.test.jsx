import { describe, it, expect, beforeEach, vi } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'
import { useCachedQuery, invalidateCache, __resetCache } from '../useCachedQuery'

describe('useCachedQuery', () => {
  beforeEach(() => __resetCache())

  it('na primeira visita mostra loading e depois o dado', async () => {
    const fetcher = vi.fn().mockResolvedValue(['voo'])
    const { result } = renderHook(() => useCachedQuery('flights', fetcher))

    expect(result.current.loading).toBe(true)
    expect(result.current.data).toBeUndefined()

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.data).toEqual(['voo'])
  })

  it('na revisita entrega o cache sem passar por loading', async () => {
    const fetcher = vi.fn().mockResolvedValue(['voo'])
    const primeira = renderHook(() => useCachedQuery('flights', fetcher))
    await waitFor(() => expect(primeira.result.current.loading).toBe(false))
    primeira.unmount()

    // Este é o ponto da fase 1: nada de "Carregando..." de novo.
    const segunda = renderHook(() => useCachedQuery('flights', fetcher))
    expect(segunda.result.current.loading).toBe(false)
    expect(segunda.result.current.data).toEqual(['voo'])
  })

  it('compartilha uma requisição só entre duas telas simultâneas', async () => {
    const fetcher = vi.fn().mockResolvedValue(['voo'])
    const a = renderHook(() => useCachedQuery('flights', fetcher))
    const b = renderHook(() => useCachedQuery('flights', fetcher))

    await waitFor(() => expect(a.result.current.loading).toBe(false))
    await waitFor(() => expect(b.result.current.loading).toBe(false))
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('chaves diferentes não se misturam', async () => {
    const fetcher = vi.fn((x) => Promise.resolve(x))
    const a = renderHook(() => useCachedQuery('flights:1', () => fetcher('pagina1')))
    await waitFor(() => expect(a.result.current.data).toBe('pagina1'))

    const b = renderHook(() => useCachedQuery('flights:2', () => fetcher('pagina2')))
    await waitFor(() => expect(b.result.current.data).toBe('pagina2'))
    expect(a.result.current.data).toBe('pagina1')
  })

  it('invalidateCache por prefixo força buscar de novo', async () => {
    const fetcher = vi.fn().mockResolvedValue(['voo'])
    const primeira = renderHook(() => useCachedQuery('flights:todos', fetcher))
    await waitFor(() => expect(primeira.result.current.loading).toBe(false))
    primeira.unmount()

    act(() => invalidateCache('flights'))

    const segunda = renderHook(() => useCachedQuery('flights:todos', fetcher))
    expect(segunda.result.current.loading).toBe(true)
    await waitFor(() => expect(segunda.result.current.loading).toBe(false))
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('erro na primeira busca sai do loading e reporta', async () => {
    const fetcher = vi.fn().mockRejectedValue(new Error('rede caiu'))
    const { result } = renderHook(() => useCachedQuery('flights', fetcher))

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.error).toBeInstanceOf(Error)
    expect(result.current.data).toBeUndefined()
  })

  it('enabled=false não busca nada e não fica preso em loading', () => {
    const fetcher = vi.fn()
    const { result } = renderHook(() => useCachedQuery('flights', fetcher, { enabled: false }))

    expect(fetcher).not.toHaveBeenCalled()
    expect(result.current.loading).toBe(false)
  })

  it('refetch revalida por cima do dado visível, sem voltar ao loading', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(['antigo'])
      .mockResolvedValueOnce(['novo'])
    const { result } = renderHook(() => useCachedQuery('flights', fetcher))
    await waitFor(() => expect(result.current.data).toEqual(['antigo']))

    await act(async () => { await result.current.refetch() })

    expect(result.current.loading).toBe(false)
    expect(result.current.data).toEqual(['novo'])
  })
})
