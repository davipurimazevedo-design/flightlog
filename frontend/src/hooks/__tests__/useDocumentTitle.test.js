import { describe, it, expect } from 'vitest'
import { tituloDaRota } from '../useDocumentTitle'

describe('tituloDaRota', () => {
  it('nomeia cada tela antes da marca', () => {
    // O navegador corta o FIM do título em abas estreitas, então o que
    // identifica a tela precisa vir primeiro.
    expect(tituloDaRota('/logbook')).toBe('Logbook · FlightLog')
    expect(tituloDaRota('/map')).toBe('Mapa de Rotas · FlightLog')
    expect(tituloDaRota('/')).toBe('Dashboard · FlightLog')
    expect(tituloDaRota('/statistics')).toBe('Estatísticas · FlightLog')
  })

  it('cobre as telas públicas e as legais', () => {
    expect(tituloDaRota('/login')).toBe('Entrar · FlightLog')
    expect(tituloDaRota('/termos')).toBe('Termos de Uso · FlightLog')
    expect(tituloDaRota('/privacidade')).toBe('Política de Privacidade · FlightLog')
  })

  it('trata as rotas com parâmetro', () => {
    expect(tituloDaRota('/flight/91')).toBe('Detalhe do voo · FlightLog')
    expect(tituloDaRota('/edit-flight/91')).toBe('Editar voo · FlightLog')
  })

  it('rota desconhecida cai na marca, não num título errado', () => {
    expect(tituloDaRota('/rota-que-nao-existe')).toBe('FlightLog Brasil — Diário de Bordo')
  })

  it('não confunde /flight/91 com uma subrota mais profunda', () => {
    expect(tituloDaRota('/flight/91/algo')).toBe('FlightLog Brasil — Diário de Bordo')
  })

  it('a raiz segue quem está olhando', () => {
    // Visitante vê a landing; chamá-la de "Dashboard" seria nomear uma tela que
    // ele não está vendo.
    expect(tituloDaRota('/', { naRaiz: null })).toBe('FlightLog Brasil — Diário de Bordo')
    expect(tituloDaRota('/', { naRaiz: 'Dashboard' })).toBe('Dashboard · FlightLog')
    expect(tituloDaRota('/')).toBe('Dashboard · FlightLog')
  })
})
