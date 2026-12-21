import { describe, it, expect, beforeEach, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import {
  useCachedQuery, invalidateCache, configurarPersistencia,
  limparPersistencia, __resetCache,
} from '../useCachedQuery'

/**
 * O cache em disco é o que faz o app mostrar dados sem conexão. O risco que
 * esses testes guardam é de privacidade: o localStorage sobrevive ao logout,
 * então sem escopo por usuário um segundo piloto no mesmo navegador veria os
 * voos do primeiro.
 */
describe('persistência do cache', () => {
  beforeEach(() => {
    __resetCache()
    localStorage.clear()
  })

  const renderizar = (chave, fetcher) =>
    renderHook(() => useCachedQuery(chave, fetcher))

  /*
   * Portal cativo de wi-fi: responde 200 com HTML para qualquer requisição.
   * O app gravava esse HTML como se fosse dado e quebrava em toda abertura,
   * inclusive depois de a conexão normalizar -- o lixo ficava no disco.
   */
  it('descarta do disco o que nao e objeto nem lista', async () => {
    localStorage.setItem(
      'flightlog:cache:piloto-1:flights:count:{}',
      JSON.stringify({ data: '<!doctype html><html>portal de wifi</html>', ts: Date.now() }),
    )

    configurarPersistencia('piloto-1')

    expect(localStorage.getItem('flightlog:cache:piloto-1:flights:count:{}')).toBeNull()
  })

  it('mantem no disco o que e dado de verdade', async () => {
    const k = 'flightlog:cache:piloto-1:stats'
    localStorage.setItem(k, JSON.stringify({ data: { total: 10 }, ts: Date.now() }))

    configurarPersistencia('piloto-1')

    expect(JSON.parse(localStorage.getItem(k)).data).toEqual({ total: 10 })
  })

  it('grava em disco sob o escopo do usuário', async () => {
    configurarPersistencia('piloto-1')
    const { result } = renderizar('stats', () => Promise.resolve({ total: 10 }))
    await waitFor(() => expect(result.current.data).toEqual({ total: 10 }))

    const k = 'flightlog:cache:piloto-1:stats'
    expect(JSON.parse(localStorage.getItem(k)).data).toEqual({ total: 10 })
  })

  it('não grava nada enquanto não há usuário', async () => {
    const { result } = renderizar('stats', () => Promise.resolve({ total: 10 }))
    await waitFor(() => expect(result.current.data).toEqual({ total: 10 }))
    expect(Object.keys(localStorage)).toHaveLength(0)
  })

  it('reidrata o que ficou do acesso anterior, sem passar por loading', async () => {
    localStorage.setItem('flightlog:cache:piloto-1:stats',
      JSON.stringify({ data: { total: 42 }, ts: Date.now() }))
    __resetCache()
    configurarPersistencia('piloto-1')

    const fetcher = vi.fn(() => Promise.resolve({ total: 43 }))
    const { result } = renderizar('stats', fetcher)

    // O dado do disco aparece já na primeira renderização.
    expect(result.current.loading).toBe(false)
    expect(result.current.data).toEqual({ total: 42 })
    // E revalida em segundo plano.
    await waitFor(() => expect(result.current.data).toEqual({ total: 43 }))
  })

  it('descarta o que está em disco há mais de uma semana', () => {
    const oitoDias = Date.now() - 8 * 24 * 60 * 60 * 1000
    localStorage.setItem('flightlog:cache:piloto-1:stats',
      JSON.stringify({ data: { total: 42 }, ts: oitoDias }))
    __resetCache()
    configurarPersistencia('piloto-1')

    expect(localStorage.getItem('flightlog:cache:piloto-1:stats')).toBeNull()
  })

  it('um usuário não alcança o escopo do outro', async () => {
    configurarPersistencia('piloto-1')
    const { result } = renderizar('stats', () => Promise.resolve({ total: 10 }))
    await waitFor(() => expect(result.current.data).toEqual({ total: 10 }))

    // Chega o segundo piloto.
    __resetCache()
    configurarPersistencia('piloto-2')
    const segundo = renderizar('stats', () => Promise.resolve({ total: 99 }))

    // Nada do primeiro aparece, nem por um instante.
    expect(segundo.result.current.data).toBeUndefined()
    await waitFor(() => expect(segundo.result.current.data).toEqual({ total: 99 }))
  })

  it('limparPersistencia apaga o de todos os usuários', async () => {
    configurarPersistencia('piloto-1')
    const { result } = renderizar('stats', () => Promise.resolve({ total: 10 }))
    await waitFor(() => expect(result.current.data).toEqual({ total: 10 }))

    limparPersistencia()

    expect(Object.keys(localStorage).filter(k => k.startsWith('flightlog:cache:')))
      .toHaveLength(0)
  })

  it('invalidateCache por prefixo também apaga o disco', async () => {
    configurarPersistencia('piloto-1')
    const a = renderizar('flights:recent:8', () => Promise.resolve([1]))
    await waitFor(() => expect(a.result.current.data).toEqual([1]))
    const b = renderizar('stats', () => Promise.resolve({ total: 1 }))
    await waitFor(() => expect(b.result.current.data).toEqual({ total: 1 }))

    invalidateCache('flights')

    expect(localStorage.getItem('flightlog:cache:piloto-1:flights:recent:8')).toBeNull()
    expect(localStorage.getItem('flightlog:cache:piloto-1:stats')).not.toBeNull()
  })
})
