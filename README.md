# Ironclad — NoFap Tracker

A private, offline-first NoFap tracker designed around one promise: **the streak timer only resets when you explicitly confirm it, and it never moves backwards on its own.**

Live demo: _add your deployed Vercel URL here after deploying._

## Features

- **Clock-proof streak timer** — live days / hours / minutes / seconds with a progress ring to your next milestone.
- **Onboarding** — choose when your current streak began (for example, "2 days ago" or a custom date).
- **Dashboard** — streak hero timer, best streak, total clean time, clean rate, resets, daily mood check-in, daily quote and "Your why".
- **Journal** — one check-in per day: mood (1–5), urge level (0–10 slider), trigger chips, notes, check-in streak, edit and delete past entries.
- **History & insights** — reset history with triggers and notes, average streak, top trigger, 16-week clean-day map, urge-level chart, and undo for the latest reset.
- **14 milestone badges** — from First Step (1 day) to Four Digits (1,000 days), with progress toward the next one.
- **Urge toolkit** — box-breathing animation, urge-surf timer (5 / 10 / 15 minutes), your personal reasons, a distraction checklist and 5-4-3-2-1 grounding.
- **Settings** — name, dark / light / system theme, edit streak start, clock protection diagnostics, install as an app, export / import JSON backup, erase everything (with confirmation).
- **Progressive Web App** — installable, works offline, auto-updates.

## How the streak is protected

The timer is driven by `MonotonicClock` (`src/lib/clock.ts`):

1. **Monotonic time** — elapsed time comes from `performance.now()`, which is not affected by changing the device clock, timezone or daylight saving time.
2. **Persisted high-water mark** — the highest effective time ever seen is saved locally about every second and when the page is hidden or closed.
3. **Wall clock only when ahead** — `Date.now()` is followed only when it is ahead of protected time (for example after the device was powered off or slept). Backward jumps are ignored.
4. **Explicit resets only** — the streak start changes only when you confirm "Reset my streak", edit the start date/time in Settings, restore a backup, erase your data, or confirm "Recalibrate to device time" (only offered when the device clock is more than 60 seconds behind protected time).
5. **Undo** — the latest reset can be undone from the toast that appears right after logging it, or from the History page, restoring the previous streak exactly.

Data is saved in `localStorage` with a rolling backup key and mirrored to `IndexedDB`. If the primary snapshot is corrupt or missing, the app recovers from the backup or mirror without losing your streak.

The test suite (54 Vitest tests) includes a 30-day simulation with reloads and power-offs, 40 days of random clock tampering, a one-year rollback attempt, double-fault recovery and explicit relapse/undo checks.

### Good to know

- **Everything is stored on this device only** — no account, no server, no tracking. Clearing browser site data or using another device means the history is gone unless you export a backup first (Settings → Data & backup → Export backup).
- A device clock set far in the future is followed as protected time (the app cannot tell a future jump from real elapsed time). The app warns in Settings when the device clock is behind protected time and offers **Recalibrate to device time**; this is the only action that can move the timer backwards, and it always requires your confirmation.

## Tech stack

React 19, TypeScript, Vite 8, Zustand, lucide-react, vite-plugin-pwa, Vitest, sharp (icon generation).

## Local development

Requirements: Node.js 20+ and npm.

```bash
npm install
npm run dev        # start the dev server
npm test           # run the Vitest suite
npm run build      # type-check and build to dist/
npm run preview    # preview the production build
npm run icons      # regenerate PWA icons from public/favicon.svg
```

## Deploying

The app is a static site (`dist/`) and can be hosted on Vercel, Netlify, GitHub Pages or any static host.

### Vercel

1. Import this GitHub repository at [vercel.com/new](https://vercel.com/new), or run `npx vercel --prod` in the project folder.
2. Framework preset: Vite. Build command: `npm run build`. Output directory: `dist`.
3. Deploy.

No environment variables or server configuration are required.

## Project structure

```
src/
  lib/        clock, streak math, milestones, storage, backup, IndexedDB, content, tests
  components/ onboarding, modals, toast, progress ring, logo, headers
  views/      Dashboard, Journal, History, Milestones, Toolkit, Settings
  store.ts    Zustand store, tick / persist loop, cross-tab sync, recovery
  App.tsx     app shell and navigation
  styles/     design tokens and all component / view styles
public/       favicon, PWA icons, manifest assets
scripts/      icon generator
```
