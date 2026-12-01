/**
 * Server rules for event chats and public connection profiles. Nothing leaves the server and nothing is
 * removed or blocked: a match only asks an admin to look. Pure, conservative on purpose.
 */
const plain = (value: string) => value.normalize("NFKC").normalize("NFD").replace(/\p{M}|\p{Cf}/gu, "").toLowerCase()
  .replace(/[@4]/g, "a").replace(/[3]/g, "e").replace(/[1!|]/g, "i").replace(/[0]/g, "o").replace(/[5$]/g, "s").replace(/\s+/g, " ").trim();

const WORD_RULES: ReadonlyArray<{ reason: string; pattern: RegExp }> = [
  { reason: "ameaça", pattern: /\b(vou|vamos|irei)\s+(te|lhe)\s+(matar|bater|espancar|quebrar|esfaquear)\b|\bvou (matar|acabar com) (voce|vc|ele|ela|voces)\b|\bte\s+(mato|mata|arrebento|quebro)\b|\bsei onde (voce|vc) mora\b|\bvai morrer\b/ },
  { reason: "ofensa grave", pattern: /\b(arrombad[ao]|retardad[ao]|filh[ao] da puta|fdp|vai se foder|vai tomar no cu|lixo humano)\b|\b(sua|seu|seus|suas|(voce|vc) (e|eh)( uma?| muito)?)\s+(vagabund[ao]s?|piranhas?|put[ao]s?|imbeci\w+|idiotas?|lixo)\b/ },
  { reason: "discurso de ódio", pattern: /\b(macac[ao] (imund|fedorent|noj)\w*|viado (de merda|noj)\w*|sapatao (de merda|noj)\w*|traveco|preto fedorento|judeu (sujo|imundo)|volta pr[ao] (senzala|africa))\b/ },
  { reason: "assédio sexual", pattern: /\b(manda|envia|quero)\s+(um\s+|uma\s+)?(nude|nudes|foto pelad[ao]|pack)\b|\b(quero|vou)\s+te\s+(comer|foder|chupar)\b|\bgostos[ao] vem (ca|aqui)\b/ },
  { reason: "menor de idade em contexto sexual", pattern: /\b(novinha|menor de idade)\b.{0,40}\b(sexo|nude|nudes|transar|pelad[ao])\b|\b(sexo|nude|nudes|transar|pelad[ao])\b.{0,40}\b(novinha|menor de idade)\b/ },
  { reason: "venda de drogas ou armas", pattern: /\b(vendo|vende-se|tenho pra vender|entrego)\b.{0,25}\b(maconha|cocaina|lanca[ -]?perfume|ecstasy|bala|md|lsd|arma|pistola|revolver)\b/ },
  { reason: "possível golpe", pattern: /\b(ganhe|lucre|renda)\b.{0,30}\b(por dia|garantid[ao]|facil|sem sair de casa)\b|\bdobr\w+ (seu|o) (dinheiro|pix)\b|\btigrinho\b|\binvestimento garantido\b/ },
];
/** Numbers must stay numbers for these, so they read the original text. */
const RAW_RULES: ReadonlyArray<{ reason: string; pattern: RegExp }> = [
  { reason: "menor de idade em contexto sexual", pattern: /\b1[0-7] anos\b.{0,40}\b(sexo|nudes?|transar|pelad[ao])\b|\b(sexo|nudes?|transar|pelad[ao])\b.{0,40}\b1[0-7] anos\b/i },
  { reason: "possível golpe", pattern: /\b(chave\s+)?pix\b.{0,25}(\d{11}|\+55\d{10,11}|[\w.+-]+@[\w-]+\.\w+|[0-9a-f]{8}-[0-9a-f]{4})/i },
  { reason: "link encurtado", pattern: /\b(bit\.ly|tinyurl\.com|encurtador\.com\.br|cutt\.ly|is\.gd|t\.me\/joinchat|chat\.whatsapp\.com)\/?\S*/i },
];

export function textFlags(value: string): string[] {
  const text = value.slice(0, 4000);
  const normalized = plain(text);
  const reasons = [...WORD_RULES.filter(rule => rule.pattern.test(normalized)), ...RAW_RULES.filter(rule => rule.pattern.test(text))].map(rule => rule.reason);
  const letters = text.replace(/[^\p{L}]/gu, "");
  if (letters.length >= 60 && letters === letters.toUpperCase() && /(.)\1{7,}/u.test(text)) reasons.push("spam");
  return Array.from(new Set(reasons));
}
