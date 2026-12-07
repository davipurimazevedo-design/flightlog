# Backlog — FlightLog Brasil

Ideias e dívidas que saíram de conversas mas ainda não viraram código.
Antes, isso vivia só no histórico do chat — que some. Aqui fica.

Quando um item for feito, tire daqui e (se valer) registre no `CHANGELOG` do commit.

---

## Retrospectiva

- [ ] **Comparar com o ano anterior** — "+38h e +12 voos que em 2025" no vídeo e no card.
  Precisa de backend: hoje `/flights/timeline` e `/flights/detailed-stats` recebem um
  período só. Ou o front pede dois períodos, ou a rota passa a devolver o anterior junto.
- [ ] **Retrospectiva por aeronave** — "PR-XXX: 42h em 18 voos". Dá para derivar da própria
  timeline, que já traz `aircraft` em cada voo; falta desenhar a tela.
- [ ] **Áudio/música no vídeo** — o item mais caro da lista. O caminho WebCodecs exige muxar
  uma trilha AAC junto do H.264, e trilha própria tem questão de direitos autorais.
  Só encarar se o vídeo virar algo central.

## Herança do bot do Telegram

O bot foi aposentado na v2.14.0, mas o caminho que ele alimentava continua de pé:

- [ ] **Decidir o que fazer com a revisão de voos pendentes.** Sem o bot, nada mais
  cria voo com `source="telegram"` e `needs_review=True`, então este fluxo ficou
  inalcançável para voos novos:
  - front: `components/PendingReviewModal.jsx` + `hooks/usePendingFlights.js`
    (que faz polling) + o teste do modal
  - back: `GET /flights/pending-review` e o mark-reviewed em `routers/flights.py`
  - banco: colunas `Flight.source` e `Flight.needs_review`

  **As colunas devem ficar de qualquer forma** — voos antigos registrados pelo bot
  ainda as usam, e derrubá-las exigiria migração destrutiva no Postgres.
  A dúvida é só se vale remover a UI e os endpoints, ou deixar parados caso um dia
  entre outra fonte de voo (importador, integração). Enquanto ficarem, o polling
  do `usePendingFlights` segue rodando e sempre voltando vazio.

## Catálogo de aeródromos (AIXM)

Pontas soltas notadas na revisão do importador (v2.15.0). Nenhuma é bug — o
importador foi exercitado ponta a ponta e faz o que promete.

- [ ] **`POST /airports/seed` ficou órfão.** O endpoint continua vivo em
  `routers/airports.py:172`, mas o `DEPLOY.md` parou de documentá-lo quando a
  seção 6 virou o procedimento AIXM. Decidir: remover ou voltar a citar.
- [ ] **`sync_airports.py --apply` não diz em qual banco vai escrever.** Ele usa o
  `DATABASE_URL` que estiver no ambiente ou no `backend/.env`. Quem tiver um `.env`
  apontando para o Postgres de produção grava lá sem aviso nenhum. Um `print` da
  URL (sem a senha) antes de abrir a transação resolveria.
- [ ] **`AIRPORT_CODE` não tem âncoras** (`r"[A-Z]{2}[A-Z0-9]{2}"`). Hoje é seguro
  porque os dois usos chamam `.fullmatch()`; um futuro `.match()` aceitaria
  `"XSBBRX"`. Blindar com `\A...\Z` custa nada.
- [ ] **`read_catalog` abre `"BL_.xml"` com nome fixo.** Se o DECEA renomear o
  arquivo dentro do ZIP numa emenda futura, quebra com `KeyError` cru.
- [ ] **`sync_airports.py` não tem teste.** É script operacional, mas `read_catalog`
  é função pura de parsing — dá para testar com um ZIP sintético pequeno
  (vigência, CRS, código com dígito, IATA inválido).

## Performance

- [ ] **`GROUP BY` nas estatísticas** — `/flights/stats` e `/flights/detailed-stats` carregam
  os voos e agregam em Python. Funciona bem na escala de hoje; com alguns milhares de voos
  por piloto vale empurrar a soma para o banco.
  Cuidado de dialeto já conhecido: no Postgres `SUM(EXTRACT(epoch ...))` devolve `Decimal`,
  e `Decimal + float` estoura — ver `_seconds_to_hours()` em `backend/routers/flights.py`.

## Observabilidade

- [ ] **Ligar o repositório do GitHub ao Sentry** — hoje o stack trace chega sem link para o
  código. Com a integração, cada linha vira link para o arquivo no commit certo.

## Marca

- [ ] **Variações da logo** — versões monocromática, horizontal e favicon dedicado.
  As atuais estão em `frontend/src/assets/`.

---

## Feito (para não reabrir por engano)

- Sentry + UptimeRobot em produção (v2.9.x)
- Lote de UX/branding: "Brasil" com B maiúsculo, saudação pelo nome, IFR padrão,
  linha de média no gráfico de horas (v2.10.0)
- Retrospectiva animada, card PNG e vídeo MP4 9:16 (v2.11.0 → v2.12.x)
- CORS nas respostas de erro 500/429 e suíte rodando também no Postgres no CI
- "Voltas ao mundo" no card e no vídeo (v2.13.0)
- Higiene geral: código morto, 456 MB de `node_modules` órfão do Electron (v2.13.1)
- Bot do Telegram aposentado: pasta, 36 testes e passos de CI removidos (v2.14.0)
- Catálogo AIXM do AISWEB + ICAO alfanumérico + busca com exato no topo (v2.15.0)
