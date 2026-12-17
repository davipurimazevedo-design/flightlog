import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Cache de dados compartilhado entre as telas.
 *
 * O problema que resolve: cada página fazia `useEffect` + `setLoading(true)` do
 * zero, então revisitar o Dashboard (ou voltar do detalhe para o Logbook)
 * mostrava "Carregando..." de novo por 1-3s, mesmo com os dados inalterados.
 *
 * A estratégia é stale-while-revalidate: havendo dado em cache, ele aparece
 * NA HORA (sem piscar o loading) e a revalidação acontece em segundo plano;
 * quando a resposta chega, a tela se atualiza sozinha. Só a primeira visita de
 * cada chave mostra o estado de carregamento.
 *
 * O cache vive em memória, no módulo — morre junto com a aba, que é o que
 * queremos: ninguém fica com voo desatualizado depois de um F5.
 */

// chave -> { data, ts }
const cache = new Map()
// chave -> Promise, para duas telas que pedem a mesma coisa ao mesmo tempo
// compartilharem uma requisição só.
const inflight = new Map()

/** Tempo após o qual o dado em cache é revalidado em segundo plano. */
const MAX_AGE_MS = 30_000

/**
 * Descarta entradas do cache. Chame depois de gravar/apagar algo, senão a tela
 * seguinte mostra o estado antigo vindo do cache.
 *
 * @param {string} [prefixo] Descarta as chaves que começam com isso.
 *                           Sem argumento, limpa tudo (ex.: logout).
 */
export function invalidateCache(prefixo) {
  if (prefixo === undefined) {
    cache.clear()
    inflight.clear()
    return
  }
  for (const chave of [...cache.keys()]) {
    if (chave.startsWith(prefixo)) cache.delete(chave)
  }
  for (const chave of [...inflight.keys()]) {
    if (chave.startsWith(prefixo)) inflight.delete(chave)
  }
}

/** Só para os testes: estado limpo entre casos. */
export function __resetCache() {
  cache.clear()
  inflight.clear()
}

function buscar(chave, fetcher) {
  const emVoo = inflight.get(chave)
  if (emVoo) return emVoo

  const p = Promise.resolve()
    .then(fetcher)
    .then((data) => {
      cache.set(chave, { data, ts: Date.now() })
      return data
    })
    .finally(() => inflight.delete(chave))

  inflight.set(chave, p)
  return p
}

/**
 * @param {string|null} chave   Identifica o dado. `null` desliga a busca.
 * @param {() => Promise<any>} fetcher
 * @param {{ enabled?: boolean }} [opcoes]
 * @returns {{ data: any, loading: boolean, refreshing: boolean, error: any,
 *             refetch: () => Promise<any> }}
 *   `loading` é verdadeiro só quando não há NADA para mostrar — é ele que deve
 *   governar skeleton e estado vazio. `refreshing` indica revalidação por cima
 *   de dado já visível, e normalmente não precisa aparecer na interface.
 */
export function useCachedQuery(chave, fetcher, { enabled = true } = {}) {
  const ativo = enabled && chave !== null && chave !== undefined
  const emCache = ativo ? cache.get(chave) : undefined

  const [data, setData] = useState(emCache?.data)
  const [loading, setLoading] = useState(ativo && emCache === undefined)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState(null)

  // Guarda o fetcher numa ref para a página poder passar uma arrow function
  // inline sem reexecutar o efeito a cada render.
  const fetcherRef = useRef(fetcher)
  fetcherRef.current = fetcher

  // Evita setState depois do unmount (trocar de tela no meio da requisição).
  const montado = useRef(true)
  useEffect(() => {
    montado.current = true
    return () => { montado.current = false }
  }, [])

  const executar = useCallback((forcar = false) => {
    if (!ativo) return Promise.resolve(undefined)

    const entrada = cache.get(chave)
    const temDado = entrada !== undefined
    const velho = !temDado || forcar || Date.now() - entrada.ts > MAX_AGE_MS

    if (temDado) {
      // Mostra o que já existe imediatamente, sem piscar o loading.
      setData(entrada.data)
      setLoading(false)
      if (!velho) return Promise.resolve(entrada.data)
      setRefreshing(true)
    } else {
      setLoading(true)
    }

    return buscar(chave, fetcherRef.current)
      .then((novo) => {
        if (!montado.current) return novo
        setData(novo)
        setError(null)
        return novo
      })
      .catch((err) => {
        if (!montado.current) throw err
        setError(err)
        throw err
      })
      .finally(() => {
        if (!montado.current) return
        setLoading(false)
        setRefreshing(false)
      })
  }, [chave, ativo])

  useEffect(() => {
    if (!ativo) {
      setLoading(false)
      return
    }
    executar().catch(() => {})
  }, [executar, ativo])

  const refetch = useCallback(() => executar(true), [executar])

  return { data, loading, refreshing, error, refetch }
}
