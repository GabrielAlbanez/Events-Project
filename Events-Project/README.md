# EventMap — aplicação web

Código do site (Next.js 15, React 19, Prisma e Socket.IO). Rode todos os comandos npm **nesta pasta**, não na raiz do monorepositório.

- **[README principal](../README.md)**: visão geral, telas, arquitetura e como rodar.
- **[Documentação técnica](docs/README.md)**: índice de todos os guias.
- **[Fluxo de Git](../docs/git-workflow.md)**: branches, commits, deploy, migrações e limpeza.
- [Site em produção](https://events-project-lake.vercel.app/) · [Demonstração sem cadastro](https://events-project-lake.vercel.app/demonstracao)

```bash
npm ci --legacy-peer-deps
npm run prisma:generate
npm run dev:socket        # Next.js + Socket.IO + workers (banco de desenvolvimento)
npm run test:offline      # suítes offline, sem banco nem rede
```
