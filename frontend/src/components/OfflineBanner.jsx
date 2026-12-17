import { CloudOff } from 'lucide-react'
import { useOnlineStatus } from '../hooks/useOnlineStatus'

/**
 * Faixa de aviso quando a conexão cai.
 *
 * Sem ela o app offline parece quebrado: os dados em cache aparecem, mas
 * qualquer gravação falha com erro genérico e o usuário não sabe por quê.
 */
export default function OfflineBanner() {
  const online = useOnlineStatus()
  if (online) return null

  return (
    <div
      role="status"
      className="flex items-center justify-center gap-2 bg-amber-500/15 border-b border-amber-500/30 px-4 py-2 text-xs text-amber-200"
    >
      <CloudOff size={14} className="shrink-0" />
      <span>
        Sem conexão — mostrando os dados já carregados. Novos registros só serão
        salvos quando a internet voltar.
      </span>
    </div>
  )
}
