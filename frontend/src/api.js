import axios from 'axios'
import { supabase, AUTH_ENABLED } from './lib/supabase'

// Resolução do backend:
// 1. VITE_API_URL (web na nuvem → backend no Render)
// 2. dev local → 127.0.0.1:8000
const BASE = import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://127.0.0.1:8000' : '')
/*
 * `timeout`: sem ele o axios espera para sempre.
 *
 * Quem segurava a splash do login era o getMe(): numa conexão que trava, a
 * promessa não volta nunca e o portão de acesso fica esperando um perfil que
 * não vem. Com prazo, vira o erro "Tentar novamente" que já existe.
 *
 * 45s é generoso de propósito: o backend dorme no plano free do Render e o
 * primeiro pedido do dia pode levar ~30s só para acordar a máquina. Um prazo
 * curto transformaria esse caso normal em erro.
 */
const api = axios.create({ baseURL: BASE, timeout: 45000 })

/*
 * Uma resposta que não é JSON não é dado: é um erro disfarçado de sucesso.
 *
 * Portais cativos (wi-fi de hotel, aeroporto) e proxies respondem 200 com uma
 * página HTML para QUALQUER requisição. Sem esta checagem, o app recebia esse
 * HTML como se fosse a lista de voos, guardava no cache em disco e passava a
 * quebrar em toda abertura -- inclusive depois de a conexão normalizar, porque
 * o lixo tinha ficado gravado. Aqui a resposta vira erro, e erro não é
 * cacheado: a tela mostra o estado de falha, que é a verdade.
 */
api.interceptors.response.use((resposta) => {
  const tipo = resposta.headers?.['content-type'] || ''
  if (tipo && !tipo.includes('json')) {
    return Promise.reject(
      new Error(`A resposta de ${resposta.config?.url} veio como "${tipo}", não JSON. ` +
                'Pode ser um portal de wi-fi ou um proxy no caminho.'),
    )
  }
  return resposta
})

// Anexa o token do Supabase em toda requisição (quando a auth está ativa).
if (AUTH_ENABLED) {
  api.interceptors.request.use(async (cfg) => {
    const { data } = await supabase.auth.getSession()
    const token = data.session?.access_token
    if (token) cfg.headers.Authorization = `Bearer ${token}`
    return cfg
  })
}

export const getStats = () => api.get('/flights/stats').then(r => r.data)
export const getDetailedStats = (params = {}) => api.get('/flights/detailed-stats', { params }).then(r => r.data)
export const getHoursByYear = () => api.get('/flights/hours-by-year').then(r => r.data)
export const getMapRoutes = (params = {}) => api.get('/flights/map-routes', { params }).then(r => r.data)
export const getFlightsTimeline = (params = {}) => api.get('/flights/timeline', { params }).then(r => r.data)
export const getFlights = (params = {}) => api.get('/flights/', { params }).then(r => r.data)
export const countFlights = (params = {}) => api.get('/flights/count', { params }).then(r => r.data)
export const getFlight = (id) => api.get(`/flights/${id}`).then(r => r.data)
export const createFlight = (data) => api.post('/flights/', data).then(r => r.data)
export const updateFlight = (id, data) => api.put(`/flights/${id}`, data).then(r => r.data)
export const deleteFlight = (id) => api.delete(`/flights/${id}`)
// Importacao de CSV. dry_run=true devolve a previa sem gravar nada.
export const importFlights = (payload) => api.post('/flights/import', payload).then(r => r.data)

export const getPendingReview = () => api.get('/flights/pending-review').then(r => r.data)
export const markReviewed = (id) => api.patch(`/flights/${id}/mark-reviewed`).then(r => r.data)

export const getAircraft = () => api.get('/aircraft/').then(r => r.data)
export const createAircraft = (data) => api.post('/aircraft/', data).then(r => r.data)
export const deleteAircraft = (id) => api.delete(`/aircraft/${id}`)

export const searchAirports = (q) => api.get('/airports/search', { params: { q } }).then(r => r.data)
export const getAirport = (icao) => api.get(`/airports/${icao}`).then(r => r.data)
// Aeródromos que aparecem nos seus voos, com a cidade — o logbook escreve
// "Campo Grande → Brasília" cruzando esta lista com o ICAO de cada voo.
export const getAirportsUsed = () => api.get('/airports/used').then(r => r.data)

// ── Conta / perfil ────────────────────────────────────────────────────────────
export const getMe = () => api.get('/me').then(r => r.data)
export const updateMe = (data) => api.patch('/me', data).then(r => r.data)
// LGPD: portabilidade (baixar tudo) e direito ao esquecimento (excluir a conta).
export const exportMyData = () => api.get('/me/export').then(r => r.data)
export const deleteMyAccount = () => api.delete('/me')

// ── Admin ─────────────────────────────────────────────────────────────────────
export const adminListUsers = () => api.get('/admin/users').then(r => r.data)
export const adminApprove = (id) => api.post(`/admin/users/${id}/approve`).then(r => r.data)
export const adminDisable = (id) => api.post(`/admin/users/${id}/disable`).then(r => r.data)
export const adminPromote = (id) => api.post(`/admin/users/${id}/promote`).then(r => r.data)
export const adminResetPassword = (id) => api.post(`/admin/users/${id}/reset-password`).then(r => r.data)
export const adminDeleteUser = (id) => api.delete(`/admin/users/${id}`)
