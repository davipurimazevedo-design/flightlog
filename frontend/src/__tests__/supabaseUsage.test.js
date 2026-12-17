import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Teste-guarda da migration 001 (RLS).
 *
 * As policies de backend/migrations/001_enable_rls.sql partem de uma premissa:
 * o frontend usa o Supabase SOMENTE para autenticacao, nunca para ler ou
 * escrever tabelas. Todo dado passa pela API FastAPI, que fala com o Postgres
 * como dono das tabelas e por isso passa por fora do RLS.
 *
 * Se alguem passar a usar `supabase.from(...)`, `.rpc(...)` ou `.storage`, o
 * acesso deixa de ser pelo backend e as policies viram caminho critico:
 * precisam ser revistas antes, ou a tela quebra em producao com lista vazia.
 * Este teste faz esse aviso chegar no CI em vez de na producao.
 */
const SRC = join(__dirname, '..')

function arquivosFonte(dir) {
  return readdirSync(dir).flatMap((nome) => {
    const caminho = join(dir, nome)
    if (statSync(caminho).isDirectory()) {
      return nome === 'node_modules' ? [] : arquivosFonte(caminho)
    }
    return /\.(js|jsx)$/.test(nome) ? [caminho] : []
  })
}

describe('uso do cliente Supabase', () => {
  it('nao acessa tabelas direto — so auth (premissa da migration 001/RLS)', () => {
    const proibido = /supabase\s*\.\s*(from|rpc|storage)\b/
    const infratores = arquivosFonte(SRC)
      .filter((caminho) => !caminho.includes('__tests__'))
      .filter((caminho) => proibido.test(readFileSync(caminho, 'utf8')))
      .map((caminho) => caminho.slice(SRC.length + 1))

    expect(infratores).toEqual([])
  })
})
