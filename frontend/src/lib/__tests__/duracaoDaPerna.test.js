import { describe, it, expect } from 'vitest'
import { duracaoDaPerna } from '../utils'

const DIA = '2026-12-16'

describe('duracaoDaPerna', () => {
  it('calcula a duração normal', () => {
    expect(duracaoDaPerna(DIA, '14:15', '17:35')).toEqual({ minutos: 200, erro: null })
  })

  it('pouso igual à decolagem é ERRO, não um voo de 24 horas', () => {
    // O bug que motivou este helper: `if (pouso <= decolagem) avança um dia`
    // transformava 17:35/17:35 num voo de 24:00 que o formulário deixava salvar.
    const r = duracaoDaPerna(DIA, '17:35', '17:35')
    expect(r.minutos).toBeNull()
    expect(r.erro).toMatch(/igual à decolagem/)
  })

  it('pouso antes da decolagem cruza a meia-noite', () => {
    expect(duracaoDaPerna(DIA, '23:30', '01:10')).toEqual({ minutos: 100, erro: null })
  })

  it('campo faltando não é erro — é formulário incompleto', () => {
    expect(duracaoDaPerna(DIA, '14:15', '')).toEqual({ minutos: null, erro: null })
    expect(duracaoDaPerna('', '14:15', '17:35')).toEqual({ minutos: null, erro: null })
  })

  it('horário inválido vira erro, não NaN na tela', () => {
    expect(duracaoDaPerna(DIA, '14:15', '99:99').erro).toBeTruthy()
  })
})
