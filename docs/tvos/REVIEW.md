# tvOS look: review and polish brief (P9)

Read `docs/tvos/PLAN.md` first. Its hard rules apply in full: TV GPU budget (transform and opacity only, no blur, one small
shadow on the focused item), Chrome 53 floor (no flex `gap`, `inset`, `aspect-ratio`), tvOS CSS under `.look-tvos`, **Classic
unchanged**, strings in `src/i18n/en.ts` (English only, no translations), new settings need a default and validation, `npm test`
and `npm run build` pass (the 7 known macOS failures in PLAN.md excepted), **never touch the TV**, commit on your branch, never
push or merge.

Reviewed on 2026-11-29 in the built preview at 1920×1080 with the tvOS preset on, plus a read of the tvOS code. Items are in the
order to do them. Each says what is wrong, where, and what done looks like. Measure in the browser at 1920×1080 where an item
gives pixel values.

## A. Bugs

**A1. Overlays blank the home screen instead of dimming it.** With the app menu (hold OK), Control Center, app switcher (Back)
or app drawer open, the clock and the home rows disappear: Home gets `screen--away` (`visibility: hidden`) whenever it is not
`active` (`src/screens/Home.tsx`, the root `class`). The plan says the home screen stays visible under a flat dim
(`rgba(0,0,0,.5)` Control Center, `.66` switcher). Fix for the tvOS look only: hide Home only while another *screen* is open
(`screen !== 'home'`, e.g. Settings), not while an overlay is up. Pass a separate prop (e.g. `hidden`) from `src/app.tsx`;
Classic keeps today's behaviour. Done: under tvOS the rows and clock show, dimmed, behind all four overlays; Classic identical.

**A2. Choosing the tvOS preset in a running session does not make Up open the Control Center until Hearth restarts.**
Reproduce: Settings → Look → Preset → tvOS (sets `controlCenter: 'up'`), Back to Home, Up on the top row: nothing. After a page
reload, Up opens it. The wiring looks right (`onControl={config.controlCenter === 'up' ? openControl : undefined}` in
`app.tsx`, `controlRef` in `Home.tsx`), so find the real cause first (check whether changing *Open Control Center with* in
Settings → System has the same problem). Done: the change applies at once, with a test where the logic allows.

**A3. Version line overlaps the Apps & Sources grid.** In the tvOS look the "Hearth 2.1.5 … · Root: …" line
(`.settings__about`) sits on the last row's two-line labels (e.g. "LG Content Store") in Settings → Apps & Sources. Done:
nothing overlaps on any tab at 1920×1080 (e.g. end the grid's viewport above the line under `.look-tvos`, or hide the line on
grid tabs in the tvOS look; the version is also in System → Check for updates).

**A4. The card-art queue polls every 2 s while an app is in front.** `src/lib/cardart.ts` around line 621: when
`document.hidden`, the job is put back and `next` runs again in 2 s, for as long as the app stays in front (hours). Hearth's rule
is to go quiet in the background. Done: the queue pauses while hidden and resumes on `visibilitychange`; extend
`scripts/test-cardart.mjs` if the logic is testable.

**A5. Screen saver caption always says "Photos from USB" and always uses a 24-hour clock.** `src/screensaver/main.qml`
(~line 699, and `clockText` with `"HH:mm"`). Photos on the TV's own storage are not from USB; a 12-hour user gets 24-hour time.
Fix: `screensaver.sh` already knows the source path: pass the caption text ("Photos from USB" for `/tmp/usb/*` or
`/media/usb*` paths, "Your photos" otherwise) and the clock format (Hearth's 12/24 h setting; "same as the TV" may fall back to
24 h) through the same `sed` placeholders. Bump `SAVER_VERSION` in `src/lib/screensavercmd.ts`. Keep `scripts/test-screensaver.sh`
passing (extend it for the new placeholders).

**A6. Launch-zoom safety net is shorter than a cold app start.** `HOLD_MAX_MS = 6000` in `src/lib/launchzoom.ts`: a cold
Netflix or YouTube start on webOS can take longer, so the layer fades and the home screen flashes before the app appears.
Raise to 12000 (Back still removes it at once). Update `scripts/test-launchzoom.mjs` if it pins the value.

## B. Visual consistency (tvOS look only)

**B1. App menu and pop-ups are still Classic.** The hold-OK menu (`src/components/AppMenu.tsx`), the notices
(`src/components/Notice.tsx`) and the uninstall confirmation use the outlined focus ring and thin title. Restyle under
`.look-tvos` like Settings and the Control Center: panel `rgba(28,28,30,.96)`, radius 36, no outline; title 36 px weight 600
`#F5F5F7`; rows `rgba(255,255,255,.08)` radius 18, label 28 px, detail 22–24 px at `rgba(235,235,245,.72)`; focused row = solid
`#F5F5F7` bar, dark text `#1C1C1E`, detail `#48484A`, `scale(1.02)` (transform only); disabled row opacity .4.

**B2. Tile editor and pickers are still Classic.** Settings → Apps → hold OK on an app (`src/screens/SourceEditor.tsx`, the
`.picker` screens: icon picker, wallpaper picker, city picker): same row treatment as B1, background like Settings
(`rgba(8,10,16,.82)` over the wallpaper, not flat black). Also: the "Release OK, then press ↓ to edit / Editing: <app>" line stays
after editing has started; show it only until the first ↓. The text-only rows have an empty 40 px icon gutter; drop the gutter on
rows without a picture. Add a small 16:10 thumbnail of the current card picture on the *Card picture* row (the Icon row already
shows its icon).

**B3. The clock does not line up with the cards.** Measured: time and date start at x≈119, the first card at x=94 (unscaled).
tvOS aligns everything to one margin. Done: the clock's text and the first card's left edge are within 2 px at the preset
values. Options: preset `sideMargin` and `clock.left` chosen to match (the clock's left is a % with step 2; consider step 1 for
`clockTop`/`clockLeft` ranges in `storage.ts` RANGES, existing saved values stay valid). Measure, don't guess.

**B4. Date size.** The plan says date 30 px; it is 26 px. The widget now has a *Date size* row (`clock.dateSize`, %): set it in
`TVOS_PRESET.clock` (≈115 % gives 30 px at size 110) and add `dateSize` to `BACKUP_CLOCK_CHECKS` in `storage.ts` so Classic gets
the old value back. Extend `scripts/test-lookpreset.mjs`.

**B5. App drawer in the tvOS look.** (`src/screens/Drawer.tsx`, `.look-tvos .drawer` block at the end of `global.css`.)
- The grid is centred but the title is left-aligned: the grid starts ≈90 px right of the title. Left-align the grid with the title.
- The drawer shows square tiles while the home rows show 16:10 cards. Under tvOS, show cards with card art in the drawer:
  6 per line at 250×156 with the home rows' gap (`--layout-card-*`), names under every card (72 % white, the focused one white).
  `src/components/Grid.tsx` assumes square tiles in its row math (`ROW_STEP`): give it the tile height as a prop. Card art
  needs the `card` colour prop on Tile (see how Home/Row pass it).
- Opening an app from the drawer has no launch zoom; the home row has one. Make `startLaunchZoom` able to start from the drawer's
  focused tile (it looks only in `.rows` today).

**B6. Control Center layout.**
- The 2×2 grid is centred while the time and date are left-aligned (≈18 px offset at 1080p): align the grid's left edge with
  the text.
- The bottom third of the panel is empty. Size the panel to its content (top 60, height auto) with "Back closes this panel."
  under the grid, or put the weather line there when weather is on. No empty slab.
- "Hearth Settings" wraps to two lines while the other tiles have a one-line title plus a value line; use "Settings" as the
  title (the value line can say "Hearth").
- The panel slides in but just vanishes on close; slide it out (transform, 200 ms) before unmounting.

**B7. App switcher.**
- Cards show the square icon on a coloured slab, not the home row's card art. Pass the tile colour (`card`) so Tile resolves card
  art (`cardArtFor`) in the switcher too.
- Empty state (no recents, or not a rooted TV): hide the key hint line and the "Close all" button; show only the message.
  Rewrite the not-rooted message in plain words: "Recent apps needs a rooted TV (Homebrew Channel)."

**B8. Move mode arrows.** The ◂ ▸ arrows beside the lifted card are tiny and low-contrast. Draw them as 40 px white chevrons
in a dark round pill (`rgba(28,28,30,.9)`), vertically centred on the card, the dimmed side at opacity .35. Static, no
animation.

**B9. Wording.**
- Look → "Restore my settings from before the update": say what it does: "Restore my Classic look" with the detail "Brings back
  the look you had before choosing tvOS. Used once."
- Settings footer reads "Hearth 2.1.5 Transit edition" on the tvOS build: leave the version alone (the update check uses it) but
  make sure nothing user-facing calls this build "Transit edition" where "tvOS" is meant.

## C. Backend and storage

**C1. Own card pictures live inside the main settings JSON.** `appEdits[id].cardData` / `sourceEdits[id].cardData` are up to
90 000 characters each and the whole config is rewritten on every settings change; ten pictures make each save ~1 MB. Move
`cardData` to its own store key (e.g. `hearth-own-cards-v1`, `{key: dataUri}`), written only when a picture changes, read once
at start; migrate existing `cardData` out of the config on load (keep reading it once for old configs); add the key to the
storeguard thinking (`src/lib/storeguard.ts`: own pictures are the user's work, free them last, never silently). Keep
`ownCardsFrom` / `setOwnCards` working. Tests: migration and round trip in `scripts/test-cardart.mjs` or `test-settings.mjs`.

**C2. Sleep timer: say when it ends.** The tile shows minutes left, but only while the panel is open. When a timer is set,
the banner should say the clock time it ends ("The TV turns off at 23:40"), using the user's 12/24 h format. Small change in
`ControlCenter.tsx` (`cc.sleepSet` text and its value).

## Not to do

- Do not restyle the transit board (PLAN.md: it keeps its amber look).
- No translations (English strings only; regenerate `docs/languages/en.json` with `node scripts/gen-language-base.mjs`).
- No changes to Classic. When an item needs code shared with Classic, gate it on `config.look === 'tvos'` or `.look-tvos`.

## Report

Commit in small steps (one or a few items per commit, messages naming the item IDs). At the end report per item: done / partly /
skipped with the reason, files touched, how you checked it (test, build, or what you looked at), and anything only the TV can
confirm.
