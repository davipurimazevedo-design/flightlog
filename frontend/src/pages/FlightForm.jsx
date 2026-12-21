import { useEffect, useState } from 'react'
import { useNavigate, useParams, useLocation } from 'react-router-dom'
import { Plane, PlusCircle } from 'lucide-react'
import { getAircraft, createFlight, updateFlight, getFlight } from '../api'
import { useIcaoExiste, marcarIcaoConhecido } from '../hooks/useIcaoExiste'
import CampoDeAeroporto from '../components/CampoDeAeroporto'
import { useCachedQuery, invalidateCache } from '../hooks/useCachedQuery'
import { useToast } from '../components/Toast'
import { aircraftLabel, duracaoDaPerna, fmtDateBR, minutesToHHMM } from '../lib/utils'

const todayStr = () => new Date().toISOString().slice(0, 10)
// Bug fix: usa hora UTC, não local (evita diferença de 3h para UTC-3)
const nowTime = () => new Date().toISOString().slice(11, 16)

const empty = {
  date: todayStr(),
  origin_icao: '',
  destination_icao: '',
  aircraft_id: '',
  departure_time: '',
  arrival_time: '',
  role: 'PIC',
  flight_rules: 'IFR',
  day_night: 'DAY',
  remarks: '',
}

/*
 * O que está prestes a ser gravado, ao lado do formulário.
 *
 * Não é enfeite para preencher espaço: num formulário de voo o erro caro é
 * digitar a hora errada e só perceber depois, no logbook. Aqui a duração
 * aparece calculada enquanto se digita, junto da rota e da aeronave.
 *
 * `hidden xl:block`: só existe onde há espaço sobrando. `sticky` para
 * continuar à vista enquanto o formulário rola.
 */
function ResumoDoVoo({ form, aeronave, duracao, problema }) {
  const linhas = [
    ['Data', form.date ? fmtDateBR(form.date) : null],
    ['Rota', form.origin_icao && form.destination_icao
      ? `${form.origin_icao} → ${form.destination_icao}` : null],
    ['Aeronave', aeronave ? aircraftLabel(aeronave) : null],
    ['Decolagem', form.departure_time ? `${form.departure_time}Z` : null],
    ['Pouso', form.arrival_time ? `${form.arrival_time}Z` : null],
  ]

  return (
    <aside className="hidden xl:block sticky top-8" aria-label="Resumo do voo">
      <div className="bg-surface border border-white/10 rounded-xl p-5">
        <h2 className="text-sm font-semibold text-slate-300 uppercase tracking-wider mb-4">
          Resumo
        </h2>

        <div className="text-center pb-4 mb-4 border-b border-white/10">
          <p className="text-3xl font-bold font-mono text-white">
            {/* Travessão, não "00:00": zero parece duração medida. */}
            {duracao.minutos > 0 ? minutesToHHMM(duracao.minutos) : '—'}
          </p>
          <p className="text-xs text-muted-dim mt-1">tempo de voo</p>
        </div>

        <dl className="space-y-2 text-sm">
          {linhas.map(([rotulo, valor]) => (
            <div key={rotulo} className="flex justify-between gap-4">
              <dt className="text-slate-400">{rotulo}</dt>
              <dd className={valor ? 'text-white text-right' : 'text-muted-dim'}>
                {valor ?? '—'}
              </dd>
            </div>
          ))}
        </dl>

        {problema && (
          <p className="text-xs text-amber-400/90 mt-4 pt-4 border-t border-white/10">
            {problema}
          </p>
        )}
      </div>
    </aside>
  )
}

export default function FlightForm() {
  const { id } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const isEdit = Boolean(id)
  const toast = useToast()

  const [form, setForm] = useState(empty)
  // Vem do cache compartilhado: quem já passou pela tela de Aeronaves ou abriu
  // um formulário antes vê o dropdown preenchido de cara.
  const aircraftQuery = useCachedQuery('aircraft', getAircraft)
  const aircraft = aircraftQuery.data ?? []
  const aircraftLoaded = !aircraftQuery.loading
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    // Pré-preenchimento vindo de "Registrar próxima perna" (FlightDetail)
    const prefill = location.state?.prefill
    if (!isEdit && prefill) {
      // A origem da próxima perna é o destino de um voo que existe: não há
      // por que perguntar ao servidor se o aeroporto é de verdade.
      if (prefill.origin_icao) marcarIcaoConhecido(prefill.origin_icao)
      setForm(p => ({ ...p, ...prefill }))
    }

    if (isEdit) {
      getFlight(id).then(f => {
        // departure_time / arrival_time vêm como ISO string do backend
        const depTime = f.departure_time ? f.departure_time.slice(11, 16) : nowTime()
        const arrTime = f.arrival_time   ? f.arrival_time.slice(11, 16)  : nowTime()
        marcarIcaoConhecido(f.origin_icao)
        marcarIcaoConhecido(f.destination_icao)
        setForm({
          date: f.date.slice(0, 10),
          origin_icao: f.origin_icao,
          destination_icao: f.destination_icao,
          aircraft_id: String(f.aircraft_id),
          departure_time: depTime,
          arrival_time: arrTime,
          role: f.role || 'PIC',
          flight_rules: f.flight_rules || 'VFR',
          day_night: f.day_night || 'DAY',
          remarks: f.remarks || '',
        })
      }).catch(() => {})
    }
  }, [id])

  const set = (key, val) => setForm(p => ({ ...p, [key]: val }))

  /*
   * O que ainda falta para o voo poder ser salvo.
   *
   * Antes "Registrar Voo" nascia habilitado com o formulário vazio: o clique
   * só produzia o erro do navegador no primeiro campo `required`, sem dizer
   * quantos outros faltavam. Agora a lista é calculada num lugar só e serve
   * para duas coisas: travar o botão e dizer o que falta.
   */
  const duracao = duracaoDaPerna(form.date, form.departure_time, form.arrival_time)

  /*
   * Os aeroportos são conferidos contra a base, não contra uma expressão
   * regular. "BRAS" tem cara de ICAO -- quatro caracteres, dois primeiros
   * letras -- e passava no formato; o voo era gravado apontando para um
   * aeroporto inexistente e só quebrava depois, no mapa e nas estatísticas.
   */
  const estadoOrigem = useIcaoExiste(form.origin_icao)
  const estadoDestino = useIcaoExiste(form.destination_icao)

  const faltando = []
  if (!form.date) faltando.push('data')
  if (estadoOrigem === 'vazio' || estadoOrigem === 'formato') faltando.push('origem')
  if (estadoDestino === 'vazio' || estadoDestino === 'formato') faltando.push('destino')
  if (!form.aircraft_id) faltando.push('aeronave')
  if (!form.departure_time) faltando.push('decolagem')
  if (!form.arrival_time) faltando.push('pouso')

  // Código plausível que não existe: não é "falta preencher", é "corrija".
  const inexistentes = []
  if (estadoOrigem === 'nao-encontrado') inexistentes.push(form.origin_icao)
  if (estadoDestino === 'nao-encontrado') inexistentes.push(form.destination_icao)

  // Enquanto o servidor não respondeu não dá para afirmar que o código é bom.
  const conferindo = estadoOrigem === 'verificando' || estadoDestino === 'verificando'

  // O erro de duração entra separado: não é campo "faltando", é campo
  // preenchido de um jeito que não forma um voo.
  const podeSalvar = faltando.length === 0 && inexistentes.length === 0 && !conferindo
    && !duracao.erro && duracao.minutos > 0

  const problema = inexistentes.length
    ? `Aeroporto não encontrado: ${inexistentes.join(', ')}.`
    : duracao.erro || (faltando.length ? `Falta preencher: ${faltando.join(', ')}.` : '')


  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')

    // Segunda trava, além do botão desabilitado: o Enter num campo de texto
    // envia o formulário sem passar pelo clique no botão.
    if (!podeSalvar) {
      setError(problema || 'Faltam dados do voo.')
      return
    }

    setLoading(true)
    try {
      // Combina data (yyyy-MM-dd) + hora (HH:mm) em ISO UTC
      const toISO = (date, time) => new Date(`${date}T${time}:00Z`).toISOString()

      const depISO = toISO(form.date, form.departure_time)
      let arrDate = form.date

      // Travessia de meia-noite: pouso ESTRITAMENTE antes da decolagem avança
      // um dia. Com `<=`, como estava, pouso igual à decolagem virava um voo de
      // 24:00 — e era exatamente o que "Registrar volta" preenchia.
      if (form.arrival_time < form.departure_time) {
        const next = new Date(`${form.date}T00:00:00Z`)
        next.setUTCDate(next.getUTCDate() + 1)
        arrDate = next.toISOString().slice(0, 10)
      }

      const payload = {
        date: new Date(`${form.date}T00:00:00Z`).toISOString(),
        origin_icao: form.origin_icao,
        destination_icao: form.destination_icao,
        aircraft_id: Number(form.aircraft_id),
        departure_time: depISO,
        arrival_time: toISO(arrDate, form.arrival_time),
        role: form.role,
        flight_rules: form.flight_rules,
        day_night: form.day_night,
        airborne_time: null,
        remarks: form.remarks || null,
      }

      if (isEdit) {
        await updateFlight(id, payload)
        toast('Voo atualizado com sucesso!', 'success')
      } else {
        await createFlight(payload)
        toast('Voo registrado com sucesso!', 'success')
      }
      // Gravou: tudo que deriva de voos está velho. Sem isto, o Logbook abriria
      // com a lista de antes — e o voo recém-salvo pareceria ter sumido.
      invalidateCache('flights')
      invalidateCache('stats')
      invalidateCache('detailed-stats')
      invalidateCache('hours-by-year')
      invalidateCache('map-routes')
      navigate('/logbook')
    } catch (err) {
      setError(err.response?.data?.detail || 'Erro ao salvar voo')
    } finally {
      setLoading(false)
    }
  }

  const inputCls = "w-full bg-background border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-blue-500"
  const labelCls = "text-xs text-slate-400 mb-1 block"

  // Usuário novo: sem nenhuma aeronave, não dá pra registrar voo — orienta a cadastrar.
  if (aircraftLoaded && aircraft.length === 0 && !isEdit) {
    return (
      <div className="p-4 md:p-8 max-w-2xl">
        <h1 className="text-2xl font-bold text-white mb-1">Novo Voo</h1>
        <p className="text-slate-400 text-sm mb-6">Preencha os dados do voo</p>
        <div className="bg-surface border border-white/10 rounded-xl p-8 text-center">
          <div className="w-14 h-14 mx-auto mb-4 rounded-full bg-blue-500/10 text-blue-400 flex items-center justify-center">
            <Plane size={26} />
          </div>
          <h2 className="text-white font-semibold mb-1">Nenhuma aeronave cadastrada</h2>
          <p className="text-slate-400 text-sm mb-6 max-w-sm mx-auto">
            Antes de registrar um voo, cadastre a aeronave que você voou. Leva poucos segundos.
          </p>
          <button
            onClick={() => navigate('/aircraft')}
            className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-5 py-2.5 rounded-lg text-sm font-medium transition-colors"
          >
            <PlusCircle size={16} /> Cadastrar aeronave
          </button>
        </div>
      </div>
    )
  }

  return (
    /*
      Em tela larga, o formulário à esquerda e um resumo à direita.

      A coluna era `max-w-2xl` encostada na esquerda: num monitor grande
      sobrava meia tela vazia. Alargar o formulário seria pior -- campo de
      hora com 600px de largura não ajuda ninguém --, então o espaço ganha
      conteúdo: o que está prestes a ser gravado.

      Só a partir de `xl` (1280px). Abaixo disso é exatamente a tela de
      antes, em coluna única, e o resumo não aparece: no celular ele seria
      mais uma coisa a rolar antes de chegar ao botão.
    */
    <div className="p-4 md:p-8 max-w-2xl xl:max-w-6xl mx-auto">
      <h1 className="text-2xl font-bold text-white mb-1">{isEdit ? 'Editar Voo' : 'Novo Voo'}</h1>
      <p className="text-slate-400 text-sm mb-6">Preencha os dados do voo</p>

      {error && <div className="mb-4 bg-red-500/10 border border-red-500/30 text-red-300 rounded-lg px-4 py-3 text-sm">{error}</div>}

      <div className="xl:grid xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] xl:gap-8 xl:items-start">
      <form onSubmit={handleSubmit} className="space-y-6">

        {/* Rota */}
        <div className="bg-surface border border-white/10 rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-300 uppercase tracking-wider">Rota</h2>
          <div className="grid grid-cols-2 gap-4">
            <CampoDeAeroporto
              rotulo="Origem (ICAO)"
              placeholder="SBGR"
              valor={form.origin_icao}
              aoMudar={v => set('origin_icao', v)}
              estado={estadoOrigem}
              classeRotulo={labelCls}
              classeInput={inputCls}
            />
            <CampoDeAeroporto
              rotulo="Destino (ICAO)"
              placeholder="SBSP"
              valor={form.destination_icao}
              aoMudar={v => set('destination_icao', v)}
              estado={estadoDestino}
              classeRotulo={labelCls}
              classeInput={inputCls}
            />
          </div>
        </div>

        {/* Tempos */}
        <div className="bg-surface border border-white/10 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-300 uppercase tracking-wider">Tempos</h2>
            {/* Duração ao vivo — mesma função que decide se dá para salvar, para
                que o badge nunca mostre um número que o envio recusaria. */}
            {duracao.erro ? (
              <span className="text-xs text-red-300 bg-red-500/10 border border-red-500/30 px-2.5 py-1 rounded-lg">
                {duracao.erro}
              </span>
            ) : duracao.minutos ? (
              <span className="text-xs text-blue-300 bg-blue-500/10 border border-blue-500/20 px-2.5 py-1 rounded-lg">
                ⏱ {minutesToHHMM(duracao.minutos)}
              </span>
            ) : null}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            <div className="col-span-2 sm:col-span-1">
              <label className={labelCls}>Data do Voo</label>
              <input
                type="date"
                className={inputCls}
                value={form.date}
                onChange={e => set('date', e.target.value)}
                required
              />
            </div>
            <div>
              <label className={labelCls}>Decolagem (UTC)</label>
              <input
                type="time"
                inputMode="numeric"
                className={inputCls}
                value={form.departure_time}
                onChange={e => set('departure_time', e.target.value)}
                aria-invalid={Boolean(duracao.erro)}
                required
              />
            </div>
            <div>
              <label className={labelCls}>Pouso (UTC)</label>
              <input
                type="time"
                inputMode="numeric"
                className={inputCls}
                value={form.arrival_time}
                onChange={e => set('arrival_time', e.target.value)}
                aria-invalid={Boolean(duracao.erro)}
                required
              />
            </div>
          </div>
        </div>

        {/* Aeronave */}
        <div className="bg-surface border border-white/10 rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-300 uppercase tracking-wider">Aeronave</h2>
          <div>
            <label className={labelCls}>Aeronave</label>
            {/* Enquanto a lista não chega, o campo fica desabilitado e diz que está
                carregando. Antes ele abria vazio e populava depois, o que parecia
                "nenhuma aeronave cadastrada". */}
            <select
              className={inputCls}
              value={form.aircraft_id}
              onChange={e => set('aircraft_id', e.target.value)}
              disabled={!aircraftLoaded}
              aria-busy={!aircraftLoaded}
              required
            >
              <option value="">{aircraftLoaded ? 'Selecione...' : 'Carregando aeronaves…'}</option>
              {aircraft.map(a => (
                <option key={a.id} value={a.id}>{aircraftLabel(a)}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Detalhes do voo */}
        <div className="bg-surface border border-white/10 rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-300 uppercase tracking-wider">Detalhes</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className={labelCls}>Função</label>
              <select className={inputCls} value={form.role} onChange={e => set('role', e.target.value)}>
                <option value="PIC">PIC (comandante)</option>
                <option value="SIC">SIC (co-piloto)</option>
                <option value="Dual">Dual (instrução)</option>
                <option value="Solo">Solo</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Regras</label>
              <select className={inputCls} value={form.flight_rules} onChange={e => set('flight_rules', e.target.value)}>
                <option value="VFR">VFR</option>
                <option value="IFR">IFR</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Período</label>
              <select className={inputCls} value={form.day_night} onChange={e => set('day_night', e.target.value)}>
                <option value="DAY">Diurno</option>
                <option value="NIGHT">Noturno</option>
              </select>
            </div>
          </div>
        </div>

        {/* Observações */}
        <div className="bg-surface border border-white/10 rounded-xl p-5">
          <label className={labelCls}>Observações</label>
          <textarea
            className={inputCls + ' resize-none h-20'}
            placeholder="Anotações livres sobre o voo..."
            value={form.remarks}
            onChange={e => set('remarks', e.target.value)}
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={loading || !podeSalvar}
            className="bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white px-6 py-2.5 rounded-lg text-sm font-medium transition-colors"
          >
            {loading ? 'Salvando...' : isEdit ? 'Atualizar Voo' : 'Registrar Voo'}
          </button>
          {/*
            Botão desabilitado sem explicação é pior do que botão habilitado que
            falha: o piloto fica procurando o que está errado. Esta linha diz.
          */}
          {!podeSalvar && !loading && (
            <span className="text-xs text-muted-foreground" role="status">
              {conferindo ? 'Conferindo os aeroportos…' : problema}
            </span>
          )}
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="text-slate-400 hover:text-white px-4 py-2 rounded-lg text-sm transition-colors"
          >
            Cancelar
          </button>
        </div>
      </form>

      <ResumoDoVoo
        form={form}
        aeronave={aircraft.find(a => String(a.id) === String(form.aircraft_id))}
        duracao={duracao}
        problema={conferindo ? 'Conferindo os aeroportos…' : problema}
      />
      </div>
    </div>
  )
}
