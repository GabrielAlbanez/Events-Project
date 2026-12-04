# Home Intro Animation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A ~1.2 s CSS entrance for the home's first fold, played once per tab, never hiding content or delaying interaction.

**Architecture:** An inline `<head>` script (source in `lib/homeIntro.ts`) sets `data-home-intro="play"` on `<html>` the first time `/` loads in a tab and removes it after 2 s. CSS keyframes in `LuxuryHome.module.css` and `SiteHeader.module.css` animate only under that attribute. The hero's mount reveal in `framer-motion` is removed from the first fold; the sections below keep `whileInView`. Stats count up on the client while the attribute is present.

**Tech Stack:** Next 15 App Router, React 19, CSS Modules, TypeScript, Node offline test scripts (`scripts/run-offline-tests.cjs`).

**Spec:** `docs/superpowers/specs/2026-12-02-intro-home-design.md`

## Global Constraints
- Total sequence ~1.2 s. Steps: header 0 s; title lines from 0.1 s; "perto" underline 0.5 s; search and chips 0.6 s; poster 0.7 s; stats 1.0 s. Each value may move up to ~20%.
- Easing `cubic-bezier(0.22, 1, 0.36, 1)` (`animationConfig.ease`).
- Animate only `transform`, `opacity`, `clip-path` and `stroke-dashoffset`. No layout shift.
- Without `data-home-intro="play"` (no JS, later visits, other pages) every element renders static and visible.
- `@media (prefers-reduced-motion: reduce)`: no movement, and no count-up.
- Frontend tasks (2 and 3) go to the frontend subagent, which reads and follows `.codex/frontend-agent.md`. That subagent owns only the files listed in those tasks.
- Commit on `codex/intro-home-20261202`. No push to `main` without the owner's "pode subir".

## Review Focus
- **The tab is restored from the back/forward cache:** the intro must not replay. Covered by the script running only on a real document load (Task 1 test: second run in the same `sessionStorage` returns no play).
- **The person navigates to `/` from another page on the client:** it must render static. The attribute is only set by the inline script on a real load (Task 1 test: a path other than `/` returns no play).
- **`sessionStorage` throws (Safari private mode, blocked storage):** the intro plays and nothing breaks (Task 1 test).
- **Stats arrive after the intro has ended (slow network):** they show the final value with no count (Task 3 test: `countUpValue` returns the target once `elapsed >= duration`, and the hook is enabled only while the attribute is present).
- **Logged-in home with greeting text loaded after mount:** the greeting must not jump. It keeps its current `min-height` and gets only an opacity animation (Task 2 markup assertion).

---

### Task 1: Once-per-tab flag

**Files:**
- Create: `lib/homeIntro.ts`
- Modify: `app/layout.tsx` (inline `<script>` as the first child of `<head>`)
- Test: `scripts/verify-home-intro.cjs` (new; register in `scripts/run-offline-tests.cjs` next to `verify-bcrypt-deploy.cjs`)

**Interfaces:**
- Produces:
  - `HOME_INTRO_ATTRIBUTE = "data-home-intro"`
  - `HOME_INTRO_STORAGE_KEY = "eventmap:home-intro"`
  - `HOME_INTRO_CLEAR_MS = 2000`
  - `homeIntroScript: string` (self-contained ES5 IIFE, no imports)
  - `isHomeIntroPlaying(): boolean` (client helper: `document.documentElement.getAttribute(HOME_INTRO_ATTRIBUTE) === "play"`)

- [ ] **Step 1: Write the failing test.** `verify-home-intro.cjs` transpiles `lib/homeIntro.ts`, then runs `homeIntroScript` with `new Function("window","document","sessionStorage","setTimeout", ...)` against fakes. Assertions:
  - First run on `/` sets the attribute to `"play"` and stores the key.
  - Second run with the same storage leaves the attribute unset.
  - A run on `/salvos` with empty storage leaves it unset.
  - A run whose `sessionStorage.getItem` throws still sets `"play"` and does not throw.
  - The scheduled timeout uses `2000` ms and removes the attribute.
  - `app/layout.tsx` contains `dangerouslySetInnerHTML={{ __html: homeIntroScript }}`.
- [ ] **Step 2:** Run `node scripts/verify-home-intro.cjs`. Expected: FAIL, because `lib/homeIntro.ts` does not exist.
- [ ] **Step 3: Implement.**
  - In `lib/homeIntro.ts`: `location.pathname === "/"`, then read and write the storage inside try/catch, `setAttribute`, and a `setTimeout` that calls `removeAttribute`.
  - In `app/layout.tsx`, add `<head><script dangerouslySetInnerHTML={{ __html: homeIntroScript }} /></head>`. `<html>` already has `suppressHydrationWarning`.
- [ ] **Step 4:** Run `node scripts/verify-home-intro.cjs`, then `npx tsc --noEmit --incremental false`. Expected: PASS, and 0 type errors.
- [ ] **Step 5: Commit.** Message: `feat: mark the first home view of each tab for the intro`.

### Task 2: Entrance keyframes (frontend subagent)

**Files:**
- Modify: `components/MyComponents/home/LuxuryHomePresentation.tsx:162-176` (hero only)
- Modify: `components/MyComponents/home/LuxuryHome.module.css`
- Modify: `components/MyComponents/SiteHeader.module.css`
- Test: `scripts/verify-home-intro.cjs` (adds static CSS and markup checks)

**Interfaces:**
- Consumes: the `data-home-intro="play"` attribute on `<html>` from Task 1, through `:global(html[data-home-intro="play"])` selectors.
- Produces: `data-intro-step` attributes on the hero elements, which Task 4 uses to read timings in the browser. Values: `title-1`, `title-2`, `title-3`, `underline`, `search`, `showcase`, `stats`.

- [ ] **Step 1: Write the failing checks.** Append to `verify-home-intro.cjs`:
  - `LuxuryHome.module.css` defines keyframes used only under `:global(html[data-home-intro="play"])`.
  - Its `prefers-reduced-motion: reduce` block sets `animation:none` on the same targets.
  - The `.heroHighlight path` animation uses `stroke-dashoffset`.
  - `SiteHeader.module.css` animates `.header` only under the same selector.
  - `LuxuryHomePresentation.tsx`: the hero copy, showcase and stats no longer use `initial="rest" animate="visible"`, and carry the seven `data-intro-step` values.
  - The greeting element keeps its class (`min-height`) and gets only an opacity animation.
- [ ] **Step 2:** Run `node scripts/verify-home-intro.cjs`. Expected: FAIL on the new checks.
- [ ] **Step 3: Implement with the step times from Global Constraints.**
  - Split the title into its three existing line spans.
  - The underline draws from `stroke-dasharray`.
  - The showcase rotates from about −6° to its current tilt on the `.heroShowcase` container, not the cards.
  - Stats fade and rise.
  - Use `animation-fill-mode: both` only inside the `play` selector.
- [ ] **Step 4:** Run `node scripts/verify-home-intro.cjs`, then `npm run lint`, then `node scripts/verify-portfolio-home.cjs` and `node scripts/verify-logged-home-refinement.cjs`. Expected: all PASS.
- [ ] **Step 5: Commit.** Message: `feat: home first-fold entrance in CSS`.

### Task 3: Stats count-up (frontend subagent)

**Files:**
- Modify: `components/MyComponents/home/HeroDiscovery.tsx` (`HeroStats`)
- Modify: `lib/homeIntro.ts` (pure function)
- Test: `scripts/verify-home-intro.cjs`

**Interfaces:**
- Consumes: `isHomeIntroPlaying()` from Task 1.
- Produces: `countUpValue(target: number, elapsedMs: number, durationMs: number): number`, an integer eased with `1 - (1 - t)^3`, clamped to `target`.

- [ ] **Step 1: Write the failing test.**
  - `countUpValue(18, 0, 700) === 0`.
  - `countUpValue(18, 700, 700) === 18`.
  - `countUpValue(18, 5000, 700) === 18`.
  - `countUpValue(3, 350, 700)` is an integer between 1 and 3.
  - The rendered `HeroStats` markup, with the intro off, shows the final numbers.
- [ ] **Step 2:** Run it. Expected: FAIL, because `countUpValue` is not exported.
- [ ] **Step 3: Implement.**
  - Add `countUpValue` in `lib/homeIntro.ts`.
  - In `HeroStats`, the number counts with `requestAnimationFrame` for 700 ms after it arrives, only if `isHomeIntroPlaying()` and reduced motion is off. Otherwise it shows the final value directly.
  - The `<strong>` keeps an `aria-label` with the final value, and the animated text is `aria-hidden`.
  - Cancel the frame when the component unmounts.
- [ ] **Step 4:** Run `node scripts/verify-home-intro.cjs`, then `npm run test:offline`. Expected: PASS, with the full suite green.
- [ ] **Step 5: Commit.** Message: `feat: count the home figures up during the intro`.

### Task 4: Browser verification and handoff

**Files:**
- Scratchpad only. No repo changes unless a fix is needed, and any fix goes back to the owning task with a test.

- [ ] **Step 1: Builds.** Safe build of this branch and of `main` in scratch copies.
- [ ] **Step 2: Browser comparison.** Headless Chrome, at 1440×900 and 390×844, light and dark.
  - Frames at 0, 300, 600, 900 and 1300 ms on the first load: elements are present and end static.
  - Reloading in the same tab shows no animation.
  - With reduced motion emulated, no animation runs.
  - With JavaScript disabled, everything is visible.
  - Expected: matches each line.
- [ ] **Step 3: Measures.** LCP and CLS (`PerformanceObserver`), median of 5 loads, `main` against this branch. Expected: CLS 0 delta, and LCP no worse than +100 ms.
- [ ] **Step 4: Regression.** Rerun the existing 89-step browser comparison against `main`. Expected: no new console errors.
- [ ] **Step 5: Push and report.** Push the branch, then report with captures and a short recording. Wait for "pode subir".
