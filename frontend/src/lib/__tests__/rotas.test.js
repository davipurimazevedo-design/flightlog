import { describe, it, expect } from 'vitest'
import { semVoosLocais } from '../rotas'

const rota = (a, b) => ({ origin: { icao: a }, destination: { icao: b } })

describe('semVoosLocais', () => {
  it('tira o par em que origem e destino são o mesmo aeródromo', () => {
    const rotas = [rota('SBBR', 'SBCG'), rota('SIBY', 'SIBY'), rota('SBCF', 'SBSP')]
    expect(semVoosLocais(rotas)).toEqual([rotas[0], rotas[2]])
  })

  it('fica vazio quando só há voos locais', () => {
    expect(semVoosLocais([rota('SIBY', 'SIBY')])).toEqual([])
  })
})
