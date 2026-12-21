/**
 * Que item de navegação corresponde à tela atual.
 *
 * Esta regra é nossa, e não do <NavLink>, por causa do detalhe de voo:
 * /flight/123 não tem item próprio e deixava a navegação inteira apagada. Ele
 * pertence ao Logbook. Dava para pintar o Logbook pelo className do NavLink,
 * mas o aria-current continuaria em branco — o NavLink calcula o dele e
 * ignora o que a gente passa —, e aí a barra ficaria certa no olho e errada
 * no leitor de tela.
 *
 * Mora aqui, e não na Sidebar, porque a barra inferior do celular precisa da
 * MESMA resposta: com duas cópias, o detalhe do voo acendia "Logbook" na
 * lateral e "Mais" embaixo, e as duas navegações discordavam sobre onde a
 * pessoa estava.
 */
export function estaAtivo(destino, pathname) {
  if (destino === '/') return pathname === '/'
  if (destino === '/logbook' && pathname.startsWith('/flight/')) return true
  return pathname === destino || pathname.startsWith(`${destino}/`)
}
