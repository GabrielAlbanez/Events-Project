# 🗺 Roadmap do EventMap

Para onde o produto vai e o que já foi entregue. O roadmap muda conforme o uso real: itens podem mudar de ordem ou sair.

[← Voltar ao README](README.md) · [Fluxo de Git](docs/git-workflow.md)

> **Como ler:** ✅ entregue · 🚧 em andamento (branch ou PR aberto) · 🔜 próximo · 💡 ideia em avaliação.
> Os itens 🔜 vêm dos [limites conhecidos](README.md#️-limites-conhecidos) e da [auditoria](AUDITORIA.md). Os itens 💡 são sugestões ainda não decididas.

## Visão geral

```mermaid
flowchart LR
  A["✅ Base<br/>agenda, mapa, ingressos Pix,<br/>check-in, comunidade, LGPD"] --> B["✅ Crescimento<br/>SEO e IA, cidades,<br/>compartilhamento, relatórios"]
  B --> C["🚧 Agora<br/>Pix sem QR, dependências,<br/>check-in web e mobile"]
  C --> D["🔜 Próximo<br/>segurança, tempo real,<br/>app mobile completo"]
  D --> E["💡 Depois<br/>testes ponta a ponta,<br/>lojas de apps"]
```

## ✅ Entregue

**Descobrir**
- [x] Agenda com filtros, calendário e visão em lista
- [x] Mapa com pins por data e prévia flutuante
- [x] Busca em linguagem natural assistida por IA
- [x] Autocomplete híbrido no campo "Local ou cidade"
- [x] Páginas de eventos por cidade (`/cidades`)
- [x] Site legível para IA e buscadores (agenda no servidor, JSON-LD, canonical, `llms.txt`)
- [x] Página "Como funciona" (`/conheca`) com demonstração interativa

**Participar**
- [x] Inscrição, lista de espera e aprovação manual
- [x] Ingresso por Pix (Mercado Pago), cupons e QR Code assinado
- [x] Notificações em tempo real e push web
- [x] Chat por evento, comunidade e conexões opcionais

**Organizar e administrar**
- [x] Publicação grátis, check-in pela câmera e kit de divulgação
- [x] Destaque pago (Pix) e cortesia pelo admin
- [x] Relatório pós-evento para o organizador
- [x] Resumo opcional dos eventos do fim de semana
- [x] Moderação, denúncias, triagem de eventos importados por IA e crédito "Curadoria EventMap"

**Plataforma**
- [x] Privacidade e LGPD: mapa opcional, exclusão de conta, pedidos de privacidade
- [x] Web CI (typecheck, lint, 90+ suítes offline e build)
- [x] Agenda e página do evento redesenhadas para o celular

## 🚧 Em andamento

Itens com trabalho já aberto. Várias branches abaixo estão há semanas sem commits: antes de seguir, vale confirmar se ainda fazem sentido.

- [ ] Retomar Pix de pedido pendente sem QR Code (PR #17, `fix/pix-pedido-sem-qr-20261207`)
- [ ] Atualizar `bcrypt` para a v6 e `nodemailer` para a v10 (branch `codex/deps-seguranca-b-20261201`, ainda sem PR aberto)
- [ ] Alinhar as assinaturas do QR de check-in entre web e mobile, com chave compartilhada dedicada (`codex/council-stability`)
- [ ] Login Google nativo no app e distribuição de desenvolvimento no iOS via EAS (`codex/mobile-google-signin`)
- [ ] Galerias de fotos compartilhadas com navegação (`feat/visualizador-de-fotos`)
- [ ] Controles de privacidade e disponibilidade honesta do tempo real (`codex/privacy-lgpd-20261109`)

## 🔜 Próximo

**Segurança**
- [ ] Tirar a CSP do modo Report-Only e aplicá-la de fato
- [ ] Revisar os cabeçalhos de segurança restantes apontados na auditoria

**Tempo real**
- [ ] Servidor de tempo real sempre ativo (hoje o plano gratuito do Render hiberna)
- [ ] Adapter / pub-sub no Socket.IO para rodar mais de uma instância

**App mobile**
- [ ] Notificações push nativas (Expo, APNs e FCM): o registro ainda não foi implementado
- [ ] Mapas nativos validados em aparelho (Android e iOS)
- [ ] Fechar as pendências do app e sincronizar o tempo real (`feat/mobile-pending-fixes`, `feat/mobile-realtime-sync`)

## 💡 Depois (sugestões a confirmar)

- [ ] Testes ponta a ponta do fluxo principal (buscar, inscrever, pagar, check-in), além das suítes offline
- [ ] Prints do app mobile no README, tirados de um aparelho ou emulador
- [ ] Publicação do app nas lojas
- [ ] Definir uma licença para o código

## Como sugerir algo

Abra uma [issue](../../issues/new/choose) com a ideia e o problema que ela resolve. Para contribuir com código, veja o [CONTRIBUTING](CONTRIBUTING.md).
