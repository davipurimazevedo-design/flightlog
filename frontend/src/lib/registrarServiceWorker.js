/**
 * Registra o service worker que faz o app abrir sem conexão.
 *
 * Só em produção: em desenvolvimento um worker no meio do caminho atrapalha o
 * hot reload do Vite e esconde mudança recém-salva atrás de cache.
 *
 * O worker em si (`public/sw.js`) usa rede-primeiro para o HTML, então um
 * deploy novo sempre chega a quem está com internet — não existe o problema
 * clássico de usuário preso numa versão antiga.
 */
export function registrarServiceWorker() {
  if (!('serviceWorker' in navigator)) return

  if (!import.meta.env.PROD) {
    // Em dev, desfaz um registro que tenha sobrado de um build de produção
    // aberto antes na mesma porta — senão o cache dele persegue o dev server.
    navigator.serviceWorker.getRegistrations()
      .then(rs => rs.forEach(r => r.unregister()))
      .catch(() => {})
    return
  }

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Falhou (navegador antigo, contexto sem HTTPS): o app funciona igual,
      // só não offline. Não vale incomodar o usuário com isso.
    })
  })
}
