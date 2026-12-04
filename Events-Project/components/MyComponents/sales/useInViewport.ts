"use client";

import { useEffect, useState, type RefObject } from "react";

/** true while the element intersects the viewport (works inside the site's scrolling shell). */
export function useInViewport(target: RefObject<Element | null>, rootMargin = "0px"): boolean {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const node = target.current;
    if (!node || typeof IntersectionObserver === "undefined") { setVisible(true); return; }
    const observer = new IntersectionObserver(([entry]) => setVisible(Boolean(entry?.isIntersecting)), { rootMargin });
    observer.observe(node);
    return () => observer.disconnect();
  }, [target, rootMargin]);
  return visible;
}
