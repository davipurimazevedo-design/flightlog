import { describe, it, expect } from 'vitest'
import { estaAtivo } from '../Sidebar'

/*
 * O critério é "exatamente um item ativo em qualquer tela". Dois casos já
 * falharam na checagem de desktop e estão fixados aqui: o Dashboard, que
 * acendia junto com a marca, e o detalhe do voo, que não acendia nada.
 */
describe('estaAtivo', () => {
  const rotas = ['/', '/logbook', '/map', '/statistics', '/aircraft', '/new-flight', '/settings']

  it('marca o Dashboard só na raiz', () => {
    expect(estaAtivo('/', '/')).toBe(true)
    expect(estaAtivo('/', '/logbook')).toBe(false)
    expect(estaAtivo('/', '/flight/84')).toBe(false)
  })

  it('marca o Logbook no detalhe de um voo, que não tem item próprio', () => {
    expect(estaAtivo('/logbook', '/flight/84')).toBe(true)
  })

  it('não confunde rotas que começam igual', () => {
    expect(estaAtivo('/map', '/mapa-antigo')).toBe(false)
    expect(estaAtivo('/map', '/map')).toBe(true)
    expect(estaAtivo('/map', '/map/detalhe')).toBe(true)
  })

  it.each([
    ['/', ['/']],
    ['/logbook', ['/logbook']],
    ['/flight/84', ['/logbook']],
    ['/new-flight', ['/new-flight']],
    ['/settings', ['/settings']],
    ['/statistics', ['/statistics']],
  ])('em %s acende exatamente um item', (pathname, esperados) => {
    expect(rotas.filter(r => estaAtivo(r, pathname))).toEqual(esperados)
  })
})
