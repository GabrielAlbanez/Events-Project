// Shared by the sales pages, their API and the admin funnel. Client-safe: no server imports.
// New keys go at the end: the API names each throttle cookie by the key's position.
export const MARKETING_METRIC_KEYS = ["organizer_page_view", "organizer_cta_click", "calculator_used", "pitch_view",
  "location_suggest_pick_local", "location_suggest_pick_google", "location_search_free_text",
  "post_event_report_view", "post_event_report_next_edition_click", "reveillon_view", "reveillon_share",
  "weekend_view", "weekend_share", "reveillon_home_click",
  "drawer_open", "drawer_buy_click", "drawer_page_click", "drawer_route_click",
  "home_map_view", "home_map_open", "home_map_pin_click", "home_map_event_click", "home_map_route_click", "home_map_copy_click", "home_map_full_click"] as const;
export type MarketingMetricKey = (typeof MARKETING_METRIC_KEYS)[number];
export const isMarketingMetricKey = (value: unknown): value is MarketingMetricKey =>
  typeof value === "string" && (MARKETING_METRIC_KEYS as readonly string[]).includes(value);
/** Views count once per hour per browser; clicks (and home location searches) once per minute. */
export const MARKETING_THROTTLE_MS: Record<MarketingMetricKey, number> = {
  organizer_page_view: 3_600_000, pitch_view: 3_600_000, organizer_cta_click: 60_000, calculator_used: 3_600_000,
  location_suggest_pick_local: 60_000, location_suggest_pick_google: 60_000, location_search_free_text: 60_000,
  post_event_report_view: 3_600_000, post_event_report_next_edition_click: 60_000,
  reveillon_view: 3_600_000, reveillon_share: 60_000,
  weekend_view: 3_600_000, weekend_share: 60_000,
  reveillon_home_click: 60_000,
  drawer_open: 3_600_000, drawer_buy_click: 60_000, drawer_page_click: 60_000, drawer_route_click: 60_000,
  home_map_view: 3_600_000, home_map_open: 60_000, home_map_pin_click: 60_000, home_map_event_click: 60_000,
  home_map_route_click: 60_000, home_map_copy_click: 60_000, home_map_full_click: 60_000,
};
/** A public counter below this is hidden: a small number persuades less than no number. */
export const PUBLIC_STAT_MIN = 20;
export const TESTIMONIAL_QUOTE_MIN = 20;
export const TESTIMONIAL_QUOTE_MAX = 280;
export const TESTIMONIAL_EVENT_MAX = 80;
export const GROWTH_RANGES = [7, 30, 90] as const;
export type GrowthRange = (typeof GROWTH_RANGES)[number];
