Status: PENDENTE
# HANDOFF — IDENTIDADE COBALTO/LIMA
## Tarefa original
“ficou ótimo aplique no site inteiro; lembre que tem o tema branco também”. Depois: “estou com 6 de token só salve oq vc esta fazendo para quando volta os tokens eu pedir para vc seguir e vc continar exatamente da onde parou”. Nova mensagem pede continuar e verificar farm no Roblox.
## Objetivo final / critério de pronto
Aplicar mockup aprovado ao site inteiro: fundo grafite#0B0D12, cobalto#2455FF para marca/navegação/controles, lima#C7F34A em CTAs com texto escuro; tema claro com fundo branco real. Navbar comum com logo, Descobrir/Agenda/Mapa, busca/conta e drawer mobile. Preservar funções/dados/APIs/auth/Socket.IO e fotos reais. Sem novas dependências nem mudanças no app móvel. Validar tipos/lint/build/testes e revisão visual390/768/1440 nos dois temas. Ainda NÃO concluído.
## Já concluído
- Agente cobalt_tokens: app/globals.css e aliases HeroUI para claro/escuro; tailwind.config.ts com brand/cta; Button variant=cta; marcaSVGcobalto; app/icon.svg novo, favicon antigo preservado. BrandLogo.tsx ajustado. Contrastes calculados: branco/cobalto5.50:1; brand/carddark8.84:1; textoescuro/lima14.23:1.
- Agente cobalt_navigation_home: SiteHeader.tsx/module.css novos; ClientProviders.tsx integra headerglobal; app/page.tsx remove navbarantiga, eventos eventmap:home/eventmap:discovery para scroller interno; app/discovery.module.css desconta header76px. Cliques modificados preservados. Home/logonavegação retorna topo; Mapa foca seção e busca foca campo. Hashs #home-discovery e #home-discovery-search.
- Agente cobalt_app_surfaces:59 arquivos UI/cores/imports. Textos/links usam text-brand acessível; triggers duplicados removidos em22paginas/hubs; authshell sem navbar própria e alturaadaptada; CTAlima em login/register/Profile/EventoForm/AccountRecovery/PartyProfileForm. SidebarMapa e fecha drawer nos links. ThemeSwitcher/ActivityCards/decor de páginas e Map atualizado visualmente; Map só palette/pinsSVG/control44px, sem fluxo de dados novo. Chat12px/autorbrand e PortfolioDemo emtokens.
- Roblox (novo pedido read-only): janela1835952 trazida àfrente por Raise; screenshot mostrou Auto Playing verde e wave7→8 entre capturas, sem aviso de desconexão. Nenhum comando de jogo/farm alterado.
## Estado atual
- Parei exatamente antes de checagens centrais e antes de finalizar hero. Agentes encerrados atomicamente; nenhum arquivo deliberadamente pela metade.
- Código está NÃO TESTADO nesta identidade. Só diffcheck dos agentes passou; NÃO houve tsc/lint/build/browser dos novos arquivos.
- Hero ainda NÃO recebeu CTA lima/composição/card maior da proposta. cobalt_navigation_home só planejou home/*; não editou esses arquivos nesta etapa. A hero atual mantém estilos anteriores (incl color primary em textos pequenos); requer finalizar/ajustar paleta e layout real sem eventos fictícios.
- Navbar/shell novos precisam testes reais de scroll, hashes, busca, responsividade e ausência de dupla navegação.
- User informou6% restante antes; agente cobalt_navigation_home recebeu usage limit. Nova solicitação de continuar não comprova renovação; /status atualizado foi pedido por ferramenta assíncrona, aguardando. Não presumir renovação pelo horário e não criar loop de agentes.
- Preview3100 sessão59265 ainda serve build ANTERIOR à identidade. Não declarar que o usuário já vê o novo visual. Não reiniciar/compilar sem checar saldo e concluir implementação primeiro.
## Próximos passos (em ordem)
1. Ler este checkpoint e conferir Git/arquivos. Conferir resposta /status atual se disponível antes do próximo bloco longo; nenhum agendamento solicitado (usuário disse que pediria para continuar).
2. Ler SiteHeader e ClientProviders e app/page atuais, revisar contrato de scroller. Finalizar home/LuxuryHomePresentation.tsx+module.css: CTA lima, pequenos textos text-brand, equilibrar grid e card grande conforme mockup, claro e dark. Manter layouts0/1/2, eventos reais, loading/erro/vazio e filtros atuais. Não inventar fotos/eventos do mockup no banco.
3. Auditar paleta/contraste residual em CSS home e app; confirmar sidebar não duplica navbar, Main/menu não cobrem login. Revisar especialmente header auth+scroll interno e hash de busca #home-discovery-search vindo de outra rota.
4. Executar npx tsc --noEmit --incremental false, npm run lint e testes pertinentes (party-connections para remoções de triggers, auth-page-access/auth-return para login, features para rotas). Corrigir eventuais imports não usados/testes antigos com nova estrutura sem remover proteção.
5. Build com helper seguro build-with-maps.cjs; parar servidor3100 antes, capturar logs sem segredos. Reiniciar conjunto Next/Socket via comando abaixo.
6. Browser CUA: home/agenda/mapa/login/registro/perfil/conexões/admin (conforme sessão disponível),390/768/1440, claro/escuro, foco, drawer, CTA, erro/vazio. Não salvar perfil real nem alterar dados pessoais. Não afirmar integrações indisponíveis como passadas.
7. Registrar QA e checkpoint. Para commit, separar mudanças desta tarefa de alterações/deleções anteriores com os backups. User AGENTS autoriza commit/push de grande entrega, mas respeitar restrições específicas de sessão; não publicar sem validação nem incluir negócio/schema/segredos. Merge/deploy não estão autorizados automaticamente.
## Decisões tomadas e motivos
- Direção do mockup expressamente aprovada prevalece sobre sorteio da skill; manter Geist e fotos/dados reais. UI/UX Pro Max e Taste frontend guiam acabamento/contraste e revisão visual via CUA.
- Primary sólido#2455FF+white nos dois temas; text-brand é cobalto claro e azulclaro#9FB4FF no dark para texto pequeno; cta#C7F34A/#10151F. Não tornar todos os botões lime; default continua cobalto, variantcta é para ação principal.
- SiteHeader único76px e root scrollcontainer; não esconder triggers duplicados por CSS genérico: foram removidos nas páginas.
- Backups prévios por arquivo para preservar alterações locais. Há muitos arquivos antigos modificados/deletados e mobile inteiro aparece deletado no worktree; não restaurar/apagar nada disso nesta tarefa.
## Arquivos relevantes / responsáveis
Core: app/globals.css,tailwind.config.ts,components/ui/button.tsx,components/MyComponents/BrandLogo.tsx,public/branding/eventmap-logo-clean.svg,app/icon.svg.
Navbar/home: components/MyComponents/SiteHeader.tsx/module.css,components/Providers/ClientProviders.tsx,app/page.tsx,app/discovery.module.css. PENDENTEcomponents/MyComponents/home/LuxuryHomePresentation.tsx/LuxuryHome.module.css e eventuais homeCSS.
Superfícies: lista EXATA dos59arquivos em C:/Users/gabri/.codex/visualizations/2026/10/27/01a17de3-e423-7952-badb-7521a49cb8a7/cobalt-surface-files.json.
Backups antes da primeira edição: C:/Users/gabri/.codex/visualizations/2026/10/27/01a17de3-e423-7952-badb-7521a49cb8a7/cobalt-lime-baseline/<caminho relativo>. Não sobrescrever backups.
Mockup: C:/Users/gabri/.codex/generated_images/01a17de3-e423-7952-badb-7521a49cb8a7/exec-de4f5ea3-c9da-4cab-99e8-45c5eeaec2b6.png.
## Ambiente e Git
Checkout REAL C:/Users/gabri/AppData/Local/Temp/eventmap-home-merge-main-20261027/Events-Project; gitroot é diretório pai. Branch codex/site-cobalt-lime criada de0f077cb. Cwd padrão C:/Users/gabri/EventsApp/Events-Project é outro checkout: NÃO editar por engano.
Main local aponta0f077cb após fast-forward21commits; origin/main0252da9 na última conferência. Alterações desta identidade ainda não commitadas. WIP do checkpoint pode conter somente documentação, não inferir código completo no commit.
Dependências node_modules usam junction para C:/Users/gabri/EventsApp/Events-Project/node_modules (foi restaurada antes). Variáveis do checkout original devem ser carregadas SOMENTE em memória, nunca imprimir/copiar .env.
## Comandos para rodar/testar
- npx tsc --noEmit --incremental false
- npm run lint
- npm run test:party-connections
- node scripts/verify-auth-page-access.cjs; node scripts/verify-auth-return.cjs
- npm run test:features
- Build: node C:/Users/gabri/.codex/visualizations/2026/10/27/01a17de3-e423-7952-badb-7521a49cb8a7/build-with-maps.cjs (carrega só chave pública Maps). Se EPERM de sandbox, execução escalada foi necessária nas etapas anteriores.
- Servidor: node -e (require @next/env.loadEnvConfig original emRAM; overrides NODE_ENV=production,HOSTNAME=localhost,PORT=3100,NEXTAUTH_URL=http://localhost:3100,NEXT_PUBLIC_BASE_URL=http://localhost:3100,SOCKET_IO_ALLOWED_ORIGINS=http://localhost:3100; import ./dist/server.mjs). Rede remota só com permissão adequada; banco é de TESTES autorizado anteriormente, mas esta tarefa não precisa novas escritas.
## Problemas em aberto / dúvidas
Faltam hero e validações. Não afirmar compilação antes do tsc. Status de cota atual aguardando; não agendado. Pedido Roblox cumprido momentaneamente, não há monitoramento contínuo. Preservar todas as alterações locais anteriores.

Checkpoint gravado em: 2026-11-03 22:17:10 -03:00 (America/Sao_Paulo).
