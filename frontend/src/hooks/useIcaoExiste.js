import { useEffect, useState } from 'react'
import { getAirport } from '../api'

/*
 * O código digitado existe mesmo na base de aeroportos?
 *
 * A validação antiga só olhava o FORMATO (`^[A-Z]{2}[A-Z0-9]{2}$`), e "BRAS"
 * passa nele: quatro caracteres, dois primeiros letras. O voo era salvo com
 * um aeroporto que não existe, e só quebrava depois, no mapa e nas
 * estatísticas, longe de onde foi digitado.
 *
 * As respostas ficam num Map de módulo porque o mesmo punhado de aeródromos
 * se repete o tempo todo -- o piloto decola de onde pousou -- e porque a
 * origem continua montada enquanto o destino é digitado.
 */
const CONHECIDOS = new Map()   // ICAO -> true | false

export const FORMATO_ICAO = /^[A-Z]{2}[A-Z0-9]{2}$/

/** Avisa que este código veio da lista de sugestões: existe, sem ir à rede. */
export function marcarIcaoConhecido(icao) {
  CONHECIDOS.set(icao.toUpperCase(), true)
}

/** Só para os testes: esquece o que foi aprendido. */
export function __limparIcaosConhecidos() {
  CONHECIDOS.clear()
}

/**
 * @returns {'vazio'|'formato'|'verificando'|'existe'|'nao-encontrado'}
 *   'vazio'          nada digitado ainda
 *   'formato'        não tem cara de ICAO (muito curto, caractere estranho)
 *   'verificando'    perguntando ao servidor
 *   'existe'         achado na base
 *   'nao-encontrado' quatro caracteres plausíveis, mas não existe
 */
export function useIcaoExiste(icao) {
  const codigo = (icao || '').trim().toUpperCase()
  const bemFormado = FORMATO_ICAO.test(codigo)
  const jaSabido = CONHECIDOS.get(codigo)

  const [, forcarRender] = useState(0)

  useEffect(() => {
    if (!bemFormado || CONHECIDOS.has(codigo)) return
    let vivo = true
    getAirport(codigo)
      .then(() => { CONHECIDOS.set(codigo, true) })
      .catch(erro => {
        /*
         * Só um 404 prova que não existe. Rede caída ou servidor dormindo
         * não podem condenar um código certo: nesse caso nada é guardado e
         * a próxima tecla tenta de novo.
         */
        if (erro?.response?.status === 404) CONHECIDOS.set(codigo, false)
      })
      .finally(() => { if (vivo) forcarRender(n => n + 1) })
    return () => { vivo = false }
  }, [codigo, bemFormado])

  if (!codigo) return 'vazio'
  if (!bemFormado) return 'formato'
  if (jaSabido === true) return 'existe'
  if (jaSabido === false) return 'nao-encontrado'
  return 'verificando'
}
