/**
 * Mini gráfico de barras por mês, para o cartão do ano no Dashboard.
 *
 * Não usa Recharts de propósito: aqui não há eixo, tooltip nem legenda — são
 * doze retângulos. Trazer a biblioteca para isso custaria o peso dela e um
 * ResizeObserver por cartão, e ainda assim daria menos controle sobre a altura
 * mínima das barras magras.
 */
export default function MiniBarras({ meses, mesAtual }) {
  if (!meses?.length) return null
  const maximo = Math.max(...meses.map(m => m.hours), 0.1)

  return (
    <div className="flex items-end gap-[3px] h-12" aria-hidden="true">
      {meses.map(m => {
        const ehAtual = m.month === mesAtual
        // Piso de 8%: um mês com 20 minutos vira uma barra de 1px e some.
        // Melhor uma marca curta do que um buraco que parece mês sem voo.
        const altura = Math.max((m.hours / maximo) * 100, m.hours > 0 ? 8 : 0)
        return (
          <div
            key={m.month}
            className={`flex-1 rounded-sm ${ehAtual ? 'bg-gold' : 'bg-primary/70'}`}
            style={{ height: `${altura}%` }}
          />
        )
      })}
    </div>
  )
}
