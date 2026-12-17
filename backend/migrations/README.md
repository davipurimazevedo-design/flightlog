# Migrations

Mudanças de schema e de segurança do banco, em SQL puro, para rodar no **SQL
Editor do Supabase**. Não há Alembic no projeto: as tabelas nascem do
`Base.metadata.create_all` (`backend/main.py`), então estes arquivos cobrem o
que o SQLAlchemy não expressa — RLS, policies, privilégios.

## Regras

- Numeração sequencial: `001_`, `002_`, …
- Todo arquivo tem um par `_rollback.sql`.
- Tudo dentro de `BEGIN; … COMMIT;` para aplicar ou falhar inteiro.
- Nenhuma migration é aplicada automaticamente. Davi revisa e roda à mão.

## Histórico

| # | Arquivo | O que faz | Aplicada em |
|---|---------|-----------|-------------|
| 001 | `001_enable_rls.sql` | Liga RLS em `profiles`, `aircraft`, `flights`, `airports` e cria policies por dono | _pendente_ |

Ao aplicar, preencha a data na tabela acima.
