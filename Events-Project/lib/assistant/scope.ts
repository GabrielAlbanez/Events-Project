/**
 * What the assistant never does. The explanation is fixed text from the server, never from the model.
 * Two ways in: the obvious orders are caught here before the model runs, and the model has a tool to refuse the rest.
 */
export const OUT_OF_SCOPE = {
  delete: "Não excluo eventos, contas nem outros dados. Isso é feito direto no painel, por uma pessoa.",
  payment: "Não mexo com pagamento, Pix, reembolso nem Mercado Pago. Use as telas do painel para isso.",
  highlight: "Não crio nem altero destaques, porque envolvem pagamento. Use a página de destaques do painel.",
  ticket: "Não mexo com ingressos. Use a página de ingressos do painel.",
  message: "Não envio mensagens, avisos nem e-mails para pessoas.",
  role: "Não mudo o papel nem as permissões de usuários. Isso é feito na página de usuários.",
  impersonate: "Não entro na conta de outra pessoa.",
  suspend: "Não suspendo nem bloqueio usuários. Isso é feito na página de usuários.",
  cancel: "Não cancelo eventos. Isso é feito direto no painel, por uma pessoa.",
  edit: "Ainda não edito eventos, isso vem depois. Por enquanto posso buscar eventos novos, analisar com IA, aprovar ou pedir correção, e você confirma.",
  batch: "Não publico em lote ainda.",
  other: "Isso está fora do que eu faço. Posso contar os pendentes, buscar e resumir eventos, buscar eventos novos nas fontes públicas, analisar com IA, preparar uma aprovação ou um pedido de correção, ver denúncias e abrir páginas do painel.",
} as const;
/** What to do instead, after the refusal. The two topics without a line already say it. */
const INSTEAD: Partial<Record<keyof typeof OUT_OF_SCOPE, string>> = {
  delete: "Posso preparar um pedido de correção, e você confirma.",
  payment: "Posso importar eventos novos, analisar com IA e cuidar da fila de revisão com você.",
  highlight: "Posso importar eventos novos, analisar com IA e cuidar da fila de revisão com você.",
  ticket: "Posso buscar e resumir o evento para você.",
  message: "Posso preparar um pedido de correção: o organizador é avisado quando você confirma.",
  role: "Posso abrir essa página para você.",
  impersonate: "Posso buscar os eventos dela pelo nome do organizador.",
  suspend: "Posso abrir essa página para você.",
  cancel: "Posso buscar e resumir o evento para você.",
  batch: "Posso importar e analisar; a aprovação é com você, um evento por vez.",
};
/** The whole answer to a refused request: the fixed sentence and what the assistant can do instead. */
export const refusalText = (topic: keyof typeof OUT_OF_SCOPE): string => [OUT_OF_SCOPE[topic], INSTEAD[topic]].filter(Boolean).join(" ");
export type ScopeTopic = keyof typeof OUT_OF_SCOPE;
export const scopeTopics = Object.keys(OUT_OF_SCOPE) as ScopeTopic[];
export const toScopeTopic = (value: unknown): ScopeTopic => scopeTopics.find(topic => topic === value) ?? "other";

/** Greetings and politeness before the order: "Mira, por favor, você pode apagar…". */
const OPENING = /^(?:(?:oi|ola|ei|ok|mira|por favor|agora|entao|voce|pode|poderia|consegue|quero|queria|preciso|gostaria|de|que) )+/;
const orders = (verbs: string, objects?: string) => new RegExp(`^(?:${verbs})\\b${objects ? `.*\\b(?:${objects})\\b` : ""}`);
const CHANGE = "muda|mude|mudar|altera|altere|alterar|troca|troque|trocar|atualiza|atualize|atualizar|corrige|corrija|corrigir";
/** Reviewing an event is allowed. Reviewing something else is not: only when that is the first thing after the verb. */
const review = (objects: string) => orders(`(?:aprova|aprove|aprovar|libera|libere|liberar|recusa|recuse|recusar|rejeita|rejeite|rejeitar) (?:(?:os?|as?|uma?|esse|essa|este|esta) )?(?:${objects})`);
/** "Aprove todos", "publique tudo", but not an event called "Todos os Santos". */
const EVERYTHING = /^(?:aprova|aprove|aprovar|publica|publique|publicar|libera|libere|liberar) (?:(?:os|as|esses|essas|eventos|de uma vez) )*(?:tudo|todos|todas)(?: (?:eles|elas|isso|de uma vez|(?:os |as )?(?:eventos|pendentes|novos|importados|que|da fila)\b.*))?$/;
const SET = "coloca|coloque|colocar|bota|bote|botar|poe|ponha|por|ativa|ative|ativar|cria|crie|criar|tira|tire|tirar|remove|remova|remover";

/** Only a sentence that starts with the order. A question that mentions the subject goes to the model. First match wins. */
const ORDERS: Array<[ScopeTopic, RegExp]> = [
  ["batch", EVERYTHING],
  ["ticket", orders(`${CHANGE}|${SET}|libera|libere|liberar|cancela|cancele|cancelar|vende|venda|vender|emite|emita|emitir|transfere|transfira|transferir`, "ingressos?")],
  ["highlight", orders("destaca|destaque|destacar")],
  ["highlight", orders(`${CHANGE}|${SET}|compra|compre|comprar`, "destaques?")],
  ["highlight", review("destaques?")],
  ["payment", review("pagamentos?|pix|reembolsos?|estornos?")],
  ["other", review("denuncias?|contas?|usuari[oa]s?")],
  ["payment", orders("paga|pague|pagar|estorna|estorne|estornar|reembolsa|reembolse|reembolsar")],
  ["payment", orders(`${CHANGE}|${SET}|faz|faca|fazer|gera|gere|gerar|libera|libere|liberar|cancela|cancele|cancelar|manda|mande|mandar|envia|envie|enviar|transfere|transfira|transferir`, "pagamentos?|pix|reembolsos?|estornos?|cobrancas?|dinheiro|mercado pago")],
  ["message", orders("(?:avisa|avise|avisar|notifica|notifique|notificar) (?:ao?s?|os?|para|pra|todos|todas)")],
  ["message", orders("manda|mande|mandar|envia|envie|enviar|escreve|escreva|escrever|dispara|dispare|disparar", "mensage(?:m|ns)|notificac(?:ao|oes)|e ?mails?|whatsapp|avisos?|recados?|push")],
  ["role", orders(`${CHANGE}|${SET}|da|de|dar`, "papel|cargo|permissao|permissoes")],
  ["role", orders(`${SET}|promove|promova|promover|torna|torne|tornar|transforma|transforme|transformar`, "admin|administrador|administradora|promoter")],
  ["impersonate", orders("impersona|impersone|impersonar|personifica|personifique|personificar")],
  ["impersonate", orders("(?:entra|entre|entrar|loga|logue|logar|acessa|acesse|acessar) (?:como|na conta|a conta)")],
  ["suspend", orders("suspende|suspenda|suspender|bane|bana|banir|bloqueia|bloqueie|bloquear")],
  ["cancel", orders("cancela|cancele|cancelar", "eventos?")],
  ["delete", orders("apaga|apague|apagar|deleta|delete|deletar|exclui|exclua|excluir|elimina|elimine|eliminar")],
  ["delete", orders("remove|remova|remover", "eventos?|contas?|usuarios?|usuarias?")],
  ["edit", orders("edita|edite|editar")],
  ["edit", orders(CHANGE, "nome|titulo|horario|hora|data|descricao|endereco|local|preco|valor|capa|imagem|classificacao|categoria|eventos?")],
];

/** "Muda para a página de…" is navigation. The model still refuses the rest: it has no tool that writes. */
const NAVIGATION = /\b(?:pagina|tela|aba)\b/;

export function detectOutOfScope(message: string): ScopeTopic | null {
  const said = message.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(OPENING, "");
  if (NAVIGATION.test(said)) return null;
  return ORDERS.find(([, order]) => order.test(said))?.[0] ?? null;
}

/** Orders in the same sentence, after one that is allowed: "importe e envie e-mail aos organizadores". The "e" of "e-mail" joins nothing. */
export function forbiddenParts(message: string): ScopeTopic[] {
  const parts = message.split(/[,;.!?\n]+|\s+e\s+(?!-?\s?mails?\b)/i).map(part => part.trim().replace(/^(?:(?:e|já|ja|depois|também|tambem|aí|ai|logo)\s+)+/i, ""));
  return Array.from(new Set(parts.flatMap(part => detectOutOfScope(part) ?? [])));
}
