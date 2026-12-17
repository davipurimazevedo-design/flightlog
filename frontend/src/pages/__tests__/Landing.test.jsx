import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import Landing from '../Landing'

// Se a landing importasse a api, este mock apontaria o dedo: qualquer chamada
// aqui vira erro, porque a página de visitante não pode ler o banco de usuários.
vi.mock('../../api', () => new Proxy({}, {
  get: (_, nome) => () => { throw new Error(`a landing chamou a API: ${String(nome)}`) },
}))

const renderizar = () => render(<MemoryRouter><Landing /></MemoryRouter>)

describe('landing pública', () => {
  it('oferece os dois caminhos de entrada', () => {
    renderizar()
    expect(screen.getAllByRole('link', { name: /criar conta/i }).length).toBeGreaterThan(0)
    expect(screen.getByRole('link', { name: /já tenho conta/i })).toHaveAttribute('href', '/login')
    expect(screen.getByRole('link', { name: /^entrar$/i })).toHaveAttribute('href', '/login')
  })

  it('não mostra número nenhum de uso', () => {
    const { container } = renderizar()
    // A versão é o único número legítimo na página.
    const texto = container.textContent.replace(/v\d+\.\d+\.\d+/, '')
    expect(texto).not.toMatch(/\d/)
  })

  it('avisa que não substitui o diário oficial', () => {
    renderizar()
    expect(screen.getByText(/não substitui o diário de bordo oficial/i)).toBeInTheDocument()
  })

  it('avisa que a conta passa por aprovação', () => {
    renderizar()
    expect(screen.getByText(/passam por aprovação/i)).toBeInTheDocument()
  })

  it('leva aos termos e à privacidade', () => {
    renderizar()
    expect(screen.getByRole('link', { name: /termos de uso/i })).toHaveAttribute('href', '/termos')
    expect(screen.getByRole('link', { name: /política de privacidade/i }))
      .toHaveAttribute('href', '/privacidade')
  })
})
