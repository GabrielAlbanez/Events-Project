/** Element that scrolls the page around `element` (the site shell), or null when it is the window. */
export function scrollParent(element: HTMLElement | null): HTMLElement | null {
  for (let parent = element?.parentElement ?? null; parent; parent = parent.parentElement) {
    if (/(auto|scroll|overlay)/.test(getComputedStyle(parent).overflowY)) return parent === document.body || parent === document.documentElement ? null : parent;
  }
  return null;
}
