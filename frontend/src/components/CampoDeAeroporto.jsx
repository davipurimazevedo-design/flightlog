import { useEffect, useId, useRef, useState } from 'react'
import { searchAirports } from '../api'
import { useDebounce } from '../hooks/useDebounce'
import { marcarIcaoConhecido } from '../hooks/useIcaoExiste'

/*
 * Campo de aeroporto com sugestões.
 *
 * Existia duas vezes no formulário, copiado e colado, e as duas cópias só
 * sabiam abrir a lista -- não fechavam com Esc, não fechavam ao clicar fora e
 * não andavam pelo teclado. A lista ficava pendurada por cima do campo Pouso,
 * que é justamente o próximo que a pessoa vai preencher.
 *
 * Agora é um componente só. Cada campo cuida da própria busca: quem digita no
 * destino não tem por que disparar a busca da origem.
 */
export default function CampoDeAeroporto({
  rotulo, placeholder, valor, aoMudar, estado, classeRotulo, classeInput,
}) {
  const idLista = useId()
  const caixa = useRef(null)
  const [digitou, setDigitou] = useState(false)
  const [resultados, setResultados] = useState([])
  const [aberta, setAberta] = useState(false)
  const [destacado, setDestacado] = useState(-1)

  const busca = useDebounce(valor, 350)

  /*
   * A lista só abre depois de a pessoa DIGITAR.
   *
   * Sem isso, o pré-preenchimento de "próxima perna" -- que já chega com a
   * origem escrita -- fazia a busca disparar sozinha e a lista cobrir os
   * horários assim que a tela montava.
   */
  useEffect(() => {
    if (!digitou || busca.trim().length < 2) {
      setResultados([])
      return
    }
    let vivo = true
    searchAirports(busca.trim())
      .then(r => { if (vivo) { setResultados(r); setAberta(true); setDestacado(-1) } })
      .catch(() => { if (vivo) setResultados([]) })
    return () => { vivo = false }
  }, [busca, digitou])

  // Clicar em qualquer lugar fora fecha a lista.
  useEffect(() => {
    if (!aberta) return
    const aoClicar = e => { if (!caixa.current?.contains(e.target)) setAberta(false) }
    // `true`: na fase de captura, para fechar mesmo se algo parar o evento.
    document.addEventListener('mousedown', aoClicar, true)
    return () => document.removeEventListener('mousedown', aoClicar, true)
  }, [aberta])

  const escolher = (aeroporto) => {
    marcarIcaoConhecido(aeroporto.icao)   // veio da lista: existe, não precisa perguntar
    aoMudar(aeroporto.icao)
    setDigitou(false)
    setAberta(false)
    setResultados([])
  }

  const aoTeclar = (e) => {
    if (e.key === 'Escape') {
      // `stopPropagation`: Esc aqui fecha a lista, não o que estiver em volta.
      e.stopPropagation()
      setAberta(false)
      return
    }
    if (!aberta || resultados.length === 0) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setDestacado(i => (i + 1) % resultados.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setDestacado(i => (i <= 0 ? resultados.length - 1 : i - 1))
    } else if (e.key === 'Enter' && destacado >= 0) {
      // Sem isto o Enter enviaria o formulário em vez de escolher o item.
      e.preventDefault()
      escolher(resultados[destacado])
    }
  }

  const naoExiste = estado === 'nao-encontrado'
  const listaAberta = aberta && resultados.length > 0

  return (
    <div className="relative" ref={caixa}>
      <label className={classeRotulo}>{rotulo}</label>
      <input
        className={`${classeInput} uppercase ${naoExiste ? 'border-red-500/70' : ''}`}
        placeholder={placeholder}
        value={valor}
        onChange={e => { aoMudar(e.target.value.toUpperCase()); setDigitou(true) }}
        onKeyDown={aoTeclar}
        onBlur={() => { if (estado === 'existe') setAberta(false) }}
        role="combobox"
        aria-expanded={listaAberta}
        aria-controls={idLista}
        aria-autocomplete="list"
        aria-invalid={naoExiste || undefined}
        required
      />
      {listaAberta && (
        <ul
          id={idLista}
          role="listbox"
          className="absolute z-20 mt-1 w-full bg-surface border border-white/10 rounded-lg
                     overflow-hidden text-sm shadow-xl"
        >
          {resultados.map((a, i) => (
            <li
              key={a.icao}
              role="option"
              aria-selected={i === destacado}
              className={`px-3 py-2 cursor-pointer text-slate-200 ${
                i === destacado ? 'bg-blue-600/30' : 'hover:bg-white/10'}`}
              // `onMouseDown`: o clique precisa chegar antes do blur do input,
              // senão a lista já fechou quando o clique acontece.
              onMouseDown={e => { e.preventDefault(); escolher(a) }}
              onMouseEnter={() => setDestacado(i)}
            >
              <span className="font-mono text-blue-300 mr-2">{a.icao}</span>
              {a.city ? <span className="text-white">{a.city}</span> : null}
              {a.city && a.name ? <span className="text-muted-dim"> · </span> : null}
              <span className="text-muted-dim">{a.name}</span>
            </li>
          ))}
        </ul>
      )}
      {naoExiste && (
        <p className="text-xs text-red-400 mt-1">Aeroporto não encontrado: {valor}</p>
      )}
    </div>
  )
}
