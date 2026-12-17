import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

/**
 * Teste-guarda da marca.
 *
 * O "Brasil" aparecia desalinhado porque havia quatro cópias do logo escritas à
 * mão — sidebar, splash, telas de auth e landing —, cada uma com tamanho,
 * margem negativa e alinhamento próprios. Consertar uma não consertava as
 * outras, e nada avisava que elas existiam.
 *
 * Agora só components/Marca.jsx desenha a marca. Se outra tela voltar a montar
 * "FlightLog" + "Brasil" na unha, o CI avisa em vez de a divergência aparecer
 * meses depois numa tela que ninguém olhou.
 */
const SRC = join(__dirname, '..')
const DONO = join('components', 'Marca.jsx')

function arquivosFonte(dir) {
  return readdirSync(dir).flatMap((nome) => {
    const caminho = join(dir, nome)
    if (statSync(caminho).isDirectory()) {
      return nome === '__tests__' ? [] : arquivosFonte(caminho)
    }
    return /\.(jsx?|tsx?)$/.test(nome) ? [caminho] : []
  })
}

describe('a marca mora num lugar só', () => {
  // O país como texto próprio de um elemento. Citar "FlightLog" ou "Brasil"
  // dentro de uma frase (Termos, Privacidade, a landing) não casa.
  const PAIS_COMO_ELEMENTO = />\s*(Brasil|BRASIL)\s*</

  it('o dono da marca continua sendo quem desenha o país', () => {
    // Se esta asserção cair, a de baixo passou a não vigiar nada.
    const dono = readFileSync(join(SRC, DONO), 'utf8')
    expect(PAIS_COMO_ELEMENTO.test(dono)).toBe(true)
  })

  it('nenhuma outra tela desenha a marca na unha', () => {
    const infratores = arquivosFonte(SRC)
      .filter((caminho) => !relative(SRC, caminho).endsWith(DONO))
      .filter((caminho) => PAIS_COMO_ELEMENTO.test(readFileSync(caminho, 'utf8')))
      .map((caminho) => relative(SRC, caminho))

    expect(infratores, 'use <Marca /> em vez de remontar o logo').toEqual([])
  })
})
