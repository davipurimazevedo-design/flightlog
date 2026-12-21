import { useEffect, useState } from 'react'
import { getAircraft, createAircraft, deleteAircraft } from '../api'
import { Plane, Trash2, PlusCircle } from 'lucide-react'
import { useToast } from '../components/Toast'
import ConfirmModal from '../components/ConfirmModal'
import { useCachedQuery, invalidateCache } from '../hooks/useCachedQuery'
import { Skeleton } from '../components/Skeleton'
import { aircraftLabel, semIdentificacao } from '../lib/utils'

export default function Aircraft() {
  const [form, setForm] = useState({ registration: '', model: '' })
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')
  const [confirmId, setConfirmId] = useState(null)
  const toast = useToast()

  // Mesma chave usada pelo formulário de voo: cadastrar aqui já deixa o dropdown
  // de lá em dia, e vice-versa.
  const { data, loading, error: loadError, refetch } = useCachedQuery('aircraft', getAircraft)
  const list = data ?? []

  useEffect(() => {
    if (loadError) toast('Não consegui carregar as aeronaves.', 'error')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadError])

  // Depois de gravar ou apagar, o cache fica velho: descarta e busca de novo,
  // senão a próxima tela mostraria a lista anterior.
  // Qual aeronave está sendo confirmada — a mensagem precisa dizer o que some.
  const confirmAeronave = list.find(a => a.id === confirmId)

  const recarregar = () => {
    invalidateCache('aircraft')
    return refetch().catch(() => {})
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    try {
      await createAircraft(form)
      setForm({ registration: '', model: '' })
      setAdding(false)
      toast('Aeronave cadastrada!', 'success')
      recarregar()
    } catch (err) {
      setError(err.response?.data?.detail || 'Erro ao cadastrar aeronave')
    }
  }

  const handleDelete = async () => {
    const id = confirmId
    setConfirmId(null)
    try {
      await deleteAircraft(id)
      toast('Aeronave excluída.', 'warning')
      recarregar()
    } catch (err) {
      toast(err.response?.data?.detail || 'Não consegui excluir a aeronave.', 'error')
    }
  }

  /*
   * A "N/A" do importador entra na lista (os voos importados apontam para ela
   * e precisam de um lugar para aparecer), mas não entra na contagem: quem tem
   * nove aeronaves não quer ler que tem dez.
   */
  const semIdent = list.filter(semIdentificacao).length
  const cadastradas = list.length - semIdent

  return (
    <div className="p-4 md:p-8 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Aeronaves</h1>
          <p className="text-slate-400 text-sm mt-1">
            {cadastradas} aeronave{cadastradas !== 1 ? 's' : ''} cadastrada{cadastradas !== 1 ? 's' : ''}
            {semIdent > 0 && ' · 1 sem identificação, dos voos importados'}
          </p>
        </div>
        <button
          onClick={() => setAdding(v => !v)}
          className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
        >
          <PlusCircle size={16} /> Nova Aeronave
        </button>
      </div>

      {adding && (
        <form onSubmit={handleSubmit} className="bg-surface border border-white/10 rounded-xl p-5 space-y-4">
          <h2 className="text-white font-semibold">Cadastrar aeronave</h2>
          {error && <p className="text-red-400 text-sm">{error}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Matrícula</label>
              <input
                className="w-full bg-background border border-white/10 rounded-lg px-3 py-2 text-white text-sm uppercase focus:outline-none focus:border-blue-500"
                placeholder="PR-ABC"
                value={form.registration}
                onChange={e => setForm(p => ({ ...p, registration: e.target.value.toUpperCase() }))}
                required
              />
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Modelo</label>
              <input
                className="w-full bg-background border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-blue-500"
                placeholder="Cessna 172"
                value={form.model}
                onChange={e => setForm(p => ({ ...p, model: e.target.value }))}
                required
              />
            </div>
          </div>
          <div className="flex gap-3">
            <button type="submit" className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors">
              Salvar
            </button>
            <button type="button" onClick={() => setAdding(false)} className="text-slate-400 hover:text-white px-4 py-2 rounded-lg text-sm transition-colors">
              Cancelar
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4" aria-busy="true">
          <span className="sr-only">Carregando as aeronaves…</span>
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} aria-hidden="true" className="bg-surface border border-white/10 rounded-xl p-5 flex items-start gap-4">
              <Skeleton className="h-9 w-9 shrink-0 rounded-lg" />
              <div className="flex-1 min-w-0 space-y-2">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-3 w-32" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {list.map(a => (
              <div key={a.id} className="bg-surface border border-white/10 rounded-xl p-5 flex items-start gap-4">
                <div className="bg-blue-500/10 text-blue-400 p-2 rounded-lg">
                  <Plane size={20} />
                </div>
                {/*
                  O cartão imprimia "N/A" e "Desconhecido" crus, enquanto o
                  cabeçalho já falava em "1 sem identificação": duas palavras
                  diferentes para a mesma linha. Agora as duas combinam.
                */}
                <div className="flex-1 min-w-0">
                  {semIdentificacao(a) ? (
                    <>
                      <p className="font-semibold text-white truncate">Sem identificação</p>
                      <p className="text-slate-400 text-sm truncate">Dos voos importados sem aeronave</p>
                    </>
                  ) : (
                    <>
                      <p className="font-mono font-bold text-white truncate">{a.registration}</p>
                      <p className="text-slate-400 text-sm truncate">{a.model}</p>
                    </>
                  )}
                </div>
                <button
                  onClick={() => setConfirmId(a.id)}
                  title={`Excluir ${aircraftLabel(a)}`}
                  aria-label={`Excluir a aeronave ${aircraftLabel(a)}`}
                  className="text-muted-dim hover:text-red-400 transition-colors"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>

          {list.length === 0 && !adding && (
            <div className="bg-surface border border-white/10 rounded-xl p-12 text-center text-muted-dim">
              Nenhuma aeronave cadastrada.
            </div>
          )}
        </>
      )}

      <ConfirmModal
        open={confirmId !== null}
        title="Excluir aeronave"
        message={confirmAeronave
          ? `Excluir a aeronave ${aircraftLabel(confirmAeronave)}? Só é possível se ela não tiver voos registrados — caso contrário, exclua ou reatribua os voos antes.`
          : ''}
        onConfirm={handleDelete}
        onCancel={() => setConfirmId(null)}
      />
    </div>
  )
}
