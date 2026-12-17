# Relatório — revisão de UX de 17/12/2026

Oito fases, nove commits, v2.14.2 → v2.23.1. Tudo em produção
(`master` = `f68e7c4`).

Antes de cada correção eu confirmei no código se o problema ainda existia; o que
já estava resolvido ou não se reproduziu está marcado como tal.

---

## Precisa de você

### 1. A migration de RLS não foi aplicada — e não vou aplicar

`backend/migrations/001_enable_rls.sql` está escrita, revisável e **pendente**.
Você pediu para nenhuma mudança de schema ser aplicada sem revisão, então ela
está lá parada. Rollback pronto em `001_enable_rls_rollback.sql`.

O que ela faz: liga RLS em `profiles`, `aircraft`, `flights` e `airports`, cria
11 policies por dono e revoga os privilégios do papel `anon`.

Por que ligar RLS **não** quebra a API: dono de tabela passa por fora do RLS, e
quem criou as tabelas foi o próprio backend (`Base.metadata.create_all`, em
`backend/main.py:36`). A exposição real é o PostREST do Supabase com a chave
anônima pública — é esse caminho que fecha. Por isso a migration **não** usa
`FORCE ROW LEVEL SECURITY`: com FORCE, o dono também passaria a obedecer as
policies e a API quebraria.

Essa premissa está travada por teste: `frontend/src/__tests__/supabaseUsage.test.js`
falha se alguém passar a usar `supabase.from/rpc/storage` no frontend, porque aí
as policies viram caminho crítico.

`airports` tem só um `SELECT` amplo para quem está autenticado: é catálogo
AISWEB compartilhado, não tem dono.

**Como aplicar:** rode primeiro a consulta de checagem que está no topo do
arquivo (confere quem é o dono das tabelas); se bater, cole o bloco
`BEGIN; … COMMIT;` no SQL Editor do Supabase. Depois preencha a data em
`backend/migrations/README.md`.

### 2. Divergência de arredondamento nas horas — encontrada, **não** corrigida

Você pediu para eu não mexer em regra de cálculo sem mostrar antes. Então:

`/flights/hours-by-year` usa `round(x, 1)` — uma casa decimal, ou seja
granularidade de 6 minutos. Os outros endpoints usam duas casas. Resultado:
54,25 h vira 54,2 e é exibido como **54:12** em vez de **54:15**.

Isso apareceu quando montei o cartão "Horas em 2026" no Dashboard. **Não**
mudei o cálculo: troquei a fonte do cartão para `detailed-stats`, o mesmo
endpoint que as Estatísticas já usavam, e os dois passaram a bater.

**O gráfico "Horas por Ano" continua usando `hours-by-year`, e portanto continua
com o arredondamento de 6 minutos.** A correção seria trocar `round(x, 1)` por
`round(x, 2)` em `backend/routers/flights.py` — uma linha. Só não fiz porque é
regra de cálculo. Me diga se quer.

### 3. Pendências antigas, não desta revisão

- Revogar o `TELEGRAM_TOKEN` antigo no BotFather e a `GROQ_API_KEY` no Groq.
- Decidir o destino do fluxo de revisão pendente (`PendingReviewModal`), herdado
  do bot do Telegram que foi aposentado. Ele ainda aparece no app.

---

## O que mudou, por fase

### Fase 0 — Segurança (v2.15.1)

Nenhuma tabela tinha RLS. Entregue como migration revisável (acima), não
aplicada.

`backend/migrations/001_enable_rls.sql`, `001_enable_rls_rollback.sql`,
`README.md`, `frontend/src/__tests__/supabaseUsage.test.js`

### Fase 1 — Carregamento (v2.16.0)

"Carregando…" voltava a cada troca de tela, e o Mapa mostrava "0 rotas" por
~2 s antes dos dados chegarem.

- Cache compartilhado entre telas, com revalidação em segundo plano. Só a
  primeira visita de cada chave mostra carregamento.
- Skeletons com a forma real de cada tela (Dashboard, Logbook, Mapa,
  Estatísticas, Aeronaves).
- Estado vazio nunca aparece durante carregamento: o Mapa diz "carregando
  rotas…", o seletor de aeronaves fica desabilitado dizendo "Carregando
  aeronaves…".
- **Privacidade:** logout e troca de usuário limpam o cache. Sem isso um
  segundo piloto no mesmo navegador veria os voos do primeiro até a
  revalidação chegar.

`hooks/useCachedQuery.js`, `components/Skeleton.jsx`, `pages/{Dashboard,Logbook,MapView,Statistics,Aircraft,FlightForm}.jsx`, `context/AuthContext.jsx`

**Testar:** abra o Dashboard, vá ao Logbook e volte — a segunda visita não
mostra carregamento. No Mapa, troque o período: nunca aparece "0 rotas" antes
da resposta.

### Fase 2 — Horas que não batiam (v2.17.0)

Dashboard mostrava 330:55 e o Logbook 202:15, sem explicação.

**Não havia divergência de cálculo.** `/flights/stats` soma as horas anteriores
das Configurações; `/flights/count`, que alimenta o Logbook, não soma. A
fórmula das horas registradas é a mesma nos dois (`_duration_seconds_expr`).
Era falta de aviso, não erro de conta.

- O cartão "Horas Totais" agora diz `202:15 registradas + 128:40 anteriores`,
  com "anteriores" linkando para as Configurações.
- A API passou a devolver as duas parcelas (`logged_block_hours`,
  `prior_hours`); o total não mudou.
- Aeronave identificada igual em todo lugar: `2720 · C-98A`, via
  `aircraftLabel()`.

**Exceções deliberadas:** as exportações CSV e PDF continuam com só a matrícula
— mudar o formato do arquivo quebraria a importação da fase 7, que lê o CSV que
o app exporta. O eixo X do gráfico por aeronave também fica só com a matrícula,
por falta de espaço.

`backend/{schemas.py,routers/flights.py}`, `lib/utils.js`, `pages/{Dashboard,Logbook,FlightDetail,FlightForm,Statistics}.jsx`

**Testar:** Dashboard → cartão "Horas Totais" mostra a soma decomposta, e as
partes batem com o total.

### Fase 3 — Gráficos (v2.18.0)

- Meses em português. A causa era `strftime("%b/%y")`, que segue o locale do
  sistema — e o contêiner do Render roda em C/POSIX, ou seja, inglês. Troquei
  por uma tabela explícita, que não depende do ambiente.
- Rótulos do eixo Y não são mais cortados (largura fixa) e a legenda "Média"
  saiu de cima da linha: virou texto no cabeçalho do cartão.
- **Retrospectiva com só um ano: não reproduzi.** Com 2025 (57 voos) e 2026
  (25) no banco, `/flights/hours-by-year` devolveu os dois e o seletor listou
  ambos. A explicação provável é o `catch` silencioso que caía para
  `[ano atual]` em qualquer falha de rede — inclusive o cold start do Render.
  Agora essa falha é visível, com botão de recarregar.

`backend/routers/flights.py`, `pages/Statistics.jsx`, `components/retrospective/Retrospective.jsx`

**Testar:** Estatísticas em 1280px e em 375px — "jan/26", eixo Y inteiro,
"Média HH:MM" no cabeçalho.

### Fase 4 — Dashboard e detalhe do voo (v2.19.0)

- Linhas de "Voos Recentes" clicáveis (mouse, teclado e leitor de tela), 8 em
  vez de 5.
- Três cartões novos, **só com dado que já existia**: "Horas em {ano}", "Último
  Voo" (link) e "Rota Mais Frequente em {ano}".
- Detalhe do voo em duas colunas acima de 1280px, com o mapa maior.
- Mini-mapa enquadra a rota em vez de usar zoom fixo 4 — uma perna curta não
  se perde mais num mapa do Brasil inteiro.

`pages/{Dashboard,FlightDetail}.jsx`

**Testar:** clique numa linha de "Voos Recentes" — abre o voo. Abra um voo
curto (ex.: SBBR → SBGO) e veja o mapa enquadrado.

### Fase 5 — Acessibilidade e navegação (v2.20.0)

- Lixeiras e lápis ganharam `title` + `aria-label` dizendo o que fazem e em que
  registro.
- Confirmações nomeiam o que some: "Excluir o voo SBBR → SBCY de 10/06/2026?".
- Título da aba por tela.
- Termos e Privacidade alcançáveis do login, do rodapé da barra lateral e das
  próprias páginas legais.
- **O "Voltar" das páginas legais já usava o histórico.** O relato de que ele
  sempre voltava ao cadastro tem outra causa: o Cadastro abre essas páginas em
  **aba nova**, e aba nova não tem histórico, então caía no fallback fixo
  `/login`. Agora, sem histórico, o botão diz "Ir para o início".

`hooks/useDocumentTitle.js`, `pages/{Aircraft,Logbook,Admin,Login}.jsx`, `components/{LegalPage,Sidebar}.jsx`, `App.jsx`

**Testar:** passe o mouse na lixeira de uma aeronave — a dica nomeia a
aeronave. Troque de tela e olhe o título da aba.

### Fase 6 — Landing pública (v2.23.0 e v2.23.1)

Estrutura e textos aprovados por você antes de implementar.

- `/` decide: com sessão vai ao Dashboard, sem sessão mostra a landing.
  `/login` e `/signup` seguem iguais.
- **Nenhum número, nenhuma chamada à API.** Um teste falha se a landing passar
  a importar a `api`; outro varre o texto renderizado atrás de dígito.
- Duas ressalvas entraram no corpo, não escondidas: que é ferramenta de apoio e
  não substitui o diário oficial, e que contas passam por aprovação.
- **Logo:** a causa do "Brasil" desalinhado eram quatro cópias do logo feitas à
  mão, cada uma com medidas próprias. Agora há um componente só, com o país
  centralizado em versalete (opção C). Teste-guarda impede nova cópia.
- **Telas de auth:** duas colunas acima de 1024px. Abaixo disso, idêntico ao
  que era.

`pages/Landing.jsx`, `components/{Marca,AuthShell,Sidebar,SplashScreen,ProtectedRoute}.jsx`, `hooks/useDocumentTitle.js`

**Testar:** abra o site numa janela anônima — cai na landing. Faça login — vai
ao Dashboard. Abra `/login` numa janela de 1280px e depois estreite para menos
de 1024px.

### Fase 7 — Importação e offline (v2.21.0 e v2.22.0)

**Verificação primeiro, como você pediu:**

| Item | Situação encontrada |
|---|---|
| Importação | Não existia. Só o `importar_voos.py` na raiz, script de linha de comando para `.xlsx`. |
| Offline | Pela metade: havia `manifest.webmanifest`, mas nenhum service worker. |
| Termos prometem os dois? | **Não.** Nada a corrigir no texto. |

**Importação de CSV.** Um parser só, no backend, usado tanto pela prévia quanto
pela gravação — dois parsers divergiriam e a prévia passaria a mentir.

- Prévia linha a linha antes de qualquer gravação.
- Uma linha ruim não aborta o lote; cada erro aponta o número da linha.
- Aeroporto fora do catálogo vira erro de linha **antes** do INSERT — sem isso
  a chave estrangeira derrubaria o lote inteiro.
- Duplicado (mesma data, rota e horários) é pulado, contra o banco e contra o
  próprio arquivo. Mesma rota no mesmo dia em horário diferente **não** é
  duplicata.
- Aeronave que falta é reportada, e o botão fica desabilitado até você decidir.
  Há opção explícita para cadastrá-las, desligada por padrão.
- Tolera BOM, `;` ou `,`, `18:50Z` ou `18:50`, e pouso que cruza a meia-noite.

**Offline.** Service worker próprio, sem dependência nova:

- HTML: **rede primeiro, sempre** — com internet você sempre recebe o deploy
  mais novo. Evita a armadilha clássica de ficar preso numa versão antiga.
- Arquivos com hash no nome: cache primeiro.
- **A API nunca vai para o Cache Storage** — ele sobrevive ao logout.
- Os dados ficam no `localStorage`, com a chave incluindo o id do usuário;
  logout e troca de usuário apagam o escopo inteiro.
- Faixa de aviso quando a conexão cai.

> **Service worker é via de mão única.** Depois que um navegador registra o
> worker, ele fica lá. Para desinstalar: troque o conteúdo de
> `frontend/public/sw.js` por
> `self.addEventListener('install', () => self.registration.unregister())` e
> faça deploy — os navegadores rebuscam o arquivo e se desregistram sozinhos.
> O comentário no topo do arquivo repete essa instrução.

Três falhas só apareceram no teste de verdade (build de produção servido, as
duas pontas derrubadas, recarregar). Service worker não roda no navegador
embutido do Claude, então conferi no Chrome:

1. A primeira navegação acontece antes de o worker assumir — nada era cacheado,
   e quem instalasse e voltasse dias depois sem conexão caía na página de erro.
   O worker passou a pré-carregar a casca na instalação.
2. O servidor manda `Vary: Origin` e os scripts do Vite vão com `crossorigin`,
   então o `caches.match` não casava e a tela ficava branca. Resolvido com
   `ignoreVary`.
3. No modo local a reidratação chegava tarde demais (efeito de pai roda depois
   de efeito de filho) e o app abria vazio mesmo com tudo guardado.

`backend/{importer.py,schemas.py,routers/flights.py,tests/test_import.py}`,
`components/{ImportModal,OfflineBanner}.jsx`, `hooks/{useCachedQuery,useOnlineStatus}.js`,
`lib/registrarServiceWorker.js`, `public/sw.js`, `pages/Logbook.jsx`

**Testar a importação:** Logbook → Importar. Exporte seu CSV, mude uma data
para algo inválido, adicione uma linha repetida, e suba. A prévia deve mostrar
novo / já existe / erro por linha. Nada é gravado até você confirmar.

**Testar o offline:** abra o site com internet, navegue por duas ou três telas,
depois ative o modo avião e recarregue. O app abre com os dados que já tinha e
mostra a faixa de aviso.

---

## Testes

| | Antes | Agora |
|---|---|---|
| Backend (pytest) | 91 | **105** |
| Frontend (vitest) | 53 | **74** |

Não existem scripts de lint nem de typecheck no projeto — `frontend/package.json`
tem só `dev`, `build`, `preview` e `test`. Então o portão de cada fase foi
testes + `npm run build`, os dois verdes em todas.
