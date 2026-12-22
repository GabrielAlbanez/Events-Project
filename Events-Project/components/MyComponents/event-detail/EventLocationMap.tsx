"use client";

import { useMemo } from "react";
import { GoogleMap, Marker } from "@react-google-maps/api";
import { useTheme } from "next-themes";
import { DARK_MAP_STYLE, LIGHT_MAP_STYLE, createEventMarkerIcon } from "@/components/MyComponents/mapLook";

type EventLocationMapProps = { lat: number; lng: number; name: string };

/** Lime pin of the site, the same shape as the selected pin on the main map; Google anchors it at the tip. */
const PIN_ICON = createEventMarkerIcon("#C7F34A", "#10151F", 36, 46);
const containerStyle = { width: "100%", height: "100%" } as const;
/** Shops, hospitals and other places stay out so the event pin is the only marker in the card. */
const QUIET_POI: google.maps.MapTypeStyle = { featureType: "poi", elementType: "labels", stylers: [{ visibility: "off" }] };

/**
 * Map of the event page location card, drawn with the SDK the main map already loads.
 * Only the Google logo and credits stay (required); no satellite, full screen, Street View or keyboard help.
 * "cooperative": one finger scrolls the page, two fingers (or Ctrl + wheel) move the map.
 */
export default function EventLocationMap({ lat, lng, name }: EventLocationMapProps) {
  const { resolvedTheme } = useTheme();
  const dark = resolvedTheme === "dark";
  const center = useMemo(() => ({ lat, lng }), [lat, lng]);
  const options = useMemo<google.maps.MapOptions>(() => ({
    disableDefaultUI: true,
    keyboardShortcuts: false,
    clickableIcons: false,
    gestureHandling: "cooperative",
    backgroundColor: dark ? "#141820" : "#F3F5F4",
    styles: [...(dark ? DARK_MAP_STYLE : LIGHT_MAP_STYLE), QUIET_POI],
  }), [dark]);
  // The card's map box is the named region (and the focus target), so this wrapper stays a plain div.
  return <div className="absolute inset-0">
    <GoogleMap mapContainerStyle={containerStyle} center={center} zoom={15} options={options}>
      <Marker position={center} icon={PIN_ICON} title={name} clickable={false} options={{ optimized: true }} />
    </GoogleMap>
  </div>;
}
