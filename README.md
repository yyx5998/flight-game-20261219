# Emberwing Courier

[![make.fun competition](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/yyx5998/flight-game-20261219/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/yyx5998/flight-game-20261219/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)

An entry for the make.fun bounty
[Make the best flight game](https://make.fun/bounty/best-flight-game-20261219-1200).

You are the valley courier: a cream-and-ember taildragger, a sack of
morning post, and a ring of snowy peaks around Larkspur Valley. Take
off from the grass-strip runway, thread the glowing rings over the
river, the lake and the village, gather the lost parcels, watch your
fuel and hull — then bring her home and land on the strip.

## The three sorties

1. **Dawn Post Run** — six rings down the valley and over the lake in
   calm morning air.
2. **Lake Lanterns** — eight low rings skim the river and the dusk
   lake, past the lighthouse beam.
3. **Storm Ridge** — eight high rings around the snowy peaks in
   gusting crosswinds, on tight fuel.

Scoring rewards centre-of-the-ring flying, parcels, a gentle landing,
and finishing with hull and fuel to spare. Each sortie earns up to
three stars, kept between visits.

## How to fly

- **↑ / ↓** (or W/S) pitch, **← / →** (or A/D) bank and turn.
- **Shift / Ctrl** throttle, **Space** brake on the ground.
- **Mouse** steers from screen centre; the **wheel** works the throttle.
- Touch screens get a stick, throttle buttons and a brake.
- **P** pause, **M** mute, **R** restart the sortie.

Take off first: full throttle, then ease the nose up past 75 knots.
Slow flight stalls — nose down and add power. A hard arrival bends
the hull; landing on the runway mid-sortie refuels and patches her.

The instruments are all live: compass tape, airspeed and altitude
tapes (with a stall band and height above ground), artificial
horizon, throttle / fuel / hull gauges, a valley minimap and a
marker on the next ring with its distance.

## Running it

The game is plain static files with no build step and no network
requests: the valley is a deterministic heightfield, every tree,
house and cloud is drawn with canvas paths, and every sound — engine,
wind, ring chimes — is synthesized with WebAudio.

```sh
node serve.ts        # then open http://localhost:8080
```

Or serve `game/` with any static HTTP server and open `game/index.html`.

## Layout

- `game/index.html`, `game/style.css` — page, menu and touch deck.
- `game/src/terrain.js` — the valley heightfield and ground colours.
- `game/src/world.js` — sorties, rings, parcels and scenery placement.
- `game/src/flight.js` — flight model, fuel, hull, landing rules.
- `game/src/render.js` — chase camera, terrain, landmarks, aircraft.
- `game/src/hud.js` — compass, tapes, horizon, gauges, minimap.
- `game/src/sound.js` — synthesized engine, wind and chimes.
- `game/src/main.js` — menu, controls, particles, sortie flow.
- `main.ts` — copies `game/` and `screenshots/` to `/output` and
  writes the dossier with the vendored make.fun library in `vendor/`.
- `screenshots/` — renders of the game itself; the first is the cover.

## License

MIT — see [LICENSE](LICENSE).
