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

/*
 * Persistência em localStorage — é o que faz o app mostrar dados sem conexão.
 *
 * O cache em memória morre no F5, então sozinho ele não serve para offline: o
 * app abriria (graças ao service worker) numa tela vazia. Aqui as respostas
 * também vão para o disco, e na volta são reidratadas antes da primeira
 * renderização.
 *
 * A chave inclui o id do usuário DE PROPÓSITO. Sem isso, um segundo piloto que
 * entrasse no mesmo navegador poderia ver, offline, os voos do primeiro — o
 * localStorage sobrevive ao logout. Com o escopo, cada um só alcança o que é
 * seu, e o logout apaga o escopo inteiro.
 */
const PREFIXO_LS = 'flightlog:cache:'

/** Dado em disco mais velho que isso é lixo: não vale nem como leitura offline. */
const VALIDADE_LS_MS = 7 * 24 * 60 * 60 * 1000

/** Prefixo do usuário atual, ex.: 'flightlog:cache:abc123:'. Null = não persiste. */
let escopoLS = null

function chaveLS(chave) {
  return escopoLS === null ? null : escopoLS + chave
}

function salvarEmDisco(chave, data) {
  const k = chaveLS(chave)
  if (k === null) return
  try {
    localStorage.setItem(k, JSON.stringify({ data, ts: Date.now() }))
  } catch {
    // Cota estourada ou localStorage bloqueado (modo anônimo, política do
    // navegador). Offline deixa de funcionar; o app, não. Segue em frente.
  }
}

function apagarDoDisco(prefixo) {
  if (escopoLS === null) return
  try {
    const alvo = prefixo === undefined ? escopoLS : escopoLS + prefixo
    for (const k of Object.keys(localStorage)) {
      if (k.startsWith(alvo)) localStorage.removeItem(k)
    }
  } catch { /* idem */ }
}

/**
 * Liga a persistência para um usuário e traz de volta o que estiver em disco.
 * Chame no login e na troca de usuário; `null` desliga (logout).
 *
 * @param {string|null} usuarioId
 */
export function configurarPersistencia(usuarioId) {
  const novo = usuarioId ? `${PREFIXO_LS}${usuarioId}:` : null
  if (novo === escopoLS) return
  escopoLS = novo
  if (escopoLS === null) return

  // Reidrata: o que veio do disco entra como dado JÁ VELHO, então a tela
  // aparece preenchida na hora e revalida em segundo plano assim que possível.
  try {
    for (const k of Object.keys(localStorage)) {
      if (!k.startsWith(escopoLS)) continue
      const chave = k.slice(escopoLS.length)
      if (cache.has(chave)) continue
      const bruto = JSON.parse(localStorage.getItem(k))
      if (!bruto || Date.now() - bruto.ts > VALIDADE_LS_MS) {
        localStorage.removeItem(k)
        continue
      }
      /*
       * Descarta lixo que já esteja gravado no aparelho.
       *
       * A API só devolve objeto ou lista. Uma string aqui veio de um portal
       * cativo ou proxy que respondeu HTML com status 200 -- hoje o axios
       * barra isso na entrada (ver api.js), mas quem foi afetado antes da
       * correção tem o HTML no disco, e sem esta linha continuaria com o app
       * quebrado a cada abertura, sem nenhum caminho de saída pela interface.
       */
      if (typeof bruto.data !== 'object' || bruto.data === null) {
        localStorage.removeItem(k)
        continue
      }
      // ts antigo de propósito: força a revalidação na primeira leitura.
      cache.set(chave, { data: bruto.data, ts: 0 })
    }
  } catch { /* disco ilegível: o app funciona igual, só não offline */ }
}

/** Apaga tudo o que este navegador guardou, de qualquer usuário. */
export function limparPersistencia() {
  try {
    for (const k of Object.keys(localStorage)) {
      if (k.startsWith(PREFIXO_LS)) localStorage.removeItem(k)
    }
  } catch { /* idem */ }
  escopoLS = null
}

/**
 * Descarta entradas do cache. Chame depois de gravar/apagar algo, senão a tela
 * seguinte mostra o estado antigo vindo do cache.
 *
 * @param {string} [prefixo] Descarta as chaves que começam com isso.
 *                           Sem argumento, limpa tudo (ex.: logout).
 */
export function invalidateCache(prefixo) {
  apagarDoDisco(prefixo)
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
  escopoLS = null
}

function buscar(chave, fetcher) {
  const emVoo = inflight.get(chave)
  if (emVoo) return emVoo

  const p = Promise.resolve()
    .then(fetcher)
    .then((data) => {
      cache.set(chave, { data, ts: Date.now() })
      salvarEmDisco(chave, data)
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
