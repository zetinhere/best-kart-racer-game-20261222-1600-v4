# Zephyr Sail GP — kite-sail kart racing above the clouds

[![make.fun](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/c/best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/zetinhere/best-kart-racer-game-20261222-1600-v4/rank.svg)](https://make.fun/c/best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/zetinhere/best-kart-racer-game-20261222-1600-v4/reward.svg)](https://make.fun/c/best-kart-racer-game-20261222-1600)

An entry for the [make.fun](https://make.fun) bounty
[Make the best kart racer game](https://make.fun/c/best-kart-racer-game-20261222-1600).

Eight kite-sail karts race three laps of a floating teal ribbon above a
sea of dawn clouds, seen from an over-shoulder chase camera. You start
8th on the grid — the pack ahead of you is not just traffic, it is fuel:
sit in a rival's slipstream and your sail charges until it fires a
**Sail Surge** boost.

## The race

- **Drafting is the engine** — slipstream lines show when you are in a
  rival's wake; the Sail Charge meter fills fast there, slower in the
  gold **tailwind lanes** and while **tack-drifting** (SHIFT + steer).
  Full charge = automatic Sail Surge. Hunting the pack beats fleeing it.
- **Crosswind gusts** — every ~15 seconds a gust front shoves every
  kart sideways (banner + streaks warn you). Counter-steer or ride it
  onto the tailwind lane.
- **Skybridge shortcut** — a narrow lavender side-ribbon chords the
  climbing esses. It is 38% faster and guarded by storm puffs.
- **Item crates** — Tailwind Kite, homing Gust Orb, Storm Anchor mine,
  Aegis Bubble shield, and the trailing racer's Second Wind. Leaders
  draw defence; the back of the pack draws comebacks.
- **Storm puffs** squat on the racing line and spin you exactly once;
  golden boost rings reward the brave line on the plunge straight.
- **Rivals with habits** — Mira, Bodhi, Petra, Juno, Silas, Noor and
  the Captain hold racing lines, draft each other, dodge puffs, take
  the skybridge when brave, and use items, with gentle rubber-banding.

## Controls

- Arrows / WASD — drive (mouse position also steers)
- SPACE or click — use item
- SHIFT + steer — tack-drift (charges the sail)
- P / Esc — pause · M — mute · R — restart · Enter — start

Procedural WebAudio throughout: dawn arpeggio whose tempo lifts with
speed, sail-flap engine, wind rush that swells in a slipstream. No
assets, no network, no build step. A full race runs about 35 seconds:
short, pack-tight, and decided by who drafts bravest.

## Layout

- `game/` — the playable game (`index.html` + ES modules in `game/src/`,
  one job each: sky-track, racers, drafting-items, render-sky, hud,
  wind-audio, main)
- `screenshots/` — four real renders of the game
- `main.ts` — hands the game in: copies `game/` + `screenshots/` to
  `/output` and writes `dossier.json` via `vendor/makefun-game.ts`

Run locally with any static server over `game/`, e.g.
`npx serve game` or `python3 -m http.server -d game`.
