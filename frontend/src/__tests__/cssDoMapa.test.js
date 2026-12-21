import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { resolve } from 'path'

/*
 * O Tailwind v3 remove das suas camadas (@layer base/components/utilities) as
 * regras cujas classes não aparecem no código-fonte. As classes do MapLibre
 * nunca aparecem: quem as escreve é a biblioteca, no navegador. Dentro de uma
 * camada, essas regras somem na compilação -- em silêncio, e os overrides de
 * popup ficaram meses assim sem ninguém notar.
 *
 * Este teste é a lembrança disso: se alguém mover as regras `.maplibregl-*`
 * para dentro de @layer, os pontos do mapa voltam a ficar 19px fora do lugar
 * no celular e nada acusa.
 */
describe('regras do MapLibre no index.css', () => {
  const css = readFileSync(resolve(__dirname, '../index.css'), 'utf-8')

  const foraDeCamada = seletor => {
    const i = css.indexOf(seletor)
    expect(i, `${seletor} sumiu do index.css`).toBeGreaterThan(-1)
    // conta chaves abertas antes do seletor: se > 0, está dentro de um bloco
    const antes = css.slice(0, i).replace(/\/\*[\s\S]*?\*\//g, '')
    return (antes.match(/\{/g) || []).length === (antes.match(/\}/g) || []).length
  }

  it('o marcador é centrado no alvo de toque, fora de @layer', () => {
    expect(foraDeCamada('.maplibregl-marker')).toBe(true)
    const bloco = css.slice(css.indexOf('.maplibregl-marker'))
    expect(bloco).toMatch(/display:\s*flex/)
    expect(bloco).toMatch(/align-items:\s*center/)
    expect(bloco).toMatch(/justify-content:\s*center/)
  })

  it('os overrides de popup também ficam fora de @layer', () => {
    expect(foraDeCamada('.maplibregl-popup-content')).toBe(true)
    expect(foraDeCamada('.maplibregl-popup-tip')).toBe(true)
  })
})
