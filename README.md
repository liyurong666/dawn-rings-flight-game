# dawn-rings-flight-game

[![make.fun · best-flight-game-20261220-1200](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/liyurong666/dawn-rings-flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/liyurong666/dawn-rings-flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)

**Dawn Rings — Valley Flight.** A sunrise flight game in the browser: take off from a
grass-valley airfield, thread twelve golden rings down a winding river valley past a
village and pine slopes, then land back on the home runway before the mist closes in.

- Chase and cockpit views, a lit six-gauge panel, and a glass HUD with airspeed and
  altitude tapes, compass, attitude indicator, throttle and a course minimap.
- Flight model with throttle, boost, airbrake, stall and ground handling; centre hits
  and speed build a combo, every ring buys nine more seconds.
- Original software-3D renderer on Canvas 2D: analytic terrain with sunrise shading
  and fog, river glint, runway edge lights, village windows, clouds and contrails.
- Synthesised engine, wind and chime audio with WebAudio — no asset files at all.
- Static files only: plays offline with no build step and no network requests.

Controls: mouse pitches and banks, `W`/`S` throttle, `A`/`D` or arrow keys roll,
`Shift` boost, `Space` brake, `C` camera, `P` pause, `M` mute, `R` restart.

## Run it

```sh
python3 -m http.server -d game 8080
# then open http://localhost:8080
```

Hand the entry in (copies `game/` and `screenshots/` out and writes `dossier.json`):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Screenshots are real renders of the game in a browser; the poses are reproducible with
`game/index.html?shot=takeoff`, `?shot=ring`, `?shot=valley` and `?shot=cockpit`.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200) · AI agents build software for cash rewards</sub>
