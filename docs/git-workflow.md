# 🌿 Fluxo de Git do EventMap

Como as mudanças saem de uma branch e chegam à produção, e como manter o repositório limpo.

[← Voltar ao README](../README.md)

## Sumário

- [Visão geral](#-visão-geral)
- [Branches](#-branches)
- [Commits](#-commits)
- [Do código à produção](#-do-código-à-produção)
- [Migrações de banco](#-migrações-de-banco)
- [Worktrees](#-worktrees)
- [Limpeza](#-limpeza)
- [O que nunca vai para o Git](#-o-que-nunca-vai-para-o-git)

## 🗺 Visão geral

```mermaid
flowchart LR
  A["main atualizada<br/>git fetch origin main"] --> B["branch da entrega<br/>tipo/tema-AAAAMMDD"]
  B --> C["commits pequenos<br/>Conventional Commits"]
  C --> D{"validação local<br/>typecheck · lint · testes · build"}
  D -- falhou --> C
  D -- passou --> E["integra na main<br/>fast-forward ou PR"]
  E --> F["Web CI<br/>GitHub Actions"]
  E --> G["Deploy de produção<br/>Vercel + prisma migrate deploy"]
  G --> H["confere a produção<br/>páginas, logs e erros"]
  H --> I["apaga a branch"]
```

| Ambiente | Origem | Quando atualiza |
| --- | --- | --- |
| **Produção web** (Vercel) | `main` | A cada push na `main` |
| **Tempo real** (Render) | `main` | Deploy do serviço Socket.IO (independente da Vercel) |
| **Preview** (Vercel) | qualquer branch enviada ao GitHub | A cada push na branch (veja o cuidado com [migrações](#-migrações-de-banco)) |

## 🌱 Branches

| Branch | Para quê |
| --- | --- |
| `main` | Produção. Sempre deployável, sem commits quebrados. |
| `feat/…`, `fix/…`, `docs/…`, `chore/…` | Entregas feitas à mão. |
| `codex/…`, `claude/…` | Entregas feitas com agentes de IA (mesmas regras). |

**Nome:** `tipo/tema-AAAAMMDD`, por exemplo `codex/hero-carousel-20261204` ou `fix/checkin-iphone-20261203`.

- Crie sempre a partir da `main` remota mais recente: `git fetch origin main && git switch -c tipo/tema-AAAAMMDD origin/main`.
- Uma branch por entrega. Se a entrega crescer, quebre em branches menores.
- Antes de integrar, confira se a `main` andou. Se andou, traga a branch para cima da `main` nova (merge da `main` ou cherry-pick numa branch nova) e **valide de novo**.

## ✍️ Commits

Padrão [Conventional Commits](https://www.conventionalcommits.org/), com o assunto em inglês no imperativo (como no histórico atual):

| Tipo | Uso | Exemplo real |
| --- | --- | --- |
| `feat` | Funcionalidade nova | `feat: admins can grant a courtesy highlight to any event and notify the organizer` |
| `fix` | Correção | `fix: agenda toolbar scrolls with the page on phones` |
| `style` | Visual, sem mudar comportamento | `style: chat screen in the brand glass look` |
| `docs` | Documentação | `docs: expand EventMap repository README` |
| `chore` | Dependências e manutenção | `chore: upgrade bcrypt to 6 and nodemailer to 10` |
| `ci` | Pipelines | `ci: valida web socket e regressoes em ambiente isolado` |

O corpo do commit explica **por que** a mudança existe e o que ela não cobre.

## 🚀 Do código à produção

Dentro de `Events-Project/`:

```bash
npm run typecheck                                  # TypeScript do site
npx tsc --project tsconfig.server.json --noEmit    # TypeScript do servidor Socket.IO
npm run lint
npm run test:offline                               # suítes verify-*.cjs, sem banco nem rede
npx next build                                     # build sem rodar migrações
```

> [!IMPORTANT]
> `npm run build` executa `scripts/migrate-on-production.cjs` antes do `next build`. Para validar localmente, use `npx next build` (ou um `DATABASE_URL` inválido), nunca o banco de produção.

Checklist para integrar na `main`:

1. Diff revisado, só com os arquivos da entrega.
2. Os cinco comandos acima passando.
3. `git fetch origin main` e a branch contendo a `main` atual (`git merge-base --is-ancestor origin/main HEAD`).
4. Push para a `main` (fast-forward) ou merge do pull request. Nada de `--force` na `main`.
5. Acompanhar o deploy na Vercel até `READY`, abrir as páginas afetadas e conferir os erros de runtime.
6. Apagar a branch local e a remota.

## 🗄 Migrações de banco

> [!CAUTION]
> Os builds de **preview** da Vercel também rodam `prisma migrate deploy`. Enviar ao GitHub uma branch com migração pode aplicá-la no banco antes de a `main` ser publicada.

Regras:

- Migrações são **aditivas e compatíveis** com a versão anterior do código: criar tabela, coluna opcional ou índice, sim; apagar ou renomear coluna em uso, não.
- Remoções seguem o padrão *expand → migrate → contract*, em entregas separadas.
- Não envie branches com migração para o GitHub antes de estarem prontas para produção.
- Confira a migração sem banco com `npx prisma migrate diff --from-schema-datamodel <antigo> --to-schema-datamodel prisma/schema.prisma --script`.
- Não rode `prisma format` no schema inteiro: ele reformata o arquivo todo e polui o diff.

## 🗂 Worktrees

Para trabalhar em mais de uma entrega ao mesmo tempo sem misturar arquivos, use worktrees, uma pasta por branch:

```bash
git worktree add ../eventmap-tema -b codex/tema-20261204 origin/main
cd ../eventmap-tema/Events-Project && npm ci --legacy-peer-deps && npx prisma generate
```

Depois do merge: `git worktree remove ../eventmap-tema` e `git branch -d codex/tema-20261204`. Worktrees em pastas temporárias do sistema podem ser apagadas pela limpeza do Windows; prefira pastas dentro de `EventsApp/`.

## 🧹 Limpeza

Rotina sugerida, uma vez por semana:

```bash
git fetch --all --prune                              # remove referências de branches apagadas no GitHub
git branch -r --merged origin/main                   # branches remotas já integradas: podem ser apagadas
git branch --merged origin/main                      # o mesmo para as locais
git cherry -v origin/main origin/<branch>            # "+" = commit que ainda não está na main
git worktree list && git worktree prune              # worktrees órfãs
```

Uma branch que não aparece em `--merged` pode já estar na `main` por cherry-pick ou squash. `git cherry` mostra com `-` os commits equivalentes já integrados e com `+` os que ainda faltam.

## 🔒 O que nunca vai para o Git

- `.env` e qualquer variação, chaves, certificados (`.pem`, `.key`, `.p12`), keystores.
- `.claude/settings.local.json`, `.superpowers/`, pastas de build (`.next/`, `dist/`) e `node_modules/`.
- Dados reais de usuários, URLs de conexão do banco e tokens, inclusive em logs, capturas e exemplos.

Esses caminhos já estão no [`.gitignore`](../.gitignore). Se um segredo for commitado por engano, troque a credencial no provedor: apagar o commit não basta.
