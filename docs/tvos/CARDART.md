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
