<div align="center">

# 📍 EventMap

**Descubra o que acontece perto de você. Publique, venda e faça o check-in do seu evento em um só lugar.**

[![Site no ar](https://img.shields.io/badge/site-no%20ar-c7f34a?style=for-the-badge&labelColor=0b0f19)](https://events-project-lake.vercel.app/)
[![Demonstração](https://img.shields.io/badge/demonstração-sem%20cadastro-2f5bff?style=for-the-badge&labelColor=0b0f19)](https://events-project-lake.vercel.app/demonstracao)
[![Web CI](https://img.shields.io/github/actions/workflow/status/GabrielAlbanez/Events-Project/ci.yml?branch=main&label=web%20ci&style=for-the-badge&labelColor=0b0f19)](https://github.com/GabrielAlbanez/Events-Project/actions/workflows/ci.yml)

![Next.js](https://img.shields.io/badge/Next.js-15.5-000?logo=nextdotjs)
![React](https://img.shields.io/badge/React-19-149eca?logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-6-2d3748?logo=prisma)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Neon-4169e1?logo=postgresql&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Socket.IO-4-010101?logo=socketdotio)
![Tailwind](https://img.shields.io/badge/Tailwind-3-06b6d4?logo=tailwindcss&logoColor=white)

[Ver o site](https://events-project-lake.vercel.app/) · [Para organizadores](https://events-project-lake.vercel.app/para-organizadores) · [Roadmap](ROADMAP.md) · [Como contribuir](CONTRIBUTING.md) · [Como o Git é organizado](docs/git-workflow.md) · [Documentação técnica](Events-Project/docs/README.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="Events-Project/docs/portfolio/home-desktop-dark.jpg">
  <img alt="Página inicial do EventMap com a busca assistida por IA e o carrossel de destaques" src="Events-Project/docs/portfolio/home-desktop-light.jpg" width="900">
</picture>

</div>

---

## Sumário

- [O que é](#-o-que-é)
- [Telas](#-telas)
- [Funcionalidades](#-funcionalidades)
- [Arquitetura](#-arquitetura)
- [Estrutura do repositório](#-estrutura-do-repositório)
- [Rodar localmente](#-rodar-localmente)
- [Qualidade e testes](#-qualidade-e-testes)
- [Roadmap](#-roadmap)
- [Como trabalhamos com Git](#-como-trabalhamos-com-git)
- [Limites conhecidos](#️-limites-conhecidos)

## 💡 O que é

O EventMap junta, em um só produto, quem procura o que fazer e quem organiza eventos:

| Para quem | O que encontra |
| --- | --- |
| **Visitante** | Mapa e agenda com filtros, busca em linguagem natural ("algo grátis perto de mim"), página de cada evento com local, horário, preço e fonte oficial |
| **Participante** | Inscrição, lista de espera, ingresso por Pix, QR Code de entrada, lembretes, chat, comunidade e conexões opcionais |
| **Organizador** | Publicação grátis, venda de ingressos com o Pix caindo na própria conta, cupons, check-in pela câmera do celular, kit de divulgação e destaque pago |
| **Administração** | Moderação, triagem de eventos importados por IA, denúncias, destaques (pagos e cortesia), painel de crescimento e depoimentos |

## 🖼 Telas

Capturas reais da produção, feitas em sessão anônima em 04/12/2026 e 09/12/2026 ([como atualizar](Events-Project/docs/portfolio/README.md)).

<table>
  <tr>
    <td colspan="2"><img src="Events-Project/docs/portfolio/conheca-desktop-dark.jpg" alt="Página Como funciona: a sua cidade em um mapa, com cartões de eventos reais e aviso de Pix aprovado"><br><sub><b>Como funciona</b>: do primeiro clique ao QR Code de entrada, com demonstração interativa feita com eventos reais da agenda</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="Events-Project/docs/portfolio/agenda-desktop-light.jpg" alt="Agenda de eventos com filtros rápidos e o próximo evento em destaque"><br><sub><b>Agenda</b>: filtros por período e categoria, visão em lista ou calendário</sub></td>
    <td width="50%"><img src="Events-Project/docs/portfolio/evento-desktop-dark.jpg" alt="Página de um evento em destaque com borda verde-lima e selo Destaque"><br><sub><b>Página do evento</b>: um destaque ativo ganha a borda e o selo verde-lima</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="Events-Project/docs/portfolio/organizadores-desktop-dark.jpg" alt="Página para organizadores: encha seu próximo evento e receba o Pix direto na sua conta"><br><sub><b>Para organizadores</b>: página de vendas com calculadora de receita</sub></td>
    <td width="50%"><img src="Events-Project/docs/portfolio/demonstracao-desktop-light.jpg" alt="Demonstração guiada com eventos fictícios"><br><sub><b>Demonstração</b>: jornada completa sem cadastro e sem gravar nada</sub></td>
  </tr>
</table>

<table>
  <tr>
    <td align="center"><img src="Events-Project/docs/portfolio/home-mobile-dark.jpg" alt="Página inicial no celular, tema escuro" width="200"><br><sub>Início</sub></td>
    <td align="center"><img src="Events-Project/docs/portfolio/agenda-mobile-light.jpg" alt="Agenda no celular, tema claro" width="200"><br><sub>Agenda</sub></td>
    <td align="center"><img src="Events-Project/docs/portfolio/evento-mobile-light.jpg" alt="Página do evento no celular" width="200"><br><sub>Evento</sub></td>
    <td align="center"><img src="Events-Project/docs/portfolio/conheca-mobile-dark.jpg" alt="Como funciona no celular, com a barra de navegação inferior" width="200"><br><sub>Como funciona</sub></td>
    <td align="center"><img src="Events-Project/docs/portfolio/login-mobile-dark.jpg" alt="Login no celular, tema escuro" width="200"><br><sub>Login</sub></td>
  </tr>
</table>

## ✨ Funcionalidades

<details open>
<summary><b>Descobrir</b></summary>

- Mapa com pins por data e prévia flutuante, agenda por período, calendário e filtros por categoria, preço e local.
- Busca assistida por IA em linguagem natural, que responde sem IA quando a pergunta é simples.
- Alertas de busca, páginas públicas de promotores e widget incorporável.
- Eventos importados de fontes públicas por IA, sempre revisados um a um antes de publicar.

</details>

<details>
<summary><b>Participar</b></summary>

- Inscrição com lista de espera e liberação de vaga.
- Ingressos pagos por Pix (Mercado Pago), cupons de desconto e QR Code assinado para a entrada.
- Calendário ICS, lembretes e notificações push, com central de notificações no estilo iOS.
- Instalação como app (PWA) no Android e no iPhone.

</details>

<details>
<summary><b>Conectar</b></summary>

- Chat por evento, comunidade (perguntas, enquetes, programação, achados e perdidos) e salas de amigos.
- Conexões opcionais (amizade, companhia ou paquera): a conversa só abre com interesse mútuo, e todas ficam numa caixa de entrada.
- Tempo real via Socket.IO: presença, mensagens e atualizações da agenda sem recarregar.

</details>

<details>
<summary><b>Organizar</b></summary>

- Publicação grátis, rascunhos, recorrência, edição e triagem com passo a passo.
- Check-in pela câmera do celular, inclusive no Safari do iPhone (leitura de QR com jsQR quando o navegador não tem `BarcodeDetector`).
- Kit de divulgação, métricas de visualização, dicas automáticas e depoimentos revisados.
- Destaque pago (Pix com aprovação) que coloca o evento no topo, no carrossel e no mapa.

</details>

<details>
<summary><b>Administrar</b></summary>

- Fila de moderação, denúncias de conteúdo e de conexões, auditoria e personificação segura para suporte.
- Destaques: aprovação dos pedidos pagos e **cortesia**, em que o admin destaca qualquer evento publicado (inclusive pelo botão na página do evento) e o organizador é notificado.
- Painel de crescimento (visitas, conversão e receita), depoimentos e uso da IA.

</details>

<details>
<summary><b>Privacidade e segurança</b></summary>

- A descoberta por lista funciona com o Google Maps desligado: o mapa e as sugestões de endereço só carregam quando a pessoa ativa a integração.
- A localização só é pedida depois de uma ação explícita. O aviso fica lembrado durante a sessão da aba, sem guardar coordenadas, e a permissão continua sob controle do navegador.
- As métricas opcionais de visualizações e cliques vêm desligadas por padrão e podem ser revistas na política de privacidade.
- A importação administrativa registra a fonte pública de cada evento e exige aprovação individual antes de publicar.
- Exclusão de conta, revogação de sessões e pedidos de privacidade (LGPD).
- Autorização sempre no servidor, validação com Zod, mídia em Blob privado e segredos só em variáveis de ambiente.

[Política e preferências](https://events-project-lake.vercel.app/privacidade) · [Solicitações de privacidade](https://events-project-lake.vercel.app/privacidade/solicitacoes) · [Procedimento operacional](Events-Project/docs/privacy-operations.md)

</details>

## 🏗 Arquitetura

```mermaid
flowchart LR
  B["Navegador / PWA<br/>React 19 + Next.js 15"]
  subgraph Vercel
    W["Next.js App Router<br/>páginas, APIs e server actions"]
  end
  subgraph Render
    R["Servidor Socket.IO<br/>workers de notificação e lembretes"]
  end
  DB[("PostgreSQL<br/>Neon + Prisma")]
  B -->|HTTPS| W
  B <-->|WSS + ticket curto| R
  W --> DB
  R -->|LISTEN/NOTIFY e consultas| DB
  W --> BL[Vercel Blob privado]
  W --> MP[Mercado Pago / Pix]
  W --> AI[IA: Gemini e Groq]
  W --> AU[Google OAuth e SMTP]
  B --> GM[Google Maps]
  R --> WP[Web Push]
```

- **Escritas** passam por APIs ou server actions com autorização no servidor. A alteração e o sinal de tempo real são gravados na mesma transação; o worker avisa os clientes autorizados, que buscam os dados de novo.
- **Tempo real** roda num processo separado (Render), porque a Vercel não mantém WebSocket aberto. Tickets curtos autenticam a conexão.
- **Migrações** do Prisma rodam no build da Vercel. Por isso toda migração é aditiva e compatível com a versão anterior (veja [Migrações de banco](docs/git-workflow.md#-migrações-de-banco)).
Mais detalhes em [Events-Project/docs/architecture.md](Events-Project/docs/architecture.md).

### 📱 Aplicativo mobile

O app usa React Native, Expo Router e TypeScript. O frontend e a API mobile são independentes da aplicação web e compartilham o mesmo PostgreSQL. O link de produção no topo abre a versão web.

[Configuração e execução do app](events-project-mobile/README.md) · [API mobile](events-project-mobile/server/README.md)

## 📁 Estrutura do repositório

Monorepositório com o site e o app mobile:

```text
.
├── Events-Project/            → aplicação web (Next.js): rode os comandos npm aqui
│   ├── app/                   → páginas, rotas de API e server actions
│   │   ├── (publicRoutes)/ (private)/ (adminRoutes)/ (auth)/
│   │   ├── (actions)/         → server actions por domínio
│   │   └── api/               → handlers HTTP (eventos, ingressos, push, webhooks…)
│   ├── components/
│   │   ├── MyComponents/      → componentes de produto (mapa, eventos, destaques, vendas…)
│   │   └── ui/                → componentes de interface compartilhados
│   ├── lib/                   → serviços, autorização, consultas e integrações
│   ├── prisma/                → schema.prisma e migrações
│   ├── schemas/               → validação Zod
│   ├── server/ + server.mts   → servidor Socket.IO e workers
│   ├── scripts/               → testes offline (verify-*.cjs) e utilitários
│   └── docs/                  → documentação técnica e capturas
├── events-project-mobile/     → app Expo/React Native
├── docs/git-workflow.md       → branches, commits, deploy e limpeza
├── .github/workflows/         → Web CI e keepalive do Render
└── .trail/learnings/          → decisões registradas entre sessões
```

## 🚀 Rodar localmente

Requisitos: Node.js 20 ou mais novo (a produção usa 24), npm e um PostgreSQL **de desenvolvimento**.

```bash
git clone https://github.com/GabrielAlbanez/Events-Project.git
cd Events-Project/Events-Project
npm ci --legacy-peer-deps        # o lockfile tem conflitos de peer deps conhecidos entre libs de UI
cp .env.example .env             # PowerShell: Copy-Item .env.example .env
npm run prisma:generate
npx prisma migrate deploy        # somente no banco de desenvolvimento
npm run dev:socket               # Next.js + Socket.IO + workers em http://localhost:3000
```

> [!WARNING]
> Nunca use o banco ou os segredos de produção localmente. Preencha `DATABASE_URL` com um banco de testes e gere um `NEXTAUTH_SECRET` próprio.

`npm run dev` sobe só o Next.js (bom para a interface, sem tempo real). No Windows, pare o servidor antes de rodar `prisma generate` para não travar a DLL.

<details>
<summary><b>Variáveis de ambiente por integração</b></summary>

| Integração | Variáveis |
| --- | --- |
| Banco e sessão | `DATABASE_URL`, `NEXTAUTH_SECRET`, `NEXTAUTH_URL`, `NEXT_PUBLIC_BASE_URL` |
| Mapa | `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` (sem chave, a descoberta cai para lista) |
| Login Google | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` |
| E-mail | `EMAIL_USER`, `EMAIL_PASS` |
| Mídia | `BLOB_READ_WRITE_TOKEN` (sem ele, armazenamento local em desenvolvimento) |
| Socket separado | `NEXT_PUBLIC_SOCKET_URL`, `SOCKET_TICKET_SECRET`, `SOCKET_IO_ALLOWED_ORIGINS`, `SOCKET_ONLY`, `DATABASE_LISTEN_URL` |
| Push e check-in | `WEB_PUSH_PUBLIC_KEY`, `WEB_PUSH_PRIVATE_KEY`, `WEB_PUSH_SUBJECT`, `CHECKIN_SIGNING_SECRET` |
| Destaque por Pix | `FEATURED_PIX_KEY`, `FEATURED_PIX_NAME` (só no servidor) |

A lista completa está em [Events-Project/.env.example](Events-Project/.env.example). Variáveis `NEXT_PUBLIC_*` ficam visíveis no navegador.

</details>

## ✅ Qualidade e testes

Dentro de `Events-Project/`:

| Comando | O que verifica |
| --- | --- |
| `npm run typecheck` | TypeScript estrito do site |
| `npx tsc --project tsconfig.server.json --noEmit` | Tipos do servidor Socket.IO |
| `npm run lint` | ESLint (Next) |
| `npm run test:offline` | Mais de 90 suítes `verify-*.cjs`, sem banco e sem rede |
| `npx next build` | Build de produção, sem rodar migrações |

O [Web CI](.github/workflows/ci.yml) roda essa mesma sequência em todo push e pull request. Scripts com sufixo `:db` ou `:http` criam registros temporários: use só com banco de testes.

## 🗺 Roadmap

O que já foi entregue, o que está em andamento e o que vem a seguir está no **[ROADMAP.md](ROADMAP.md)**. Quer sugerir algo? Abra uma [issue](../../issues/new/choose). Para contribuir com código, veja o [CONTRIBUTING.md](CONTRIBUTING.md).

| Fase | Foco |
| --- | --- |
| ✅ Entregue | Agenda, mapa, ingressos por Pix, check-in, comunidade, LGPD, SEO e páginas por cidade |
| 🚧 Em andamento | Pix de pedido sem QR, atualização de dependências, check-in alinhado entre web e mobile |
| 🔜 Próximo | CSP ativa, tempo real sempre ligado e em várias instâncias, push nativo no app |

## 🌿 Como trabalhamos com Git

```mermaid
gitGraph
  commit id: "main = produção"
  branch codex/tema-20261204
  checkout codex/tema-20261204
  commit id: "feat: nova tela"
  commit id: "test: cobre a regra"
  checkout main
  merge codex/tema-20261204 id: "integra + deploy"
```

- `main` é a produção: cada push dispara o deploy na Vercel.
- Uma branch por entrega, criada a partir da `main` mais recente: `tipo/tema-AAAAMMDD`.
- Commits no padrão [Conventional Commits](https://www.conventionalcommits.org/) (`feat`, `fix`, `style`, `docs`, `chore`, `ci`).
- Antes de integrar: typecheck, lint, testes offline e build. Depois do deploy: conferir a produção e apagar a branch.

O passo a passo completo, as regras de migração e a rotina de limpeza estão em **[docs/git-workflow.md](docs/git-workflow.md)**.

## ⚠️ Limites conhecidos

- O servidor de tempo real está no plano gratuito do Render e pode hibernar: a primeira conexão depois de um tempo parado leva de 30 a 60 s.
- A entrega de tempo real assume uma única instância Socket.IO; escalar exige adapter/pub-sub.
- Web Push no iPhone só funciona com o site instalado na Tela de Início (iOS 16.4+).
- A CSP ainda está em modo Report-Only.
- A [auditoria de 05/11/2026](AUDITORIA.md) é um registro histórico; parte dos itens já foi resolvida desde então.

---

<div align="center">
Desenvolvido por <a href="https://github.com/GabrielAlbanez">Gabriel Albanez</a>
</div>
