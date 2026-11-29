# Ember tvOS look: build plan

Shared brief for every coder on this branch (`feature/tvos-look`, folder `Ember-tvos`). Read all of it before starting your package.
Design canvas (for the human; you may not be able to open it): https://claude.ai/artifact/XxT8djsBX8PDfKwvbcp9VZ
All values the canvas shows are copied below.

## Goal

A switchable **tvOS look** for Ember, built mostly from features Ember already has. Settings → Look gets a **Preset** row
(Classic / tvOS). The classic look must keep working exactly as today when the preset is Classic.

## Hard rules

1. **TV GPU budget (most important).** The TV has a modest GPU.
   - No `backdrop-filter`, no `filter: blur`, no frosted glass.
   - Animate **only `transform` and `opacity`**. Never animate box-shadow, background, width/height, top/left.
   - Shadows: only on the focused / lifted item, one layer, small (e.g. `0 18px 32px rgba(0,0,0,.5)` at 1080p), drawn on its own
     element or pseudo-element and faded in with opacity. No resting shadows on every tile.
   - Dimming = one flat semi-transparent layer. Prefer flat colours over gradients that repaint.
   - Read the comment above `.tile__frame` in `src/theme/global.css`: the existing code follows these rules; keep to them.
2. **Browser floor is Chrome 53** (`vite.config.*` `BROWSER_TARGET = 'chrome53'`), plus a legacy ES5 bundle (Chromium 38).
   - No flex `gap` (Chrome 84): use margins. No `inset`, no `aspect-ratio`, no `:is()/:where()`, no `backdrop-filter`.
   - Add `-webkit-` prefixes the way the existing CSS does (`-webkit-flex`, `-webkit-transform`, `-webkit-transition`).
   - CSS custom properties are emulated on the legacy bundle from the stylesheet source (`startLegacyVars`): keep new CSS in files
     that bundle the same way (import them from `src/theme/global.css` with `@import`, or check how `global.css?raw` is used in
     `src/main.tsx` and follow that; if unsure, put rules at the end of `global.css` in a clearly marked tvOS section).
3. **Scope everything to the tvOS look**: CSS under `.look-tvos` (class on `document.documentElement`, see how `look-minimal`
   is toggled in `src/app.tsx` around line 277). Classic must not change.
4. **Strings** go in `src/i18n/en.ts` (plain English, sentence case, no ALL CAPS in the source text). Run the language tests.
5. **Settings** are declared in `src/lib/prefs.ts` (`choice`, `toggle`, groups near line 634) and stored/validated in
   `src/lib/storage.ts` (`UserConfig`, `DEFAULT_CONFIG`, `loadConfig` validation). New stored fields need a default and validation.
6. **Tests and build must pass**: `npm test` and `npm run build`. Add or extend a `scripts/test-*.mjs` when you add logic
   (see existing ones; they bundle a module with esbuild into `node_modules/.cache-*.mjs` and assert).
7. **Do not touch the TV.** No `npm run deploy`, `npm run install:tv`, `ssh lgtv`, `luna-send` or anything that reaches
   192.168.178.22. The senior dev deploys after review, with the user's OK.
8. Work only in the folder you were given, commit on your own branch with clear messages ending with
   `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` (or your own model name), never push, never merge.
9. Keep diffs small and in the house style (short comments explaining why, no reformatting of untouched code).

## Design values (1920×1080)

- Font: Inter (already bundled: `src/assets/inter-latin-wght.woff2`). Text colours: primary `#F5F5F7`, secondary `rgba(235,235,245,.6–.72)`.
- Edge margin: 90 px left/right.
- **Card tiles**: 16:10, 250×156 at the default size, radius 22, 6 per row, gap 48. Tinted style (app art on a coloured tile).
- **Focus**: focused tile `scale(1.12)`, one shadow `0 18px 32px rgba(0,0,0,.5)` (faded in), a fixed sheen layer
  `linear-gradient(150deg, rgba(255,255,255,.34) 0%, rgba(255,255,255,.08) 38%, rgba(255,255,255,0) 55%)` faded in with opacity.
  No ring. Name shown **under the focused tile only** (26 px, weight 500, white, `text-shadow 0 2px 8px rgba(0,0,0,.5)`), others hidden
  (keep their space). Press on OK: `scale(1.04)` for 120 ms, then back. Focus transition 200 ms ease-out.
- Unfocused row dimmed (existing `--motion-unfocused-row-opacity`, about 0.5).
- **Clock widget** (preset values): top-left, left 6 %, top 8 %, align left, Inter, weight 200–300, time about 112 px, date 30 px.
- **Transit board keeps its original look** (amber); do not restyle it.
- Bottom fade over the wallpaper: strength about 45, height about 60 (existing settings).
- Quiet mode (hide apps when idle): 20 s (existing setting).
- **Settings (tvOS)**: tabs in sentence case (no uppercase transform), open tab = pill `rgba(255,255,255,.16)` white text, others
  `rgba(235,235,245,.6)`; preview + tab title on the **left** (≈700 px column), list on the right; rows `rgba(255,255,255,.06)`,
  radius 18, title 30 px / description 22 px; **focused row = solid `#F5F5F7` bar, dark text `#1C1C1E`, description `#48484A`,
  `scale(1.02)`, shadow `0 12px 24px rgba(0,0,0,.4)`**; switches shown as text values (On / Off); group headers plain
  24 px weight 600 secondary, not boxed, not uppercase; background dim `rgba(8,10,16,.6)`.
- **Banner** (toast): dark `rgba(28,28,30,.94)`, radius 26, padding 22×28, top-centre (top 64), max width 640, 24–28 px text.
- **App switcher** (Recent apps): home dimmed `rgba(0,0,0,.66)`; centre card 760×428 radius 40 with sheen and shadow; neighbours
  654×368 at opacity .6 partly off-screen; name 36 px under the centre card; dots for position.
- **Launch zoom**: on OK, a single overlay layer copies the focused tile's colour/art at its rect and scales to full screen in
  200 ms (transform + opacity only) while the launch request is sent immediately; holds until the app is in front; on failure
  it shrinks back and hides.
- **Control Center**: right panel 560 wide, top/bottom 60, radius 36, flat `rgba(28,28,30,.96)`, home dimmed `rgba(0,0,0,.5)`;
  time 72 px weight 200, date and weather 26 px; 2×2 grid of 180 px tiles (radius 26): Sleep timer, Inputs, Turn off TV,
  Ember Settings; focused tile = light bar style; "Back closes this panel." Panel slides in with transform only.
- **Wiggle edit mode** (move mode): other tiles in the row rotate ±1–1.2° in a slow loop (transform only, staggered, stopped
  outside move mode); the picked tile is lifted (`translateY(-16px) scale(1.14)`) with arrows, name shown, hint pill
  "Left and right move <app>. OK puts it down."
- **Aerial place name**: bottom-left (left 90, bottom 80), name 36 px weight 500, detail 26 px secondary, time bottom-right 36 px weight 300.
- **Photo screen saver**: the existing slideshow gets a very slow pan/zoom (scale 1.0→1.06 over the photo's whole time, transform
  only, one image at a time) and a bottom-left caption: time 36 px weight 300 + "Photos from USB" 26 px.

## Packages

| # | Package | Model | Files (main) | Depends on |
|---|---|---|---|---|
| P1 | Foundation: Preset row, `look-tvos` class, 16:10 card shape, focus lift/sheen/press, names-on-focus, preset values | Opus | storage.ts, prefs.ts, tileshape.ts, rows.ts/Row.tsx/Tile.tsx, tokens.ts, global.css, app.tsx, en.ts | none |
| P2 | Settings restyle | Sonnet | Settings.tsx, OptionList.tsx, global.css (tvOS section), en.ts | P1 |
| P3 | App switcher + banner restyle | Sonnet | Recents.tsx, Toast.tsx, global.css | P1 |
| P4 | Launch zoom | Opus | app.tsx (launch path ~line 1078), new component, global.css | P1 |
| P5 | Control Center | Opus | new component/screen, app.tsx, key handling (homekey/remap/useKeys), luna helpers, en.ts | P1 |
| P6 | Wiggle edit mode | Sonnet | Row.tsx/Tile.tsx classes, global.css | P1 |
| P7 | Screen saver: Aerial place-name style + photo pan + caption | Sonnet | src/screensaver/main.qml, screensaver.sh | none |

Each package after P1 runs in its own worktree on its own branch cut from the P1 commit; the senior dev merges them in the order
P2, P3, P6, P7, P4, P5 and resolves conflicts (expect small ones in `global.css`, `app.tsx`, `en.ts`: keep your additions in
self-contained blocks marked `/* tvOS: <package> */` to make that easy).

## Done means

- The feature works under the tvOS preset, Classic is unchanged.
- `npm test` and `npm run build` pass in your folder.
- Committed on your branch; a short report: what changed (files), how you verified it, anything not verified or uncertain
  (especially anything that can only be checked on the TV).

## P1 hooks (landed in a3dbacb; use these, do not redefine)

- Preset: `config.look === 'tvos'` in code; `.look-tvos` class on `<html>` (set in app.tsx after the `look-minimal` line).
  `Appearance` in Home.tsx carries `look` and `labelMode` (`'all' | 'focused' | 'off'`, replaced `showLabels`).
  Preset values: `TVOS_PRESET` in `src/lib/lookpreset.ts`; backup/restore of replaced values in `lookBackup`.
- CSS variables (set from TS in tokens.ts `TVOS`; the legacy bundle only substitutes variables set from TS, so **do not declare new
  custom properties in stylesheet rules**; add any you need to tokens.ts the same way): `--tvos-focus-scale` 1.12,
  `--tvos-press-scale` 1.04, `--tvos-focus-ms` 200ms, `--tvos-press-ms` 120ms, `--tvos-shadow`, `--tvos-sheen`;
  `--layout-card-width/height/gap/radius` 250/156/48/22. `tileBox(shape, iconScale, iconGap)` in tileshape.ts.
- Home rows: `--layout-tile-size` = tile width, `--layout-tile-height` = height. Classes `.rows--shape-card`, `.rows--labels-focused`,
  `.rows--no-labels`. Focused shadow = `.tile__ring` under `.look-tvos .rows`; sheen = `.tile__sheen` inside `.tile__box`;
  press = `.tile--pressed` for 120 ms (`pressTile()` in Home.tsx, called from useOkPress onPress before onActivate).
- Row slide math: `trackOffset()` in rows.ts.
- CSS: P1 block at the end of global.css (`/* tvOS: P1 foundation */`). Put yours in its own marked block after it.
- **Tests on macOS:** all of them pass once, per Mac, `brew install coreutils` and `npm run test:setup` (TypeScript 5 for lang-scan,
  in git-ignored `node_modules/.ts5`, the lock file untouched). `npm test` then gives the TV shell-script tests GNU tools and `/bin/dash`
  as `sh` (BusyBox-like); without coreutils it prints a note and those tests fail. The old "7 known failures" exception is gone.
- Known bug left alone: loadConfig accepts clock weights 300–700 only.
