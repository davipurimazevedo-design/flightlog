import { Link } from 'react-router-dom'
import { fmtDiaMes, fmtTimeHHMM, durationHHMM, aircraftLabel } from '../lib/utils'

/**
 * O cartão de voo — um componente só, usado no Dashboard, no Logbook e em
 * qualquer lista de voos.
 *
 * Antes cada tela desenhava a sua: o Dashboard tinha uma tabela de 4 colunas,
 * o Logbook outra de 7, e o detalhe um cabeçalho próprio. Mudar o formato da
 * aeronave exigia tocar em três lugares, e os três divergiam.
 *
 * A rota é o protagonista, porque é por ela que se reconhece um voo. A seta é
 * o único amarelo do cartão — é o que a torna legível de relance numa lista
 * longa de ICAOs azuis.
 */

/* Chips: função, regra de voo e período. */
function Chip({ children, tom = 'neutro' }) {
  const tons = {
    // PIC em amarelo porque é a informação que o piloto procura primeiro na
    // lista; SIC fica neutro de propósito, senão tudo vira destaque.
    destaque: 'bg-gold/15 text-gold border-gold/30',
    neutro: 'bg-white/5 text-slate-300 border-white/10',
    azul: 'bg-primary/15 text-primary-soft border-primary/30',
  }
  return (
    <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full border ${tons[tom]}`}>
      {children}
    </span>
  )
}

/** Separador "·" entre os pedaços da linha secundária. */
const Ponto = () => <span className="text-muted-dim px-1.5" aria-hidden="true">·</span>

export default function CartaoVoo({
  voo,
  // Nomes de cidade por ICAO. Quando não vierem, a linha mostra os horários
  // em vez das cidades — é o que o mockup faz no Dashboard.
  cidades,
  // `true` mostra cidades no lugar dos horários Z (densidade do Logbook).
  comCidades = false,
  // Ações secundárias (editar/excluir), já com rótulo. Ficam fora do <Link>.
  acoes,
}) {
  const origem = voo.origin_icao
  const destino = voo.destination_icao
  const duracao = durationHHMM(voo.departure_time, voo.arrival_time)
  const cidadeOrigem = cidades?.[origem]
  const cidadeDestino = cidades?.[destino]
  const temCidades = comCidades && cidadeOrigem && cidadeDestino

  const ehPIC = (voo.role || '').toUpperCase() === 'PIC'
  const noturno = (voo.day_night || '').toLowerCase().startsWith('n')

  return (
    <div className="relative group bg-surface border border-white/10 rounded-card
                    hover:border-white/20 focus-within:border-white/20 transition-colors">
      {/*
        O cartão inteiro é tocável. O <Link> cobre a área toda por `inset-0` em
        vez de envolver o conteúdo: assim as ações secundárias continuam
        clicáveis, sem link dentro de link (que é HTML inválido e quebra a
        navegação por teclado).
      */}
      <Link
        to={`/flight/${voo.id}`}
        className="absolute inset-0 rounded-card"
        aria-label={`Abrir voo ${origem} para ${destino} em ${fmtDiaMes(voo.date)}`}
      />

      <div className="p-4 pointer-events-none">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-lg font-bold text-white">
              <span>{origem}</span>
              <span className="text-gold" aria-hidden="true">✈</span>
              <span>{destino}</span>
            </div>

            <div className="mt-1 flex flex-wrap items-center text-[13px] text-muted-foreground">
              <span>{fmtDiaMes(voo.date)}</span>
              <Ponto />
              {temCidades ? (
                <span className="truncate">{cidadeOrigem} → {cidadeDestino}</span>
              ) : (
                <span>{fmtTimeHHMM(voo.departure_time)}Z → {fmtTimeHHMM(voo.arrival_time)}Z</span>
              )}
              <Ponto />
              <span>{duracao}</span>
              {voo.aircraft && (
                <>
                  <Ponto />
                  <span>{aircraftLabel(voo.aircraft)}</span>
                </>
              )}
            </div>

            {(voo.role || voo.flight_rules || noturno) && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {voo.role && <Chip tom={ehPIC ? 'destaque' : 'neutro'}>{voo.role}</Chip>}
                {voo.flight_rules && <Chip tom="azul">{voo.flight_rules}</Chip>}
                {/* Só o período noturno vira chip: "Diurno" é o caso comum e
                    marcá-lo encheria a lista inteira de etiqueta sem notícia. */}
                {noturno && <Chip tom="neutro">Noturno</Chip>}
              </div>
            )}
          </div>

          {acoes && <div className="pointer-events-auto shrink-0">{acoes}</div>}
        </div>
      </div>
    </div>
  )
}
