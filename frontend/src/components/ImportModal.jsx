import { useRef, useState } from 'react'
import { Upload, X, AlertTriangle, CheckCircle2, CopyCheck, FileWarning } from 'lucide-react'
import { importFlights } from '../api'
import { invalidateCache } from '../hooks/useCachedQuery'

/**
 * Importação de voos a partir do CSV que o próprio Logbook exporta.
 *
 * O fluxo é sempre em dois tempos: o arquivo vai primeiro em modo simulação
 * (`dry_run`), a tela mostra linha a linha o que vai acontecer, e só então o
 * usuário confirma. Quem decide o veredito de cada linha é o backend — um
 * parser só, aqui e lá, senão a prévia acabaria mentindo sobre a gravação.
 */

const ESTILO_STATUS = {
  ok:         { cls: 'text-green-400',  Icon: CheckCircle2, rotulo: 'Novo' },
  duplicado:  { cls: 'text-amber-400',  Icon: CopyCheck,    rotulo: 'Já existe' },
  erro:       { cls: 'text-red-400',    Icon: AlertTriangle, rotulo: 'Erro' },
}

function Resumo({ previa }) {
  const itens = [
    { n: previa.validos,    rotulo: 'a importar', cls: 'text-green-400' },
    { n: previa.duplicados, rotulo: 'já existem', cls: 'text-amber-400' },
    { n: previa.erros,      rotulo: 'com erro',   cls: 'text-red-400' },
  ].filter(i => i.n > 0)

  if (itens.length === 0) {
    return <p className="text-slate-400 text-sm">Nenhuma linha encontrada no arquivo.</p>
  }

  return (
    <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
      {itens.map(i => (
        <span key={i.rotulo}>
          <strong className={i.cls}>{i.n}</strong>{' '}
          <span className="text-slate-400">{i.rotulo}</span>
        </span>
      ))}
    </div>
  )
}

export default function ImportModal({ open, onClose, onImported }) {
  const inputRef = useRef(null)
  const [nomeArquivo, setNomeArquivo] = useState('')
  const [conteudo, setConteudo] = useState('')
  const [previa, setPrevia] = useState(null)
  const [criarAeronaves, setCriarAeronaves] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')

  if (!open) return null

  const limpar = () => {
    setNomeArquivo('')
    setConteudo('')
    setPrevia(null)
    setCriarAeronaves(false)
    setErro('')
  }

  const fechar = () => { limpar(); onClose() }

  const escolherArquivo = async (e) => {
    const arquivo = e.target.files?.[0]
    if (!arquivo) return
    setErro('')
    setNomeArquivo(arquivo.name)
    try {
      const texto = await arquivo.text()
      setConteudo(texto)
      setOcupado(true)
      // Simulação: nada é gravado, só queremos o veredito de cada linha.
      const resultado = await importFlights({ csv: texto, dry_run: true })
      setPrevia(resultado)
    } catch (err) {
      setErro(err.response?.data?.detail || 'Não consegui ler o arquivo.')
      setPrevia(null)
    } finally {
      setOcupado(false)
    }
  }

  const reavaliar = async (criar) => {
    setCriarAeronaves(criar)
    if (!conteudo) return
    setOcupado(true)
    try {
      setPrevia(await importFlights({ csv: conteudo, dry_run: true, criar_aeronaves: criar }))
    } finally {
      setOcupado(false)
    }
  }

  const confirmar = async () => {
    setOcupado(true)
    setErro('')
    try {
      const resultado = await importFlights({
        csv: conteudo, dry_run: false, criar_aeronaves: criarAeronaves,
      })
      // O que entrou muda lista, contagem, estatísticas e rotas do mapa.
      invalidateCache('flights')
      invalidateCache('stats')
      invalidateCache('detailed-stats')
      invalidateCache('hours-by-year')
      invalidateCache('map-routes')
      if (resultado.aeronaves_criadas) invalidateCache('aircraft')
      onImported(resultado)
      limpar()
      onClose()
    } catch (err) {
      setErro(err.response?.data?.detail || 'Não consegui importar. Tente de novo.')
    } finally {
      setOcupado(false)
    }
  }

  const faltamAeronaves = (previa?.aeronaves_ausentes?.length ?? 0) > 0
  const podeConfirmar = previa && previa.validos > 0 && !ocupado &&
                        (!faltamAeronaves || criarAeronaves)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={fechar} />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="titulo-importacao"
        className="relative bg-surface border border-white/10 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[85vh] flex flex-col"
      >
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-white/10">
          <div className="flex items-center gap-3">
            <Upload size={18} className="text-blue-400" />
            <h2 id="titulo-importacao" className="text-white font-semibold">Importar voos</h2>
          </div>
          <button onClick={fechar} aria-label="Fechar" title="Fechar"
            className="text-muted-dim hover:text-white transition-colors">
            <X size={18} />
          </button>
        </div>

        <div className="px-6 py-5 overflow-y-auto space-y-5">
          <p className="text-slate-400 text-sm">
            Use um arquivo <strong className="text-slate-300">.csv</strong> no mesmo formato
            que o botão <strong className="text-slate-300">CSV</strong> desta tela exporta.
            Nada é gravado antes de você conferir a prévia.
          </p>

          {/*
            O input de arquivo fica ESCONDIDO e o botão é um <label>.

            O controle nativo desenha o próprio texto ("Nenhum arquivo
            selecionado") ao lado do botão, numa largura que o CSS não alcança:
            num celular de 375px ele era cortado no meio e aparecia como
            "nenhum arq...elecionado". Com um label o texto é nosso, quebra
            linha e cabe.
          */}
          <div>
            <input
              ref={inputRef}
              id="arquivo-csv"
              type="file"
              accept=".csv,text/csv"
              onChange={escolherArquivo}
              className="sr-only"
            />
            <label
              htmlFor="arquivo-csv"
              className="inline-flex items-center gap-2 py-2 px-4 rounded-lg
                         bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium
                         cursor-pointer transition-colors
                         focus-within:outline focus-within:outline-2 focus-within:outline-offset-2"
            >
              <Upload size={15} />
              {nomeArquivo ? 'Trocar arquivo' : 'Escolher arquivo'}
            </label>
            <p className="text-xs text-muted-dim mt-2 break-all">
              {nomeArquivo || 'Nenhum arquivo escolhido.'}
            </p>
          </div>

          {erro && (
            <p className="text-sm text-red-400 flex items-center gap-2">
              <FileWarning size={15} /> {erro}
            </p>
          )}

          {ocupado && <p className="text-sm text-slate-400">Conferindo o arquivo…</p>}

          {previa && !ocupado && (
            <>
              <Resumo previa={previa} />

              {faltamAeronaves && (
                <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-4 space-y-2">
                  <p className="text-sm text-amber-200">
                    {previa.aeronaves_ausentes.length === 1
                      ? 'Uma aeronave do arquivo não está cadastrada: '
                      : 'Estas aeronaves do arquivo não estão cadastradas: '}
                    <strong className="font-mono">{previa.aeronaves_ausentes.join(', ')}</strong>
                  </p>
                  <label className="flex items-center gap-2 text-sm text-amber-100 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={criarAeronaves}
                      onChange={e => reavaliar(e.target.checked)}
                      className="accent-amber-500"
                    />
                    Cadastrar essas aeronaves durante a importação
                  </label>
                </div>
              )}

              {previa.linhas.length > 0 && (
                <div className="border border-white/10 rounded-lg overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="bg-white/5 text-slate-400 uppercase">
                      <tr>
                        <th className="px-3 py-2 text-left">Linha</th>
                        <th className="px-3 py-2 text-left">Situação</th>
                        <th className="px-3 py-2 text-left">Voo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {previa.linhas.map(l => {
                        const { cls, Icon, rotulo } = ESTILO_STATUS[l.status] ?? ESTILO_STATUS.erro
                        return (
                          <tr key={l.linha} className="border-t border-white/5">
                            <td className="px-3 py-2 text-muted-dim font-mono">{l.linha}</td>
                            <td className={`px-3 py-2 ${cls}`}>
                              <span className="inline-flex items-center gap-1.5">
                                <Icon size={13} /> {rotulo}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-slate-300">
                              {l.voo ? (
                                <span className="font-mono">
                                  {l.voo.date} · {l.voo.origin_icao}→{l.voo.destination_icao} ·{' '}
                                  {l.voo.departure_time}Z–{l.voo.arrival_time}Z · {l.voo.registration}
                                </span>
                              ) : (
                                <span className="text-muted-dim">{l.mensagem}</span>
                              )}
                              {l.voo && l.mensagem && (
                                <span className="block text-muted-dim mt-0.5">{l.mensagem}</span>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-white/10">
          <button onClick={fechar}
            className="px-4 py-2 rounded-lg text-sm text-slate-400 hover:text-white bg-white/5 hover:bg-white/10 transition-colors">
            Cancelar
          </button>
          <button
            onClick={confirmar}
            disabled={!podeConfirmar}
            className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
          >
            {previa?.validos ? `Importar ${previa.validos} voo${previa.validos !== 1 ? 's' : ''}` : 'Importar'}
          </button>
        </div>
      </div>
    </div>
  )
}
