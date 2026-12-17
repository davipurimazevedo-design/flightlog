import { useEffect, useState } from 'react'

/**
 * Diz se o navegador acha que está com conexão.
 *
 * `navigator.onLine` só garante o negativo: false significa mesmo sem rede,
 * true significa "tem interface de rede", que pode ser um wi-fi de hotel que
 * não leva a lugar nenhum. Para o indicador de offline isso basta — é melhor
 * avisar de menos do que acusar queda que não houve.
 */
export function useOnlineStatus() {
  const [online, setOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  )

  useEffect(() => {
    const entrou = () => setOnline(true)
    const caiu = () => setOnline(false)
    window.addEventListener('online', entrou)
    window.addEventListener('offline', caiu)
    return () => {
      window.removeEventListener('online', entrou)
      window.removeEventListener('offline', caiu)
    }
  }, [])

  return online
}
