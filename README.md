<p align="center"><img src="public/largeIcon.png" alt="Ember icon" width="120"></p>

# Ember

**A calm, tvOS-style home screen for LG webOS TVs.**

Ember is an unofficial fork of [Hearth](https://github.com/rudra-avatar/Hearth) 2.1.5 by rudra-avatar. Everything Hearth does (clock and weather, apps and inputs in a row, wallpapers and slideshows, quiet mode, the Home-button and LG Home replacements, custom themes, languages) is described in [Hearth's README and guides](https://github.com/rudra-avatar/Hearth). This page covers only what Ember adds.

![Ember's home screen: wide cards, the clock and weather on the left, a live tram board on the right](docs/screenshots/ember-home.jpg)

Tested on an LG TV with webOS 11.2.0 (webOS 26), rooted with the Homebrew Channel. The app ID is `tld.my.customlauncher`, the same as Hearth's, so installing Ember over Hearth keeps your settings.

---

## What Ember adds

### The tvOS look (the default)

A new look, and the one Ember starts with. *Settings → Look → Preset* switches between **tvOS** and **Classic** (Hearth's look); switching back puts every value you had before.

- **Wide 16:10 cards**, six to a row, in two rows. Only the focused card shows its name.
- **Focus you can feel:** the focused card lifts to 1.12 with a soft shadow and a light sheen; OK presses it down for a moment.
- **Launch zoom:** OK on an app grows its card to fill the screen while the app starts (also from the app drawer).
- **Card pictures:** each card gets a picture that fills it, in this order:
  1. your own picture (hold OK on the app in *Settings → Apps*, then *Card picture*),
  2. a theme's card picture,
  3. the app's own artwork, when you choose it and the app has usable art,
  4. otherwise one made automatically from the app's icon on its brand colour.

  Made pictures are kept, made in idle moments, and redrawn only when the icon changes.
- **A soft fade** at the edge of a row that has more apps beyond it.
- **Settings in the same style:** sentence-case tabs, soft rows, a light bar on the focused row, On/Off as text, a live preview on the left of the Widget and Transit tabs, and 24 px text that reads from the sofa.
- Menus, pop-ups, the tile editor and the pickers use the same panel style.

### Control Center

**Up** on the top row opens a panel from the right with the time, date and weather, and four tiles:

![Control Center: sleep timer, inputs, turn off TV and Settings](docs/screenshots/ember-control-center.jpg)

- **Sleep timer:** OK steps through 30, 60, 90 and 120 minutes and Off. A banner says when the TV will turn off. The timer runs on the TV, so it keeps going while you watch something else (rooted TVs).
- **Inputs:** a list of your TV inputs.
- **Turn off TV:** press OK twice.
- **Settings:** Ember's settings.

*Settings → System → Remote control → Open Control Center with* can also put it on a colour button, or switch it off.

### App switcher

**Back** on the home screen shows your recent apps as large cards with their card pictures. OK opens one, holding OK closes it, and Up reaches *Close all* (rooted TVs).

![The app switcher: recent apps as large cards](docs/screenshots/ember-switcher.jpg)

### App drawer

**Down** on the bottom row opens every app on the TV, A to Z, **including the ones you hid** from the home screen, then LG Home, System Settings and Ember Settings.

![The app drawer: every app as a card, A to Z](docs/screenshots/ember-drawer.jpg)

- OK opens an app; holding OK opens its menu, where a hidden app has **Show on the home screen**.
- Up on the top line, or Back, closes it.
- Hiding an app no longer makes it hard to reach, so you can keep the home rows short.
- Ember Settings is always at the end, so a hidden Settings tile is one Down away.
- *Settings → Look → Home row → App drawer* switches it off.

### Rearranging apps

Hold OK on an app for its menu, then choose *Reorder home row*. The picked-up card lifts, the others wiggle gently, and the arrows move it. OK puts it down.

| | |
|---|---|
| ![Hold OK on an app for its menu](docs/screenshots/ember-app-menu.jpg) | ![Reorder: the picked-up card with arrows, the others wiggle](docs/screenshots/ember-move-mode.jpg) |
| *Hold OK: reorder, favourite, hide, uninstall* | *Left and right move the app* |

### Transit departure board

Live tram and bus departures for one or two Basel stops (BVB, BLT) beside the clock, from [transport.opendata.ch](https://transport.opendata.ch), with delays (`+2'`). Two stops take turns; Up selects the board and OK switches stop. Long destinations scroll. The board has its own Settings tab with stop search, filters for lines, direction and platform, colour styles and a live preview. Details: [docs/features/transit.md](docs/features/transit.md).

| | |
|---|---|
| ![Settings, Transit: the stop, label and filters](docs/screenshots/settings-transit-location.jpg) | ![Settings, Transit: board options with the live preview](docs/screenshots/settings-transit-board.jpg) |

### Smaller widgets

The clock goes down to size 40 (a small corner clock), with separate **Date size** and **Weather size** rows (40 to 200 %). The transit board's text runs from 40 % to 200 %.

### Aerial screen saver

A new choice in *Settings → Screen saver*: streamed aerial videos from Apple, Amazon Fire TV, Jetson Creative and Robin Fourcade, with place names. Choose the quality (Full HD, 4K SDR, 4K HDR / Dolby Vision) and which feeds play. Photo slideshows get a very slow zoom and a caption with the time. Rooted TVs, like the rest of the screen saver. The video list and place names come from [custom-screensaver-aerial](https://github.com/aabytt/custom-screensaver-aerial) by aabytt (MIT); the videos are streamed from their owners. Details: [docs/features/screensaver.md](docs/features/screensaver.md#aerial-videos).

### Keep Ember ready on webOS 11 (experimental)

*Settings → System → Memory → Keep Ember ready* keeps Ember in memory, so coming back from an app shows it at once instead of starting it again. On webOS 11 the TV's memory list moved into the config service; Ember now changes it there, in memory only (a TV restart forgets it). Switching it off puts the TV back as it was. Rooted TVs.

### Faster and lighter

Measured on the TV with Chrome's DevTools: the wallpaper, icon cache, settings saves and transit board use less memory and CPU; the Control Center slides at full frame rate; the app drawer builds its cards in two steps; the switcher only draws the cards near the centre; and the transit board's scrolling names run on the compositor, so the home rows stay smooth.

### Ember's own name, icon and updates

- A new icon and splash: a glowing coal with the word Ember.
- *Settings → System → Check for updates* looks at **Ember's own releases** in this repository, never the original's, so an update can never replace Ember with Hearth.
- Settings, themes and card pictures from Hearth carry over: stored names are moved to Ember's once, and the helper scripts on the TV update themselves.

---

## Install

Ember has no release package yet, so build it from source.

You need Node 18 or newer, and a TV with Developer Mode or the Homebrew Channel.

```
npm install
npm run build      # type-check, then build dist/
npm run package    # dist/ -> build/tld.my.customlauncher_<version>_all.ipk
```

Install the `.ipk` with `npx ares-install --device <name> build/*.ipk`. Or, on a rooted TV over SSH: copy `tv.env.example` to `tv.env`, set `TV_HOST`, then run `npm run install:tv`.

**webOS 11 and root:** on webOS 11 a rooted TV needs one extra permission before root features work; see [Hearth's README](https://github.com/rudra-avatar/Hearth#webos-11-one-extra-step-on-rooted-tvs). The script ships inside Ember at `tools/webos11-permission.sh`.

## Branches

- `feature/tvos-look`: the main line (this page).
- `feature/transit-aerial`, `feature/transit-board`, `feature/aerial-saver`: older feature branches.
- `main`: follows the original Hearth.

## Development

```
npm test           # every test script; the run lists the failures at the end
npm run dev        # the UI in a desktop browser with sample apps
```

- The build targets Chrome 53 (webOS 4 and newer), plus an ES5 build for Chromium 38 (webOS 3); no CSS grid, `gap` or `inset`.
- The tvOS look's CSS lives under `.look-tvos`. The house rules for the TV's modest GPU (animate only transform and opacity, no blur, one small shadow) are in [docs/tvos/PLAN.md](docs/tvos/PLAN.md).
- Every setting is described once in `src/lib/prefs.ts`, and every text in `src/i18n/en.ts`.
- To publish a version that *Check for updates* finds, see [docs/features/system.md](docs/features/system.md#check-for-updates).

## Credits and licence

Ember is MIT-licensed, like Hearth: Hearth's [licence](LICENSE) and every credit in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) apply unchanged. Ember's additions use [transport.opendata.ch](https://transport.opendata.ch) for departures and [custom-screensaver-aerial](https://github.com/aabytt/custom-screensaver-aerial) by aabytt (MIT) for the Aerial video list. The Ember icon uses Inter (OFL).
