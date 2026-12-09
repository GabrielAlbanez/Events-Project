# Como contribuir

Obrigado por querer ajudar o EventMap. Este guia é curto de propósito. O fluxo completo está em [docs/git-workflow.md](docs/git-workflow.md).

## Antes de começar

- Procure nas [issues](../../issues) se a ideia ou o bug já foi registrado.
- Para mudanças grandes, abra uma issue antes e combine o escopo.
- Nunca use o banco ou os segredos de produção. Veja [Rodar localmente](README.md#-rodar-localmente).

## Passo a passo

1. Faça um fork e crie uma branch a partir da `main` atualizada, no formato `tipo/tema-AAAAMMDD`. Exemplos: `feat/lista-espera-20261210`, `fix/pix-qr-20261210`, `docs/readme-20261210`.
2. Faça commits pequenos no padrão [Conventional Commits](https://www.conventionalcommits.org/): `feat`, `fix`, `refactor`, `style`, `docs`, `test`, `chore`, `ci`.
3. Rode as verificações dentro de `Events-Project/`:

   ```bash
   npm run typecheck
   npm run lint
   npm run test:offline
   npx next build
   ```

4. Abra o pull request usando o modelo. Se a mudança for visual, inclua prints de antes e depois (390 px no celular e 1280 px no desktop).

## Regras importantes

- **Migrações do Prisma** precisam ser aditivas e compatíveis com a versão anterior, porque rodam no build da Vercel.
- **Segredos** ficam só em variáveis de ambiente. Nunca em commits, prints ou logs.
- **Prints** não podem mostrar contas, e-mails, notificações privadas nem ferramentas de desenvolvimento.

## Segurança

Achou uma vulnerabilidade? Não abra uma issue pública. Veja o [SECURITY.md](SECURITY.md).
