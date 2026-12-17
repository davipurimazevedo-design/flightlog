import { describe, it, expect } from 'vitest'
import { aircraftLabel } from '../utils'

describe('aircraftLabel', () => {
  it('junta matrícula e modelo com ponto médio', () => {
    expect(aircraftLabel({ registration: '2720', model: 'C-98A' })).toBe('2720 · C-98A')
  })

  it('funciona com prefixo brasileiro', () => {
    expect(aircraftLabel({ registration: 'PT-ABC', model: 'Cessna 172' })).toBe('PT-ABC · Cessna 172')
  })

  it('sem modelo, mostra só a matrícula', () => {
    expect(aircraftLabel({ registration: '2720' })).toBe('2720')
    expect(aircraftLabel({ registration: '2720', model: '  ' })).toBe('2720')
  })

  it('omite o "Desconhecido" que o importador grava', () => {
    expect(aircraftLabel({ registration: '2720', model: 'Desconhecido' })).toBe('2720')
  })

  it('modo curto devolve só a matrícula', () => {
    expect(aircraftLabel({ registration: '2720', model: 'C-98A' }, { curto: true })).toBe('2720')
  })

  it('aeronave ausente não quebra a tela', () => {
    expect(aircraftLabel(null)).toBe('—')
    expect(aircraftLabel(undefined)).toBe('—')
  })

  it('só modelo, sem matrícula', () => {
    expect(aircraftLabel({ model: 'C-98A' })).toBe('C-98A')
  })
})
