import { clsx } from "clsx";
import { twMerge } from "tailwind-merge"

export function cn(...inputs) {
  return twMerge(clsx(inputs));
}

// ── Helpers de tempo/data (fonte única — antes havia 6 cópias divergentes) ───

/** Minutos → "HH:MM" (ex: 105 → "01:45") */
export function minutesToHHMM(totalMinutes) {
  const mins = Math.max(0, Math.round(totalMinutes || 0))
  const hh = String(Math.floor(mins / 60)).padStart(2, '0')
  const mm = String(mins % 60).padStart(2, '0')
  return `${hh}:${mm}`
}

/** Horas decimais → "HH:MM" (ex: 1.75 → "01:45") */
export function hoursToHHMM(decimalHours) {
  return minutesToHHMM((decimalHours || 0) * 60)
}

/** Duração entre dois timestamps ISO → "HH:MM" */
export function durationHHMM(depISO, arrISO) {
  return minutesToHHMM((new Date(arrISO) - new Date(depISO)) / 60000)
}

/**
 * Duração de uma perna a partir dos campos do formulário (data + dois HH:MM).
 *
 * ESTE HELPER EXISTE POR CAUSA DE UM BUG REAL. A correção de travessia de
 * meia-noite estava escrita como `if (pouso <= decolagem) avança um dia`, em
 * DUAS cópias — o badge de duração e o monta-payload do envio. Com pouso IGUAL
 * à decolagem (que é o que "Registrar volta" preenchia, herdando o mesmo
 * horário nos dois campos), a comparação `<=` avançava o dia e produzia um voo
 * de 24:00 — que o formulário mostrava no badge e deixava salvar.
 *
 * Agora a comparação é `<` estrita e a igualdade é tratada como o que é: um
 * campo que o piloto ainda não preencheu, não um voo de um dia inteiro.
 *
 * @returns {{minutos: number|null, erro: string|null}} `minutos` nulo quando
 *          falta campo ou há erro; `erro` com a mensagem pronta para a tela.
 */
export function duracaoDaPerna(data, decolagem, pouso) {
  if (!data || !decolagem || !pouso) return { minutos: null, erro: null }

  if (decolagem === pouso) {
    return { minutos: null, erro: 'O pouso não pode ser igual à decolagem.' }
  }

  const dep = new Date(`${data}T${decolagem}:00Z`)
  let arr = new Date(`${data}T${pouso}:00Z`)
  if (Number.isNaN(dep.getTime()) || Number.isNaN(arr.getTime())) {
    return { minutos: null, erro: 'Horário inválido.' }
  }

  // Pouso ANTES da decolagem: o voo cruzou a meia-noite. Estritamente antes —
  // a igualdade já saiu acima.
  if (arr < dep) arr = new Date(arr.getTime() + 86400000)

  const minutos = Math.round((arr - dep) / 60000)
  if (minutos <= 0) return { minutos: null, erro: 'Duração inválida.' }
  return { minutos, erro: null }
}

/** Duração entre dois timestamps ISO → minutos (int) — para somar totais */
export function flightDurationMinutes(depISO, arrISO) {
  return Math.round((new Date(arrISO) - new Date(depISO)) / 60000)
}

/** ISO "...T12:30:00Z" → "12:30" (hora Zulu, slice direto — sem new Date) */
export function fmtTimeHHMM(iso) {
  if (!iso) return ''
  return iso.slice(11, 16)
}

/** ISO "2026-06-01..." → "01/06/2026" (slice direto, sem new Date — evita bug de timezone) */
export function fmtDateBR(iso) {
  if (!iso) return ''
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`
}

/*
 * Meses em português, escritos à mão de propósito.
 *
 * `toLocaleDateString('pt-BR')` dependeria do locale instalado — no servidor
 * do Render o backend já caiu nisso e devolvia "Dec" em vez de "dez". Aqui é o
 * navegador, então o risco é menor, mas o custo de uma tabela é zero.
 */
const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun',
                      'jul', 'ago', 'set', 'out', 'nov', 'dez']
const MESES_LONGOS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
                      'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']

/** ISO "2026-12-16..." → "16 dez" (sem ano — para listas já agrupadas por mês) */
export function fmtDiaMes(iso) {
  if (!iso) return ''
  return `${iso.slice(8, 10)} ${MESES_CURTOS[Number(iso.slice(5, 7)) - 1]}`
}

/** ISO "2026-12-16..." → "Dezembro 2026" (cabeçalho de grupo do logbook) */
export function fmtMesAno(iso) {
  if (!iso) return ''
  return `${MESES_LONGOS[Number(iso.slice(5, 7)) - 1]} de ${iso.slice(0, 4)}`
}

/** ISO "2026-12-16..." → "2026-12" (chave de agrupamento, ordenável como texto) */
export function chaveMes(iso) {
  return (iso || '').slice(0, 7)
}

/**
 * Primeiro nome, para a saudação.
 *
 * Sem nome cadastrado devolve string vazia, e quem chama omite o nome em vez
 * de saudar o trecho antes do @ do e-mail — "Boa tarde, davipurimazevedo" é
 * pior do que "Boa tarde!".
 */
export function primeiroNome(perfil) {
  const completo = (perfil?.full_name || '').trim()
  return completo ? completo.split(/\s+/)[0] : ''
}

/** Saudação conforme a hora LOCAL do usuário (não Zulu — aqui faz sentido o fuso local) */
export function greeting(d = new Date()) {
  const h = d.getHours()
  if (h < 12) return 'Bom dia'
  if (h < 18) return 'Boa tarde'
  return 'Boa noite'
}

/**
 * Identificação padrão da aeronave: matrícula e modelo no mesmo formato em
 * todas as telas.
 *
 * Antes cada tela escolhia por conta própria — o Logbook e o Dashboard
 * mostravam só "2720", a tela de Aeronaves mostrava matrícula e modelo em
 * linhas separadas, e o formulário usava "2720 — C-98A". Cruzar um voo com a
 * aeronave dava trabalho à toa.
 *
 * O separador é "·" (ponto médio): não se confunde com o travessão usado entre
 * aeroportos nem com o hífen de matrículas tipo PT-ABC.
 *
 * @param {{registration?: string, model?: string}|null|undefined} aeronave
 * @param {{curto?: boolean}} [opcoes] `curto: true` devolve só a matrícula,
 *        para espaços apertados (tabela no celular).
 * @returns {string} Ex.: "2720 · C-98A", "PT-ABC · Cessna 172", "2720".
 */
/**
 * A aeronave "N/A" que o importador cria quando a planilha não dizia qual era.
 *
 * Ela é uma linha de verdade na tabela e os voos importados apontam para ela —
 * por isso não dá para apagá-la. Mas também não é uma aeronave do piloto:
 * contá-la fazia a tela anunciar "10 aeronaves cadastradas" para quem tem 9.
 *
 * @param {{registration?: string}|null|undefined} aeronave
 */
export function semIdentificacao(aeronave) {
  return (aeronave?.registration || '').trim().toUpperCase() === 'N/A'
}

export function aircraftLabel(aeronave, { curto = false } = {}) {
  if (!aeronave) return '—'
  // Antes de tudo: "N/A · Desconhecido" não informa nada a quem lê.
  if (semIdentificacao(aeronave)) return 'Sem identificação'
  const matricula = (aeronave.registration || '').trim()
  const modelo = (aeronave.model || '').trim()

  if (!matricula) return modelo || '—'
  if (curto || !modelo) return matricula

  // "Desconhecido" é o que o importador grava quando a planilha não trazia o
  // modelo. Repetir isso em toda linha do logbook é ruído, não informação.
  if (modelo.toLowerCase() === 'desconhecido') return matricula

  return `${matricula} · ${modelo}`
}
