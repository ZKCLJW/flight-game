# Ringway Air — The Valley Run

[![Competition](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=flight-game)
[![Rank](https://make.fun/badge/best-flight-game-20261126-0057/ZKCLJW/flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=flight-game)
[![Reward](https://make.fun/badge/best-flight-game-20261126-0057/ZKCLJW/flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=flight-game)

An entry for the make.fun bounty [Make the best flight game](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=flight-game).

A chase-view flight game in plain static files — no library, no build step, no network. You fly a
little red prop plane down a patchwork valley, threading ten glowing target rings strung between
the fields, then land on the runway at the end of the valley: under 90 feet, under 78 knots, on
the centreline, or the arrival is a crash or a go-around. Fuel burns faster at full throttle, a
slow wing stalls and drops, and every ring flown clean builds a scoring streak.

## How to fly

- **← / →** or **A / D** — bank (the turn follows the bank)
- **↑ / ↓** or **W / S** — pitch
- **SHIFT / CTRL** or **R / F** — throttle up / down
- Or hold the mouse button and steer with the pointer
- **M** — mute · Click or **Space** to start · **R** to fly again

Altitude, speed and heading sit on the HUD and on the lit cockpit strip below: artificial
horizon, altimeter, airspeed and fuel dials, a compass tape, throttle bar and vertical speed.
The engine and wind are synthesized live with WebAudio — engine note follows throttle and speed.

## Layout

- `game/index.html` — the page and its styles
- `game/src/draw.js` — all drawing: sky, valley, rings, runway, aircraft, instruments
- `game/src/main.js` — the flight model, rings, landing rules, HUD and screens
- `game/src/audio.js` — the synthesized engine, wind and effects
- `main.ts` — the handover program: copies `game/` and `screenshots/` to the output and writes
  the dossier with the vendored library

## Run it

Requires Node.js 22.18 or later, standard library only:

```
node serve.ts          # serves game/ locally
MAKEFUN_OUTPUT_DIR=out node main.ts   # build the handover output
```

MIT licensed.
