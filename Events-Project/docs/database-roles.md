# Papéis do banco de produção: aplicação sem permissão de alterar a estrutura

Hoje a aplicação e as migrações usam a mesma credencial (`EVENTMAP_PRODUCTION_DATABASE_URL`), que pode criar, alterar e apagar tabelas. Este guia separa as duas:

| Variável na Vercel (Production) | Papel | Pode |
|---|---|---|
| `EVENTMAP_PRODUCTION_DATABASE_URL` | `eventmap_app` (novo) | ler e gravar dados (SELECT, INSERT, UPDATE, DELETE) |
| `EVENTMAP_MIGRATION_DATABASE_URL` | dono atual das tabelas | alterar a estrutura; usada só por `scripts/migrate-on-production.cjs` no build |

**O que ganha:** uma falha no código da aplicação (por exemplo, uma consulta mal montada) não consegue apagar nem alterar tabelas.

**O que não resolve:** a Vercel entrega todas as variáveis ao build e às funções. Quem conseguir executar código no servidor ainda lê a URL de migração. Proteção total exigiria rodar as migrações fora da Vercel, por exemplo num GitHub Action com segredo próprio.

## Passos (nesta ordem)

### 1. Criar o papel da aplicação

Conecte com a credencial atual (a dona das tabelas) e rode o SQL abaixo. Troque `TROQUE_POR_UMA_SENHA_FORTE` por uma senha gerada (32+ caracteres) e não salve essa senha em arquivo do repositório.

```sql
CREATE ROLE eventmap_app LOGIN PASSWORD 'TROQUE_POR_UMA_SENHA_FORTE';
GRANT CONNECT ON DATABASE current_database_name TO eventmap_app; -- troque pelo nome do banco (SELECT current_database();)
GRANT USAGE ON SCHEMA public TO eventmap_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO eventmap_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO eventmap_app;
-- Tabelas criadas por migrações futuras (feitas pelo dono) já nascem liberadas para a aplicação:
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO eventmap_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO eventmap_app;
```

`ALTER DEFAULT PRIVILEGES` vale para objetos criados pelo papel que roda o comando: rode com o mesmo usuário que roda as migrações.

### 2. Testar o papel novo antes de trocar

Com a URL do `eventmap_app`:

```sql
SELECT count(*) FROM "Events";          -- deve funcionar
CREATE TABLE teste_sem_permissao (id int); -- deve falhar com "permission denied"
```

### 3. Trocar as variáveis na Vercel (Production)

1. Crie `EVENTMAP_MIGRATION_DATABASE_URL` com a URL **atual** (a do dono). Marque como Sensitive.
2. Troque `EVENTMAP_PRODUCTION_DATABASE_URL` pela URL do `eventmap_app`.
3. Faça um redeploy. No Build Log deve aparecer `[migrate] using the migration database role`.

### Voltar atrás

Recoloque em `EVENTMAP_PRODUCTION_DATABASE_URL` a URL do dono e apague `EVENTMAP_MIGRATION_DATABASE_URL`. O build volta a usar uma credencial só, como antes.
