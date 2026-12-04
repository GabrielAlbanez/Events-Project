# Animação de entrada da página inicial

## Intenção
A página inicial já tem o impacto desejado. O dono quer apenas uma animação de quando a pessoa entra no site: os elementos que já estão na tela chegam em sequência, sem tela de abertura e sem esconder conteúdo.

## Objetivos
- Entrada curta, de cerca de 1,2 s, na primeira dobra da home (`/`), para visitante e para conta logada.
- Sequência:

  | Tempo | O que acontece |
  |---|---|
  | 0 s | Cabeçalho desce suavemente. |
  | 0,1 s | Linhas do título sobem uma a uma. |
  | 0,5 s | O sublinhado verde de "perto" se desenha da esquerda para a direita. |
  | 0,6 s | Busca, chips e filtros aparecem. |
  | 0,7 s | O pôster em destaque entra girando até a inclinação atual. |
  | 1,0 s | Faixa de números aparece, e os valores contam até o total quando os dados chegam. |

- Toca na primeira vez que a home é vista em cada aba. Ao voltar à home na mesma aba, ela aparece pronta.

## Fora do escopo
- Logo ou tela de abertura antes do site (opções B e C, descartadas).
- Outras páginas e a transição entre páginas, que continuam como estão.

## O que não pode acontecer
- Conteúdo invisível se o JavaScript atrasar ou falhar.
- Atraso no primeiro clique, ou piora na nota de velocidade do Google (LCP/CLS).
- Elementos mudando de posição no fim da animação.
- Animação para quem ativou "reduzir movimento" no sistema. Nesse caso, a página aparece pronta.

## Abordagens consideradas
- **A. A própria página entra em cena** (escolhida pelo dono): é a mais leve, nada cobre o site e reaproveita o que existe.
- **B. Logo rápido e depois a página:** marca mais a identidade, mas custa cerca de 1 s sem conteúdo.
- **C. Pino que crava no mapa e expande o fundo:** é a mais bonita, mas a mais cara de fazer e tem a mesma espera da B.

## Como fazer (decisões técnicas do Claude)
- **Animação em CSS** (`@keyframes` em `LuxuryHome.module.css` e `SiteHeader.module.css`). A home no ar é `LuxuryHomePresentation`, que hoje faz no topo uma entrada discreta em `framer-motion` (opacidade de 0,85 para 1 e 12 px para cima, depois da hidratação). Essa entrada é substituída pela sequência em CSS só na primeira dobra. As seções abaixo continuam com o `whileInView` atual:
  - Ela começa no primeiro desenho da tela, sem depender da hidratação.
  - Termina visível mesmo sem JavaScript.
  - Usa só `transform`, `opacity` e `clip-path`, para não deslocar o layout.
  - Os tempos e a curva seguem `components/animations/config.ts`, com a mesma curva `ease`.
- **"Primeira vez na aba":** um script inline mínimo no `<head>` lê `sessionStorage` e põe um atributo no `<html>` quando a intro já tocou. O mesmo script marca `data-home-intro="play"` no `<html>` quando a página é `/` e a intro ainda não tocou na aba, e retira a marca 2 s depois. O CSS só anima com essa marca, então sem JavaScript a página fica estática. Se o armazenamento estiver bloqueado, a intro toca. O CSP atual aceita script inline.
- **Movimento reduzido:** `@media (prefers-reduced-motion: reduce)` desliga tudo.
- **Contagem dos números:** feita no cliente, só quando os números chegam depois do carregamento e a aba ainda está no momento da intro. Caso contrário, mostra o valor direto.
- **Pôster:** a entrada fica no contêiner do carrossel, não nos cartões, para não brigar com a animação de troca que já existe (`framer-motion`).

## Verificação
- **Testes automáticos:** sem movimento reduzido, a intro toca uma vez por aba. Com movimento reduzido, nada anima. Sem JavaScript, o conteúdo fica visível no fim.
- **Capturas e gravação curta:** 1440 px e 390 px, tema claro e escuro.
- **Medidas:** LCP e CLS antes e depois, na build local.
- **Rotina do projeto:** TypeScript, lint, testes offline e build seguro.
- **Implementação visual:** com o subagente de front-end (`.codex/frontend-agent.md`).

## Para quem implementar
Pode ajustar duração e atraso de cada passo em até cerca de 20%, se ficar melhor na tela. O total deve ficar perto de 1,2 s.
