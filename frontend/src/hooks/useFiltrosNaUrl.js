import { useCallback, useEffect, useRef } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'

/**
 * Filtros que sobrevivem a sair da tela e voltar.
 *
 * O problema: Logbook e Mapa guardavam os filtros em `useState`. Abrir um voo
 * e voltar — ou tocar em "Logbook" na barra de baixo — devolvia a tela zerada,
 * e quem estava garimpando 2025 tinha de refiltrar do começo.
 *
 * A solução tem duas camadas, e as duas são necessárias:
 *
 *  - A URL é a verdade. Isso faz o botão "voltar" do navegador funcionar como
 *    se espera e deixa o estado compartilhável (`/logbook?ano=2025`).
 *  - A sessão (sessionStorage) é a memória. A URL sozinha não basta porque os
 *    links da navegação apontam para `/logbook` pelado: sem memória, clicar no
 *    menu apagaria tudo de novo. Ao chegar sem nenhum parâmetro, o que ficou
 *    guardado volta para a URL.
 *
 * Fica na sessão, não no disco: filtro é intenção do momento. Fechar a aba e
 * reabrir amanhã deve dar o logbook inteiro, não a busca de ontem.
 *
 * @param {string} chave    Identificador da tela, ex.: 'logbook'.
 * @param {Record<string,string>} padroes  Campos e seus valores neutros. Um
 *        campo igual ao padrão não é escrito na URL, que fica limpa.
 * @returns {[Record<string,string>, (mudancas: Record<string,string>) => void]}
 */
export function useFiltrosNaUrl(chave, padroes) {
  const [params, setParams] = useSearchParams()
  const { pathname } = useLocation()
  const chaveSessao = `flightlog:filtros:${chave}`
  const campos = Object.keys(padroes)

  /*
   * De que rota esta tela é.
   *
   * Ao navegar para outro lugar, a tela ainda renderiza UMA vez com a
   * localização nova antes de desmontar. Nesse render a URL não tem mais os
   * parâmetros dela, então `valores` volta aos padrões -- e o efeito que
   * grava apagava, na saída, exatamente o filtro que deveria lembrar. Era por
   * isso que o Mapa voltava em "Tudo": a escolha era gravada, e em seguida
   * substituída por "all" na despedida.
   *
   * Comparar com a rota de origem resolve sem heurística: fora dela, esta
   * instância não tem mais nada a dizer sobre o que está valendo.
   */
  const rotaDaTela = useRef(pathname)
  const naTela = pathname === rotaDaTela.current

  // Restauração só na primeira montagem: depois disso, uma URL sem parâmetros
  // é uma escolha ("Limpar"), não falta de informação.
  const jaRestaurou = useRef(false)

  useEffect(() => {
    if (jaRestaurou.current) return
    jaRestaurou.current = true

    const temAlgoNaUrl = campos.some(c => params.has(c))
    if (temAlgoNaUrl) return

    let guardado
    try {
      guardado = JSON.parse(sessionStorage.getItem(chaveSessao) || 'null')
    } catch {
      guardado = null // sessionStorage bloqueado ou lixo gravado: segue sem.
    }
    if (!guardado) return

    const novos = new URLSearchParams()
    for (const campo of campos) {
      const v = guardado[campo]
      if (v != null && v !== '' && v !== padroes[campo]) novos.set(campo, v)
    }
    if ([...novos].length > 0) setParams(novos, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const valores = {}
  for (const campo of campos) valores[campo] = params.get(campo) ?? padroes[campo]

  /*
   * Grava o que está valendo AGORA, venha da interface ou da URL.
   *
   * Antes só a função de alterar gravava, então quem chegasse por um link
   * (`/logbook?busca=SBBR`) tinha o filtro aplicado mas nada guardado: sair e
   * voltar pela barra de navegação perdia tudo do mesmo jeito.
   */
  const serializado = JSON.stringify(valores)
  useEffect(() => {
    if (!naTela) return
    try {
      sessionStorage.setItem(chaveSessao, serializado)
    } catch {
      // Sem sessionStorage a URL ainda guarda o estado desta navegação.
    }
  }, [chaveSessao, serializado, naTela])

  const definir = useCallback((mudancas) => {
    const novos = new URLSearchParams(params)
    for (const [campo, valor] of Object.entries(mudancas)) {
      /*
       * Função aqui é sempre engano.
       *
       * Quem vem do useState escreve `set(d => !d)` sem pensar -- e era o que
       * estava acontecendo na inversão de ordem do Logbook. A função virava
       * texto e ia para a barra de endereços inteira, codificada, enquanto o
       * filtro ficava num valor que nenhuma tela entende. Falhar aqui, alto,
       * é melhor do que gravar isso.
       */
      if (typeof valor === 'function') {
        throw new TypeError(
          `useFiltrosNaUrl: "${campo}" recebeu uma função. Este hook guarda o `
          + 'estado na URL e não aceita atualização funcional: passe o valor '
          + 'já calculado.',
        )
      }
      if (valor == null || valor === '' || valor === padroes[campo]) novos.delete(campo)
      else novos.set(campo, String(valor))
    }
    setParams(novos, { replace: true })
    // Quem grava na sessão é o efeito acima — aqui só a URL muda.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, setParams])

  return [valores, definir]
}
