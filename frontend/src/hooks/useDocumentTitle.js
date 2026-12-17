import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

/**
 * Título da aba por tela.
 *
 * Todas as telas mostravam "FlightLog Brasil — Diário de Bordo", o que torna
 * inútil ter várias abas abertas e atrapalha o histórico do navegador: dez
 * entradas com o mesmo nome.
 *
 * O sufixo da marca fica no fim porque o navegador corta o fim do título nas
 * abas estreitas — o que identifica a tela precisa vir primeiro.
 */
const SUFIXO = 'FlightLog'

/** Rotas de caminho fixo. As com parâmetro são tratadas à parte. */
const TITULOS = {
  '/': 'Dashboard',
  '/logbook': 'Logbook',
  '/map': 'Mapa de Rotas',
  '/aircraft': 'Aeronaves',
  '/statistics': 'Estatísticas',
  '/new-flight': 'Novo Voo',
  '/settings': 'Configurações',
  '/admin': 'Administração',
  '/login': 'Entrar',
  '/signup': 'Criar conta',
  '/forgot-password': 'Recuperar senha',
  '/reset-password': 'Nova senha',
  '/privacidade': 'Política de Privacidade',
  '/termos': 'Termos de Uso',
}

/**
 * @param {string} pathname
 * @param {{ naRaiz?: string|null }} [opcoes]
 *   `naRaiz` é o título de '/', que depende de quem está olhando: para quem tem
 *   sessão é o Dashboard, para o visitante é a landing — e aí a marca sozinha
 *   diz mais do que "Dashboard", tela que ele nem está vendo. `null` escolhe a
 *   marca.
 */
export function tituloDaRota(pathname, { naRaiz = 'Dashboard' } = {}) {
  if (pathname === '/') {
    return naRaiz ? `${naRaiz} · ${SUFIXO}` : `${SUFIXO} Brasil — Diário de Bordo`
  }
  const fixo = TITULOS[pathname]
  if (fixo) return `${fixo} · ${SUFIXO}`
  if (/^\/flight\/[^/]+$/.test(pathname)) return `Detalhe do voo · ${SUFIXO}`
  if (/^\/edit-flight\/[^/]+$/.test(pathname)) return `Editar voo · ${SUFIXO}`
  // Rota desconhecida: melhor a marca sozinha do que um título errado.
  return `${SUFIXO} Brasil — Diário de Bordo`
}

/**
 * Mantém document.title em dia com a rota atual.
 * @param {{ naRaiz?: string|null }} [opcoes] veja `tituloDaRota`.
 */
export function useDocumentTitle({ naRaiz = 'Dashboard' } = {}) {
  const { pathname } = useLocation()
  useEffect(() => {
    document.title = tituloDaRota(pathname, { naRaiz })
  }, [pathname, naRaiz])
}
