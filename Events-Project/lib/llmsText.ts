import type { CityIndexItem } from "@/lib/services/cityPages";
import { cityPath } from "@/lib/cityPageContent";

/**
 * Plain-text guide for AI assistants (llmstxt.org format). Facts only, taken from the public pages
 * (/conheca, /para-organizadores, /cidades): no user counts, ratings or promises.
 */
export function llmsText(origin: URL, cities: Pick<CityIndexItem, "name" | "slug">[]): string {
  const link = (path: string) => new URL(path, origin).href;
  const lines = [
    "# EventMap",
    "",
    "> Agenda e mapa de eventos em português. Mostra eventos publicados com data, local e valor, e permite filtrar por período, categoria, preço e distância.",
    "",
    "Para quem procura o que fazer: encontrar eventos perto de você no mapa, salvar, receber lembretes, confirmar presença ou comprar o ingresso por Pix e entrar com o QR Code.",
    "Para quem organiza: publicar eventos no mapa, receber inscrições com lotação e lista de espera, vender ingressos por Pix, fazer check-in por QR e acompanhar os resultados.",
    "",
    "## Seções",
    "",
    `- [Agenda](${link("/EventsCreated")}): próximos eventos publicados, com filtros por período e categoria.`,
    `- [Mapa](${link("/#home-discovery")}): busca de eventos por local, data e categoria, com mapa opcional.`,
    `- [Eventos por cidade](${link("/cidades")}): uma página por cidade com a agenda dos próximos eventos.`,
    `- [Como funciona](${link("/conheca")}): como descobrir, salvar e participar dos eventos.`,
    `- [Para organizadores](${link("/para-organizadores")}): como publicar e gerenciar eventos no EventMap.`,
    "",
    "## Cidades",
    "",
    ...(cities.length
      ? cities.map(city => `- [${city.name}](${link(cityPath(city.slug))})`)
      : ["- A lista de cidades está em " + link("/cidades")]),
    "",
    "## Mais",
    "",
    `- [Sitemap](${link("/sitemap.xml")})`,
    `- [Privacidade](${link("/privacidade")})`,
    `- [Termos de uso](${link("/termos")})`,
    "",
  ];
  return lines.join("\n");
}
