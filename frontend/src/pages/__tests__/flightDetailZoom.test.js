import { describe, it, expect } from 'vitest'
import { zoomQueEnquadra } from '../FlightDetail'

const SBBR = { latitude: -15.871, longitude: -47.918 }   // Brasília
const SBCY = { latitude: -15.653, longitude: -56.117 }   // Cuiabá
const SBGL = { latitude: -22.810, longitude: -43.250 }   // Galeão
const SBRJ = { latitude: -22.910, longitude: -43.163 }   // Santos Dumont (ao lado)

describe('zoomQueEnquadra', () => {
  it('aproxima mais numa perna curta do que numa longa', () => {
    // O bug era um zoom fixo de 4: a perna curta sumia num mapa do Brasil.
    expect(zoomQueEnquadra(SBGL, SBRJ)).toBeGreaterThan(zoomQueEnquadra(SBBR, SBCY))
  })

  it('numa travessia média fica mais perto que o zoom fixo antigo', () => {
    expect(zoomQueEnquadra(SBBR, SBCY)).toBeGreaterThan(4)
  })

  it('não estoura quando origem e destino são o mesmo aeroporto', () => {
    // Voo de instrução que volta ao ponto de partida: span zero daria Infinity.
    const z = zoomQueEnquadra(SBBR, SBBR)
    expect(Number.isFinite(z)).toBe(true)
    expect(z).toBeLessThanOrEqual(9)
  })

  it('respeita os limites em qualquer distância', () => {
    const pertinho = zoomQueEnquadra(SBGL, { latitude: -22.811, longitude: -43.251 })
    const longe = zoomQueEnquadra({ latitude: -33, longitude: -70 }, { latitude: 51, longitude: 0 })
    expect(pertinho).toBeLessThanOrEqual(9)
    expect(longe).toBeGreaterThanOrEqual(2.5)
  })

  it('corrige a longitude pela latitude (Mercator)', () => {
    // O mesmo delta de longitude ocupa menos tela longe do equador, então
    // perto do polo cabe mais zoom.
    const noEquador = zoomQueEnquadra({ latitude: 0, longitude: 0 }, { latitude: 0, longitude: 10 })
    const aoSul     = zoomQueEnquadra({ latitude: -60, longitude: 0 }, { latitude: -60, longitude: 10 })
    expect(aoSul).toBeGreaterThan(noEquador)
  })
})
