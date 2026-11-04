# HANDOFF — 2026-11-03 / America/Sao_Paulo
Status: PENDENTE — checkpoint por truncamento explícito de contexto
## Tarefa original
“ficou ótimo aplique no site inteiro; lembre que tem o tema branco também”. “Continue fazendo o visual ... Verifique os candy antes para min”. “Use o a conta do admin e crire eventos vire uma funcionalidade que a ia crie toda horas os eventos para min ... só o admin”. Eventos reais com fontes verificáveis. Última decisão: “Aprovar cada evento antes de publicar”; usar WebSocket.
## Objetivo final / critério de pronto
Finalizar identidade grafite/cobalto/lima nos temas claro e escuro; validar site e não alterar app móvel. Criar descoberta horária de eventos reais em fila privada ADMIN, cada publicação depende de aprovação individual; dados verificados, deduplicação, autorização servidor e atualizações WebSocket. Comparar Candy Roblox com baseline. Não declarar concluído enquanto integração e testes pendentes.
## Já concluído
- Tokens, Button CTA, marca SVG, header compartilhado, home e 59 superfícies receberam identidade aprovada. Backups preservados.
- Design antes da IA passou tsc/lint/build e suites party/auth/features/realtime. Preview3100 sessão23400 serve build73236.
- QA design:1440 claro/escuro e390 escuro, home/agenda/login, navegação e busca. Sem eventos futuros disponíveis; não inventados.
- Correções posteriores NÃO reconstruídas: heroPin padding/rowgap e sidebar Map fecha busca móvel via eventmap:discovery.
- IA backend: schema/migração aditiva3tabelas, API ADMIN, fila/worker horário, lease, aprovação revalida fonte/hash; CommunitySignal privado. Não aplicou migração nem publicou eventos.
- UI IA: types/aiEvents.ts, app/(adminRoutes)/admin/eventos-ia/page.tsx, components/MyComponents/AdminAiEvents.tsx; guardADMIN, confirmação individual, WS hook existente. startedAt é nullable.
- Provider lib/aiEvents/provider.ts e SVG placeholder: Responses web_search descobre URLs, fatos JSON-LD verificados, allowlist HTTPS/DNS pinado, datas futuras, endereço/cidade. Nenhuma API paga chamada.
## Estado atual
- Parei exatamente na integração: sidebar tem item IA mas Administrar.paths ainda precisa /admin/eventos-ia. Link da homepage admin e provenance pública NÃO adicionados.
- Código IA NÃO validado: Prisma ainda não gerado, tsc acusa delegates ausentes. Provider corrigiu propriedade autoSelectFamily incompatível. Não há evidência de build após IA.
- Migração 20261104020000_admin_ai_events preparada, NÃO aplicada; precisa autorização específica para persistência no banco de testes antes de aplicar.
- Sem OPENAI_API_KEY/model configurados (checagem só booleana, nunca imprimir env). Não afirmar geração automática operacional.
- Todos agentes IA pararam atomicamente. Não há publicação automática: worker só cria propostas, aprovação por evento obrigatória.
## Próximos passos (em ordem)
1. Conferir Git e ler AGENTS.md/.codex/frontend-agent.md. Checkout REAL abaixo; nunca usar cwd antigo por engano.
2. Integrar navegação IA: adicionar path no grupo sidebar e link admin. Adicionar metadata pública em lib/eventQueries.ts publicEventSelect somente aiImport sourceUrl/sourceVerifiedAt; types/index.ts Evento opcional; link fonte em app/eventos/[id]/page.tsx antes Sobre o evento. Não expor payload/auditoria privada.
3. Resolver invalidação pública update-events após approve: notificationWorker emite só ENDED, não CREATE. Verificar watcher PostgreSQL/gateway; sinal privado já existe. Não presumir que agenda atualiza.
4. Provider pendente: scripts/verify-ai-event-sources.cjs e campos vazios OPENAI_API_KEY/OPENAI_EVENTS_MODEL em .env.example com comentário, sem segredos.
5. Parar preview antes de prisma generate por DLL Windows. Gerar cliente, tsc app e tsconfig.server.json/lint/build. Testar serviço com AiEventsDependencies injetáveis configured/discover/inspect/now sem API paga.
6. Revisar migração concreta e obter autorização se exigida; não aplicar outras pendências. Testar ADMIN versus comum, fila/rejeição/aprovação/dedup/WS e falhas sem chave. Não alterar papel/conta real nem publicar proposta sem aprovação.
7. Reiniciar preview; retestar hero/sidebar corrigidos,768 e390/1440 nos dois temas, registro/recovery/private/admin conforme sessão. Restaurar viewport e tema127 ao terminar.
8. Rechecar inventário Roblox:6238 Candy Corn às22:22:39 SP03nov; partida03:07,wave11,Soul Furnace Infinite/Hard Mode,AutoPlayingverde. HUD é só rodada. Relatar delta e tempo desde baseline; não inferir tempo histórico. Não gastar itens/mudar farm.
9. Atualizar QA, revisar diff e separar mudanças prévias. Sem commit de código não validado. Checkpoint docs apenas foi autorizado; preservar deleções antigas/mobile inteiro. Só finalizar quando critérios realmente atingidos.
## Decisões tomadas e motivos
- REVIEW único, nunca AUTO. Admin habilita agenda horária e aprova cada evento; worker não publica.
- AI descobre URLs; dados factuais vêm JSON-LD oficial, sem inventar horários/endereço. Modelo configurável server-only; fonte incompleta recusada.
- Provider/service compartilhados com worker usam imports relativos, sem aliases Next runtime.
- CommunitySignal personal user:adminId leva só invalidação, dados via API autenticada. HTTP/worker revalidam ADMIN.
## Arquivos relevantes
prisma/schema.prisma; prisma/migrations/20261104020000_admin_ai_events/migration.sql; schemas/aiEvents.ts; lib/aiEvents/service.ts/provider.ts; app/api/admin/ai-events/route.ts; server/aiEventsWorker.mts; server.mts; types/aiEvents.ts; components/MyComponents/AdminAiEvents.tsx; app/(adminRoutes)/admin/eventos-ia/page.tsx; components/MyComponents/app-sidebar.tsx (confirmar nome via rg).
Design: SiteHeader.tsx/module.css, ClientProviders.tsx, app/page.tsx/discovery.module.css/globals.css, home/LuxuryHome.module.css/HeroDiscovery.module.css, tailwind.config.ts, button.tsx, BrandLogo.tsx, app/icon.svg.
## Ambiente/Git
REAL: C:/Users/gabri/AppData/Local/Temp/eventmap-home-merge-main-20261027/Events-Project. Gitroot é pai; branch codex/site-cobalt-lime; último checkpoint f46f840 docs. Cwd C:/Users/gabri/EventsApp/Events-Project é OUTRO checkout. Muitos arquivos prévios modificados/deletados, não restaurar nem stage-all.
Backups e manifest: C:/Users/gabri/.codex/visualizations/2026/10/27/01a17de3-e423-7952-badb-7521a49cb8a7/cobalt-lime-baseline e cobalt-surface-files.json. UI checkpoint adicional HANDOFF-admin-ai-ui.md nessa pasta.
## Comandos para rodar/testar
npx prisma generate
npx tsc --noEmit --incremental false
npx tsc --project tsconfig.server.json
npm run lint
npm run test:party-connections; npm run test:features; npm run test:realtime
Build helper seguro: node C:/Users/gabri/.codex/visualizations/2026/10/27/01a17de3-e423-7952-badb-7521a49cb8a7/build-with-maps.cjs
Server carrega @next/env do checkout original SOMENTE RAM, overrides NODE_ENVproduction,HOSTNAMElocalhost,PORT3100,NEXTAUTH_URL/NEXT_PUBLIC_BASE_URLhttp://localhost:3100,SOCKET_IO_ALLOWED_ORIGINShttp://localhost:3100; import ./dist/server.mjs. Não imprimir env/logs acumulados com dadosDB.
## Problemas em aberto / dúvidas
Falta migração autorizada, chave/modelo server, testes IA e integração pública WS. Preview é anterior à IA. Último aviso explícito de truncamento exigiu este checkpoint; não afirmar tarefa concluída.
Browser CUA: iniciar rewriteDocumentation após resumo; cobaltQA tab13 origem127.0.0.1 isola sessão convidada,390x844 dark; restaurar viewport e tema light depois. Roblox janela1835952; Raise, maximizar, J inventário; não clicar Use/trash/AutoPlaying. Ler screenshots frescas.
