<p align="center"><img src="public/largeIcon.png" alt="Ember icon" width="120"></p>

# Ember

**A calm, tvOS-style home screen for LG webOS TVs.**

Ember is an unofficial fork of [Hearth](https://github.com/rudra-avatar/Hearth) by rudra-avatar and includes everything in Hearth 2.2.0. See [Hearth's README and guides](https://github.com/rudra-avatar/Hearth) for the basics; this page covers what Ember adds.

![Ember's home screen: wide cards, the clock and weather on the left, a live tram board on the right](docs/screenshots/ember-home.jpg)

## What Ember adds

- **tvOS look** (the default): wide cards, a lifting focus, a launch zoom and matching menus and Settings. Cards use your own picture, a theme's, the app's artwork or one made from its icon. *Settings → Look → Preset* switches back to Classic.
- **Control Center** (Up on the top row): sleep timer, inputs, turn off TV and Settings.
- **Quick Panel** (rooted TVs): screen off, picture mode, sound output, sleep timer and power in a small panel over whatever is playing, opened from a remote button. Install it under *Settings → System → Remote control*.
- **App switcher** (Back on the home screen): recent apps as large cards.
- **App drawer** (Down on the bottom row): every app A to Z, hidden ones included.
- **Rearranging:** hold OK on an app, choose *Reorder home row*, move it with the arrows.
- **[Transit board](docs/features/transit.md):** live tram and bus departures for one or two Basel stops.
- **[Aerial screen saver](docs/features/screensaver.md#aerial-videos):** streamed aerial videos with place names.
- **Smaller widgets:** a smaller clock, with separate date and weather sizes.
- **Keep Ember ready** on webOS 11 (experimental): coming back from an app shows Ember at once.
- **Faster and lighter:** less memory and CPU use, smoother scrolling.

The sleep timer, app switcher, screen saver and Keep Ember ready need a rooted TV.

| | |
|---|---|
| ![Control Center: sleep timer, inputs, turn off TV and Settings](docs/screenshots/ember-control-center.jpg) | ![The app switcher: recent apps as large cards](docs/screenshots/ember-switcher.jpg) |
| *Control Center* | *App switcher* |
| ![The app drawer: every app as a card, A to Z](docs/screenshots/ember-drawer.jpg) | ![Reorder: the picked-up card with arrows, the others wiggle](docs/screenshots/ember-move-mode.jpg) |
| *App drawer* | *Rearranging* |

## Install

Download the `.ipk` from the [latest release](https://github.com/hustlergt/Hearth/releases/latest). You need a TV with Developer Mode or the Homebrew Channel; tested on webOS 11.2.0 (webOS 26), rooted.

```
npx -p @webos-tools/cli ares-install --device <name> <file>.ipk
```

- Ember uses Hearth's app ID (`tld.my.customlauncher`), so installing it over Hearth keeps your settings.
- On webOS 11, root features need [one extra permission](https://github.com/rudra-avatar/Hearth#webos-11-one-extra-step-on-rooted-tvs) (the script is in `tools/webos11-permission.sh`).
- Later versions show up under [Check for updates](docs/features/system.md#check-for-updates).

## Development

Needs Node 18 or newer.

```
npm install
npm run dev        # the UI in a desktop browser with sample apps
npm test
npm run build      # type-check, then build dist/
npm run package    # .ipk in build/
```

To install over SSH on a rooted TV, copy `tv.env.example` to `tv.env`, set `TV_HOST` and run `npm run install:tv`. The TV's performance rules are in [docs/tvos/PLAN.md](docs/tvos/PLAN.md). The main branch is `feature/tvos-look`; `main` follows the original Hearth.

## Credits and licence

MIT, like Hearth: its [licence](LICENSE) and the credits in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) apply. Departures come from [transport.opendata.ch](https://transport.opendata.ch); the Aerial video list and place names from [custom-screensaver-aerial](https://github.com/aabytt/custom-screensaver-aerial) by aabytt (MIT), with videos streamed from their owners. The icon uses Inter (OFL).
