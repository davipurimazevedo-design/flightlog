/*
 * Service worker do FlightLog — só o necessário para o app abrir sem conexão.
 *
 * A armadilha clássica de PWA é servir um index.html velho do cache: o usuário
 * fica preso numa versão antiga e nem percebe, porque o app "funciona". Por
 * isso a estratégia aqui é dividida pelo tipo de arquivo:
 *
 *   - NAVEGAÇÃO (o HTML): rede primeiro, sempre. Com conexão, o usuário recebe
 *     o deploy mais novo; o cache só entra quando a rede falha. Nunca existe
 *     app velho enquanto houver internet.
 *
 *   - ARQUIVOS COM HASH NO NOME (/assets/...): cache primeiro. O nome muda a
 *     cada build, então o conteúdo é imutável — não há o que ficar velho.
 *
 *   - QUALQUER OUTRA ORIGEM: passa direto, sem tocar. Em especial a API: os
 *     voos de um piloto NÃO vão para o Cache Storage, que sobrevive ao logout e
 *     seria lido por quem entrasse depois no mesmo navegador.
 *
 * Para desinstalar: troque o conteúdo deste arquivo por
 * `self.addEventListener('install', () => self.registration.unregister())`
 * e faça deploy; os navegadores buscam o sw.js a cada 24h (ou a cada carga,
 * com o cabeçalho certo) e se desregistram sozinhos.
 */

const CACHE_CASCA = 'flightlog-casca-v1'

/*
 * `ignoreVary` em TODA leitura do cache.
 *
 * Sem isso o offline não funciona, e falha em silêncio. O servidor manda
 * `Vary: Origin`; os <script type="module"> do Vite vão com `crossorigin`,
 * então o pedido real carrega um header `Origin` que o pedido da pré-carga não
 * tinha. O `caches.match` compara os headers listados em Vary, não casa, e o
 * bundle vai parar na rede -- que offline não existe. Resultado: a casca abre e
 * a tela fica branca. Foi o que aconteceu no teste com os servidores derrubados.
 *
 * Aqui a URL já identifica o conteúdo (os nomes têm hash), então o Vary não
 * acrescenta nada.
 */
const SO_PELA_URL = { ignoreVary: true }

/*
 * Pré-carrega a casca na instalação.
 *
 * Sem isso o app NÃO abre offline na prática: a primeira navegação acontece
 * antes de o worker assumir o controle, então nem o HTML nem os arquivos que
 * ele referencia passam por aqui. Quem instalasse o app e só voltasse dias
 * depois, sem conexão, cairia na página de "sem conexão" mesmo tendo usado o
 * FlightLog a semana toda. Foi exatamente o que aconteceu no teste.
 *
 * Os nomes dos arquivos mudam a cada build, então em vez de uma lista fixa
 * (que envelheceria em silêncio) lemos o próprio HTML e pegamos o que ele
 * aponta.
 */
async function precarregarCasca() {
  const cache = await caches.open(CACHE_CASCA)

  // 'reload' pula o cache HTTP do navegador: queremos o index.html deste deploy.
  const resposta = await fetch('/', { cache: 'reload' })
  if (!resposta.ok) return
  await cache.put('/', resposta.clone())

  const html = await resposta.text()
  const referenciados = [...html.matchAll(/(?:src|href)="(\/[^"]+)"/g)]
    .map((m) => m[1])
    .filter((u) => /\.(js|css|png|svg|ico|webmanifest|woff2?)$/.test(u))

  // addAll é tudo-ou-nada; um arquivo fora do ar não pode impedir o resto.
  await Promise.all(
    [...new Set(referenciados)].map((u) =>
      cache.add(new Request(u, { cache: 'reload' })).catch(() => {})
    )
  )
}

self.addEventListener('install', (evento) => {
  // Falhar aqui não pode abortar a instalação: sem rede na hora, o cache se
  // enche depois, pelo handler de fetch.
  evento.waitUntil(precarregarCasca().catch(() => {}))
  // Assume o controle na próxima carga, sem esperar abas antigas fecharem.
  self.skipWaiting()
})

self.addEventListener('activate', (evento) => {
  evento.waitUntil((async () => {
    // Joga fora caches de versões anteriores deste mesmo worker.
    const nomes = await caches.keys()
    await Promise.all(
      nomes
        .filter((n) => n.startsWith('flightlog-') && n !== CACHE_CASCA)
        .map((n) => caches.delete(n))
    )
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (evento) => {
  const req = evento.request
  if (req.method !== 'GET') return

  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return   // API e terceiros: não é da nossa conta

  // O HTML de qualquer rota: rede primeiro.
  if (req.mode === 'navigate') {
    evento.respondWith((async () => {
      try {
        const resposta = await fetch(req)
        const cache = await caches.open(CACHE_CASCA)
        // Guarda sob '/' porque o app é SPA: toda rota devolve o mesmo HTML.
        cache.put('/', resposta.clone())
        return resposta
      } catch {
        const emCache = await caches.match('/', SO_PELA_URL)
        if (emCache) return emCache
        return new Response(
          '<!doctype html><meta charset="utf-8">' +
          '<title>Sem conexão</title>' +
          '<body style="font-family:system-ui;background:#0a1628;color:#cbd5e1;' +
          'display:grid;place-items:center;height:100vh;margin:0;text-align:center">' +
          '<div><h1 style="font-size:1.2rem">Sem conexão</h1>' +
          '<p style="color:#64748b">Abra o FlightLog uma vez com internet para ' +
          'que ele funcione offline depois.</p></div>',
          { headers: { 'Content-Type': 'text/html; charset=utf-8' }, status: 503 }
        )
      }
    })())
    return
  }

  // Arquivos com hash no nome: cache primeiro, porque o nome já é a versão.
  const imutavel = url.pathname.startsWith('/assets/') ||
                   /\.(png|svg|ico|webmanifest|woff2?)$/.test(url.pathname)
  if (!imutavel) return

  evento.respondWith((async () => {
    const emCache = await caches.match(req, SO_PELA_URL)
    if (emCache) return emCache
    const resposta = await fetch(req)
    if (resposta.ok) {
      const cache = await caches.open(CACHE_CASCA)
      cache.put(req, resposta.clone())
    }
    return resposta
  })())
})
