import { publicSiteUrl } from "@/lib/publicUrl";
import { listCityIndex, type CityIndexItem } from "@/lib/services/cityPages";
import { llmsText } from "@/lib/llmsText";

// Same freshness as the sitemap: the city list follows the published catalog.
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const origin = publicSiteUrl();
  // City pages are extra, as in the sitemap: without their list the guide still answers.
  const cities = await listCityIndex().catch((): CityIndexItem[] => []);
  return new Response(llmsText(origin, cities), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
