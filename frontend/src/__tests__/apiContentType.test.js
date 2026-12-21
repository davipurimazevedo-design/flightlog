import { describe, it, expect, vi, beforeEach } from 'vitest'

/*
 * Uma resposta que não é JSON não é dado: é um erro disfarçado de sucesso.
 * Portais cativos de wi-fi respondem 200 com HTML para qualquer requisição,
 * e sem esta barreira o HTML entrava no app como se fosse a lista de voos.
 */

vi.mock('../lib/supabase', () => ({ supabase: {}, AUTH_ENABLED: false }))

let interceptor

vi.mock('axios', () => ({
  default: {
    create: () => ({
      interceptors: {
        request: { use: () => {} },
        response: { use: (fn) => { interceptor = fn } },
      },
      get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn(), patch: vi.fn(),
    }),
  },
}))

describe('resposta que não é JSON', () => {
  beforeEach(async () => {
    vi.resetModules()
    await import('../api')
  })

  it('recusa HTML, mesmo com status 200', async () => {
    const resposta = {
      headers: { 'content-type': 'text/html; charset=utf-8' },
      config: { url: '/flights/' },
      data: '<!doctype html>',
    }
    await expect(Promise.resolve(interceptor(resposta))).rejects.toThrow(/não JSON/)
  })

  it('deixa passar o JSON', () => {
    const resposta = {
      headers: { 'content-type': 'application/json' },
      config: { url: '/flights/' },
      data: [],
    }
    expect(interceptor(resposta)).toBe(resposta)
  })

  it('deixa passar resposta sem content-type (204, por exemplo)', () => {
    const resposta = { headers: {}, config: { url: '/flights/1' }, data: '' }
    expect(interceptor(resposta)).toBe(resposta)
  })
})
