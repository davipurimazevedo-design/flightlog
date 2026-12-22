/*
 * Voo local (decola e pousa no mesmo aeródromo) não é rota: não liga dois
 * pontos e, no mapa, viraria uma linha de comprimento zero. Ele continua no
 * que a API devolve porque o aeródromo ainda merece o ponto no mapa.
 *
 * O backend aplica a MESMA regra em `unique_routes` (GET /flights/stats); se
 * uma mudar sem a outra, o Dashboard e o Mapa voltam a anunciar números
 * diferentes.
 */
export function semVoosLocais(rotas) {
  return rotas.filter(r => r.origin.icao !== r.destination.icao)
}
