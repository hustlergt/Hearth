# Card art: 16:10 pictures for the card tile shape

Brief for P8 (read docs/tvos/PLAN.md first: its hard rules apply in full, especially the TV GPU budget, the Chrome 53 floor,
no TV access, and the known macOS test failures).

## Goal

When the home rows use the **card** tile shape (`tileShape: 'card'`, 16:10), each app/source tile shows a 16:10 picture
that fills the card, instead of the square icon centred on a coloured tile. Other shapes are unchanged.

## Sources, in priority order

1. **Own picture** per app or source (P8b): the user picks an image file (same file-picking route as the existing custom
   icon, `src/lib/customicon.ts` `iconFromFile`, needs root), cropped centre to 16:10, scaled to **400×250**, saved with the
   settings (like custom icons), JPEG ~0.85 (PNG if it has transparency and stays small), with a size cap like `MAX_CHARS`.
   Removable ("Use automatic").
2. **Theme card art** (P8c): a theme zip may carry 16:10 pictures per app next to its square icons (new optional manifest
   field, e.g. `cards: [{app, file}]`, validated like `icons` in `src/lib/themefile.ts`; loaded/kept like
   `src/lib/themeicons.ts`; scaled to 400×250 on load).
3. **Automatic** (P8a): generated once per app from the app's own icon (whatever icon the tile shows today: custom icon,
   theme icon or the app's icon) on a 400×250 canvas:
   - background = the colour at the icon's edges (sample the outer ring of opaque pixels; if the icon is transparent at the
     edges, use its dominant opaque colour; if it is very dark or the icon is a glyph/mono style, use the theme tile colour),
   - the icon drawn centred at about 64 % of the card height, keeping its own corners (no mask),
   - no blur, no filters, no shadows baked in.
   Generated off the critical path (after first paint, a few per frame/idle slice), cached in localStorage under a new
   versioned key (see how `hearth-mono-v3` / `src/lib/monoicon.ts` caches and invalidates by icon stamp/URL), JPEG ~0.85,
   and regenerated only when the source icon changes. Respect the storage guard (`src/lib/storeguard.ts`): if the store is
   full, skip caching and fall back to today's look rather than failing.

If no card art is available yet (not generated, failed, or the source has no icon), the tile looks exactly as it does today.

## Rendering (P8a)

- One `<img>` or background on the card's box, `object-fit`-free (the picture is already 16:10), clipped by the box's radius.
- The P1 sheen and shadow still apply on top. Labels behave as today (label modes).
- Mono / glyph icon styles: card art is only used with the Original and Tinted styles (decide and document; mono styles keep
  their look).
- Nothing animates that did not before; the picture is static.

## API (P8a defines it; P8b and P8c plug into it)

A small module, e.g. `src/lib/cardart.ts`:
- `cardArtFor(key): string | undefined` resolves own → theme → automatic.
- Setters/hooks the other packages call to register own pictures and theme pictures (or they write to config / a map that
  `cardArtFor` reads). Document the exact hook in the P8a report and at the end of this file.
- Pure parts (edge-colour sampling, crop/scale maths, resolve order, cache keying) in testable functions with a
  `scripts/test-cardart.mjs` added to the npm test chain.

## Packages

| # | Package | Model | Depends on |
|---|---|---|---|
| P8a | Core: module, automatic generation + cache, rendering on cards | Opus | none |
| P8b | Own picture per app/source: menu entry, file picking, storage, remove | Sonnet | P8a |
| P8c | Theme card art: manifest field, validation, loading, docs | Sonnet | P8a |

## P8a hooks (landed; use these, do not redefine)

Module: `src/lib/cardart.ts`. Tiles get card art only on home rows with the card shape and the Original or Tinted style
(mono styles and Glyph keep their look); Home passes the tile colour down as `card` (Row → Tile), and Tile calls
`cardArtFor(key, iconUrl, tile, ready)`, which resolves **own → theme → made**. Tiles redraw when `cardVersion()` changes.
Card size `CARD_W`×`CARD_H` = 400×250; `cropRect(iw, ih)` gives the centre 16:10 source rectangle for `drawImage`.

- **P8b (own pictures)**: store the picture as `cardData` (a `data:image/jpeg|png;base64,...` URI, 400×250) on the tile's edit:
  `config.appEdits[appId].cardData` for apps, `config.sourceEdits[inputId].cardData` for inputs (field already declared on
  `SourceEdit` in `src/lib/sourceicons.ts`). Add it to `cleanEdits` (type/regex check and a size cap, like `iconData`), or it is
  dropped on load. Save with the usual `setEdit(edits, key, {cardData})` / `saveConfig`; "Use automatic" = `setEdit(..., {cardData: ''})`.
  Nothing else to call: app.tsx runs `setOwnCards(ownCardsFrom(config.appEdits, config.sourceEdits))` on every render, which
  bumps `cardVersion()` when the pictures change, so the tiles update.
- **P8c (theme card pictures)**: call `setThemeCards(map)` with `{appId: dataUri}` (400×250) whenever the theme's cards are known:
  once at start (read your own kept copy, e.g. a `hearth-theme-cards-v1` entry handled like `themeicons.ts`; add it to the
  `GIVE_UP_FIRST`/storeguard thinking as needed) and after a theme is loaded; `setThemeCards(null)` when the theme is removed.
  The map is held in memory only; persisting it is P8c's job. Same-content calls are free (no redraw).
- Made cards: `hearth-cardart-v1` (bump the version in `CARD_STORE_KEY` if the making rules change), freed by storeguard after the
  mono copies and by `setThemeIcons` when theme icons need the room.

## P8d: the app's own artwork as a per-app choice, and brand colour

Findings on the user's TV (2026-11-27, read-only): many apps' appinfo.json declare `bgImage` (1920×1080 PNG),
`imageForRecents` (400×350, not used) and `iconColor` (brand colour), e.g.
- Disney+ `bgImage` = logo on a blue brand gradient (ideal card art), `iconColor` #054553
- Netflix `bgImage` = a living-room photo with no logo (3.2 MB PNG), `iconColor` #ffffff
- Spotify `bgImage` = its background art, `iconColor` #191414
- Prime Video and Apple TV `bgImage` = LG's grey placeholder (the same 20464-byte file for both), `iconColor` #0578ff / #000000

Scope:
1. **Read the fields**: `bgImage` and `iconColor` alongside `largeIcon`/`icon` where Hearth lists apps (src/lib/apps.ts
   `LaunchPoint` and the paths that read icons; the launch-points listing may already carry them, otherwise read the app's
   appinfo.json the way icons are read). Keep them on the app entry and in the apps cache (src/lib/appcache.ts serialize /
   deserialize, backwards compatible).
2. **App artwork** (a new card source): the app's `bgImage`, read through the same route as icons (needs root), centre-cropped
   to 16:10 with `cropRect`, scaled to 400×250, JPEG 0.85, made in the same idle-slice queue as the made cards (P8a), only for
   apps where the user chose it, and cached in the card store with its own key prefix. **Skip placeholders**: not usable when
   the decoded picture is nearly flat grey (low luminance spread and low saturation on a small copy), or when the same file
   bytes/size serve several apps. An unusable picture means the choice is not offered for that app.
3. **Per-app choice** in the tile editor (src/screens/SourceEditor.tsx, next to P8b's rows, shown with the card shape only):
   one row "Card picture" that cycles **Automatic → App's artwork → App's artwork with icon → Your picture…** (the two app
   options only when that app has usable artwork; "Your picture…" opens the P8b file picker; when an own picture is set the
   row shows "Your picture" and P8b's "Use automatic" row stays). "App's artwork with icon" draws the app's own icon on the
   artwork, bottom-left, about 30 % of the card height, 20 px in from the edges at 400×250, no shadow or blur.
   Store the choice on the edit (e.g. `cardMode?: 'app' | 'appIcon'`, absent = automatic), validated in `cleanEdits`.
   Resolve order becomes: own picture → theme card → chosen app artwork → made card.
4. **Brand colour for made cards**: when the app declares a valid `iconColor`, use it as the made card's background instead
   of the sampled edge colour; keep the existing near-black rule (falls back to the theme tile colour) and the transparency
   rule (a white logo on a white brand colour must stay visible: if the icon's dominant colour is too close to the brand
   colour, use the sampled colour instead). This changes the making rules, so bump `CARD_STORE_KEY` (and update the
   references in storeguard.ts FREE_ORDER and themeicons.ts / themecards.ts GIVE_UP_FIRST).
5. Strings in en.ts (regenerate docs/languages/en.json), tests in scripts/test-cardart.mjs (placeholder detection on pixel
   arrays, brand-colour choice, cleanEdits for cardMode, resolve order with the new source, appcache round trip).
