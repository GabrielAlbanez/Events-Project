/** Map look shared by the main map and the event page map: same dark/light base and the same pin shape. */

export const DARK_MAP_STYLE: google.maps.MapTypeStyle[] = [
  { elementType: "geometry", stylers: [{ color: "#141820" }] },
  { elementType: "labels.icon", stylers: [{ visibility: "on" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#a1a1aa" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#141820" }] },
  { featureType: "administrative", elementType: "geometry", stylers: [{ color: "#3f3f46" }] },
  { featureType: "poi", elementType: "geometry", stylers: [{ color: "#1A202B" }] },
  { featureType: "poi.park", elementType: "geometry", stylers: [{ color: "#151F21" }] },
  { featureType: "road", elementType: "geometry.fill", stylers: [{ color: "#242D3C" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#0B111C" }] },
];

/** Light, low-saturation base: soft green parks, white roads, muted labels, so the pins carry the colour. */
export const LIGHT_MAP_STYLE: google.maps.MapTypeStyle[] = [
  { elementType: "geometry", stylers: [{ color: "#F3F5F4" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#6B7280" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#FFFFFF" }, { weight: 3 }] },
  { featureType: "administrative", elementType: "geometry.stroke", stylers: [{ color: "#D4D8DD" }] },
  { featureType: "administrative.locality", elementType: "labels.text.fill", stylers: [{ color: "#1F2937" }] },
  { featureType: "administrative.neighborhood", elementType: "labels.text.fill", stylers: [{ color: "#8A919C" }] },
  { featureType: "landscape.natural", elementType: "geometry", stylers: [{ color: "#E4EFE1" }] },
  { featureType: "poi", elementType: "geometry", stylers: [{ color: "#ECEFED" }] },
  { featureType: "poi", elementType: "labels", stylers: [{ visibility: "off" }] },
  { featureType: "poi.park", elementType: "geometry", stylers: [{ color: "#D6ECD0" }] },
  { featureType: "poi.park", elementType: "labels.text", stylers: [{ visibility: "on" }] },
  { featureType: "poi.park", elementType: "labels.text.fill", stylers: [{ color: "#4C8A48" }] },
  { featureType: "road", elementType: "geometry.fill", stylers: [{ color: "#FFFFFF" }] },
  { featureType: "road", elementType: "geometry.stroke", stylers: [{ color: "#E3E6EA" }] },
  { featureType: "road", elementType: "labels.icon", stylers: [{ saturation: -100 }, { lightness: 15 }] },
  { featureType: "road.highway", elementType: "geometry.stroke", stylers: [{ color: "#D3D8DE" }] },
  { featureType: "road.local", elementType: "labels.text.fill", stylers: [{ color: "#9CA3AF" }] },
  { featureType: "transit", elementType: "geometry", stylers: [{ color: "#E2E5E8" }] },
  { featureType: "transit.station", stylers: [{ visibility: "off" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#CFE2F2" }] },
  { featureType: "water", elementType: "labels.text.fill", stylers: [{ color: "#7A9CB8" }] },
];

// The SVG's intrinsic width/height sets the rendered size; Google anchors it at the bottom centre (pin tip), so bigger pins don't shift.
export const createEventMarkerIcon = (fill: string, ink: string, width = 28, height = 36) => ({ url: "data:image/svg+xml;charset=UTF-8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height + '" viewBox="0 0 28 36"><path d="M14 1C7 1 1.5 6.5 1.5 13.5 1.5 23 14 34.5 14 34.5S26.5 23 26.5 13.5C26.5 6.5 21 1 14 1Z" fill="' + fill + '" stroke="' + ink + '" stroke-width="2"/><circle cx="14" cy="13" r="4.5" fill="' + ink + '"/></svg>') });
