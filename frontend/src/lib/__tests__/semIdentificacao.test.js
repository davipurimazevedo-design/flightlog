import { describe, it, expect } from 'vitest'
import { semIdentificacao, aircraftLabel } from '../utils'

/*
 * A aeronave "N/A" que o importador cria quando a planilha não dizia qual era.
 * Ela existe na tabela e os voos importados apontam para ela, mas não é uma
 * aeronave do piloto: contá-la fazia a tela dizer "10 aeronaves cadastradas"
 * para quem tem 9.
 */
describe('semIdentificacao', () => {
  it('reconhece a aeronave sem identificação do importador', () => {
    expect(semIdentificacao({ registration: 'N/A', model: 'Desconhecido' })).toBe(true)
  })

  it('ignora caixa e espaços em volta', () => {
    expect(semIdentificacao({ registration: ' n/a ' })).toBe(true)
  })

  it('não confunde com uma matrícula de verdade', () => {
    expect(semIdentificacao({ registration: '2720', model: 'C-98A' })).toBe(false)
    expect(semIdentificacao({ registration: 'PT-NAB' })).toBe(false)
    expect(semIdentificacao(null)).toBe(false)
  })
})

describe('aircraftLabel com a aeronave sem identificação', () => {
  it('escreve "Sem identificação" em vez de "N/A · Desconhecido"', () => {
    expect(aircraftLabel({ registration: 'N/A', model: 'Desconhecido' }))
      .toBe('Sem identificação')
  })

  it('não mexe nas outras', () => {
    expect(aircraftLabel({ registration: '2720', model: 'C-98A' })).toBe('2720 · C-98A')
  })
})
