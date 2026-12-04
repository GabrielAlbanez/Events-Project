import styles from "./featured.module.css";

/** Glow for a featured card (box-shadow only). Pair it with <FeaturedRing /> inside the same card. Server-safe. */
export const featuredSurface = styles.surface;
/** Image wrapper that zooms gently when the featured card is hovered (off with reduced motion or touch). */
export const featuredZoom = styles.zoom;
