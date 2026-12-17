import { Plane } from 'lucide-react'

/**
 * A marca FlightLog Brasil, num lugar só.
 *
 * Antes havia quatro cópias — sidebar, splash, telas de auth e landing — cada
 * uma com tamanho e espaçamento ajustados na mão. Era isso que fazia o "Brasil"
 * parecer desalinhado: em três delas ele ia encostado à direita, pendurado sob
 * o "Log", com um -mt negativo diferente em cada lugar.
 *
 * Agora ele fica CENTRALIZADO sob a palavra inteira, em versalete espaçado. O
 * espaçamento entre letras precisa de `text-indent` junto: `tracking` acrescenta
 * espaço DEPOIS da última letra também, o que empurraria a palavra meio passo
 * para a esquerda e desfaria a centralização.
 */

const TAMANHOS = {
  pequeno: { icone: 22, palavra: 'text-lg',     pais: 'text-[8px]',  folga: 'mt-1' },
  medio:   { icone: 26, palavra: 'text-2xl',    pais: 'text-[10px]', folga: 'mt-1' },
  grande:  { icone: 30, palavra: 'text-[26px]', pais: 'text-[11px]', folga: 'mt-1.5' },
}

export default function Marca({ tamanho = 'medio', className = '', comIcone = true }) {
  const t = TAMANHOS[tamanho] ?? TAMANHOS.medio

  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      {comIcone && <Plane className="text-blue-400 transition-colors shrink-0" size={t.icone} />}
      <span className="flex flex-col items-center">
        <span className={`text-white font-bold ${t.palavra} tracking-wide leading-none`}>
          FlightLog
        </span>
        <span
          className={`${t.pais} ${t.folga} font-semibold text-amber-400 leading-none tracking-[0.42em]`}
          style={{ textIndent: '0.42em' }}
        >
          BRASIL
        </span>
      </span>
    </span>
  )
}
