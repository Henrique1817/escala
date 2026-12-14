# Supabase — schema versionado

Projeto remoto: **escala** (`zufvvudijgtvvtupycoi`, sa-east-1).

## Migrations aplicadas

| Versão | Nome |
|--------|------|
| `20261211135918` | `create_escala_schema` — tabelas, RLS, grants, triggers |
| `20261211140644` | `fix_set_updated_at_search_path` — `search_path` na função |
| `20261214175134` | `multi_store_vacations` — N lojas/workspace, `store_id`, `reason`, `vacation_periods` |

Estas pastas espelham o histórico em `supabase_migrations.schema_migrations`.
**Não altere arquivos já aplicados**; crie uma migration nova.

## Fluxo

1. Alterar schema em ambiente remoto com SQL de teste (MCP `execute_sql` / SQL Editor).
2. Quando estável, registrar com MCP `apply_migration` **e** gravar o mesmo SQL em `migrations/`.
3. Ou: `npx supabase migration new <nome>` → editar o `.sql` → `npx supabase db push`.

## Seed de dados

Dados demo da farmácia: `npm run db:seed` (`scripts/seed-supabase.mjs`), não faz parte do DDL.
