# Skyline Brawl

An original 2D cel-shaded platform fighter that runs in the browser. Superheroes and villains fight on the
rooftops of Port Meridian while the city's skyline is auctioned off underneath them.

**Everything is ours.** Characters, names, art, stages, music, sound and move names are original. Never add
anything modelled on an existing franchise's characters, names, logos, music or stage layouts-by-name. Real-world
nouns (a fresnel lens, a tourbillon, a hammer price) are fine. The only third-party assets are two OFL typefaces.

## Commands

| Command | What it does |
|---|---|
| `npm start` | **The one command.** Installs dependencies if missing, starts the game, opens the browser. |
| `npm run dev` | Vite dev server only. Editing any `src/data/*.json` hot-applies to a running match. |
| `npm run build` | Typecheck + production build to `dist/`. |
| `npm run build:single` | As above, plus one self-contained `dist/skyline-brawl.html` (no server needed). |
| `npm test` | Headless sim tests (vitest, needs Node 22.12 or newer). Must pass before any change is called done. |
| `npm run typecheck` | `tsc --noEmit`. |
| `npm run balance -- 48 5,7 --seed=0` | CPU-vs-CPU matches for every pairing, headless (matches per pairing, levels). `--only=pairs,bots,ko` and `--of=fresnel,ballast` narrow it. Prints win rates with margins, KO percents, scripted beginners. Act on a pairing only when two seeds agree. |
| `node tools/playtest.mjs [keyboard\|couch\|pad\|touch\|four]` | Plays whole matches in the real game with real key, pad and finger input. Run it before calling anything done. |
| `node tools/ui-flow.mjs`, `node tools/ui-touch.mjs` | Walk every menu by mouse, keys, pad and touch. `UI_PORT` picks the port. |
| `npx vite-node tools/audio-voices.ts`, `node tools/audio-render.mjs fight` | Check the synthesised voices by measurement, and render real CPU matches to WAV. |
| `npm run deploy` | Builds and publishes to Cloudflare (needs your Cloudflare login). See `docs/DEPLOY.md`. |
| `npm run shots` | Drives the real game in Chromium and writes screenshots to `.shots/`. Look at them after visual changes. |

## The game

**Reference.** The owner wants it to look, feel and navigate very much like *Super Smash Bros. for Nintendo 3DS* (2014). Take the genre's
conventions, feel and UI clarity; never its characters, names, logos, icons, artwork, sounds or exact layouts. `docs/DIRECTION.md` draws the
line and specifies every screen. Read it before any UI, HUD, camera or feel work.

**Premise.** Gavel is selling the Port Meridian skyline, tower by tower. Tourbillon wants the city's minutes.
A lighthouse keeper and a salvage diver object. The match countdown is an auction: *going once, going twice, FIGHT!*

**Rules.** Damage is a percent that only rises. The higher it is, the further you fly. Leave the blast zone and you
lose a stock. 2 to 4 fighters, any mix of people and CPUs. **Stock** match
(default 3 stocks, 7 minutes) or **Time** match (KOs minus falls). A level result goes to **FINAL BID**: TIME!, a held breath, then one stock each at 300%.
So does a double KO on the last stock (the call is DRAW!). Only a second double KO, inside FINAL BID, is a tie.
Training mode has a dummy.
Two stages: **The Cornice** (three platforms) and **The Bare Roof** (the same roof, flat). CPU levels run 1 to 9. A newcomer starts at 1, and the results screen offers the
next level up or down as a visible button: difficulty never changes behind the player's back.

**Where it runs.** Any modern browser: desktop with keyboards or gamepads, phones and tablets with touch controls. It is a
static site (no server), hosted on Cloudflare, and installable to a phone's home screen.

### Design pillars
1. **You can always tell why you got hit.** Hitboxes match the drawn limb or weapon (see *IK rule*). Windups are visible.
2. **Movement is the main character.** No input is eaten: buffers, coyote time, ledge snap, short hops that work on a keyboard.
3. **Gimmicks have a price.** Every signature power has visible counterplay (see roster).
4. **Balance lives in data.** If tuning needs a TypeScript edit, the schema is missing a field: add the field.

### Roster
| Fighter | Side | Archetype | Signature and its price |
|---|---|---|---|
| **FRESNEL** (Isolde Marrack), keeper of Skerry Nine | Hero | Zoner / setup | Turns light into solid panes. Panes have HP, expire, and only she passes through them. Her beam is weak until it goes through a pane, and every focused shot wears the pane: three and it breaks. |
| **BALLAST** (Bram Okonjo), salvage diver | Hero | Heavy, mid-range | Swings an anchor chain. Huge reach and pull, but slow, and the chain has a blind spot up close. |
| **TOURBILLON** (Odile Quarrell), clockmaker | Villain | Rushdown / trickster | Rewinds to where she was 1.5 s ago. Her ghost is always visible, so a good opponent waits one step away from it. Lightest fighter. |
| **GAVEL** (Sterling Prowse), auctioneer | Villain | Bait and punish | Buys the last special you used. You lose it for a while and he can use it, a quarter harder. **You get paid**: the price goes into your ultimate meter. Recoveries are never for sale. |

Each fighter has: 3-hit jab, 3 tilts, dash attack, 3 chargeable heavies, 5 aerials, grab + 4 throws, ledge and
get-up attacks, 4 specials, 1 ultimate, a taunt, an entrance and a voice.
**Combo grammar, the same for everyone:** down throw starts something at low and middle percent, up tilt leads to more, back air and
heavies finish. A down throw must never guarantee a heavy at KO percent (`tests/combos.test.ts`).

### Specials and ultimates
- **Fresnel** N *Pane* (place a wall; press again to shatter it into shards). S *Leading Light* (beam; passing through a
  pane focuses it: longer, stronger). U *Stairlight* (rising hop that leaves a brief solid step). D *Occulting Flash*
  (close burst that reflects projectiles). ULT **LANDFALL**: the great lamp rises behind the stage and its beam sweeps across.
- **Ballast** N *Haul Swing* (hold to whirl the anchor, release to let it fly). S *Cast Anchor* (hook; reels a hit foe in, or
  reels Ballast to a ledge or wall). U *Weigh Anchor* (throws the anchor up and climbs the chain). D *Dead Weight* (armored
  plunge in air, shock-stomp on ground). ULT **CRUSH DEPTH**: the sea floods the roof, everyone slows, a great anchor drops.
- **Tourbillon** N *Escapement* (a gear that moves in ticks, then runs back). S *Second Hand* (thrust that repeats itself a
  moment later as an echo). U *Mainspring* (coil launch). D *Rewind*. ULT **THIRTEENTH HOUR**: time stops for everyone else;
  hits stack up and all land at once when the clock strikes.
- **Gavel** N *Buy It Now* (paddle swipe that buys; while he owns a lot, N uses it). S *Lot Toss* (vase, painting, safe: a fixed
  rotation shown on the HUD, never random). U *Rising Bid* (podium launch). D *Reserve Price* (stance: hits below the reserve
  are refused and returned, big hits go straight through). ULT **GOING, GOING, GONE**: three giant gavel falls.

## Core numbers and why

World unit = 1 px at zoom 1. y points **down**, origin is stage centre at floor level. A fighter's `x,y` is feet-centre.
60 ticks per second, fixed. Fighters are about 120 units tall. The full reasoning and sources are in `docs/RESEARCH.md`.

- **Knockback** is deliberately readable: `launch = (kb + kbg * percent/100) * 200/(100+weight)`, in px per frame. `kb` is the
  launch speed at 0%, `kbg` is what 100% adds. A designer can predict a KO in their head: distance = launch² / (2 * drag).
- **Hitstun** = `launch * stunPerLaunch`. Launch speed loses a fixed `drag` per frame, so travel is fast then settles.
- **Hitstop** freezes attacker and victim; it scales with damage and is capped. Victim shakes, attacker does not.
- **DI** bends the launch angle by up to `diMax` degrees. **SDI** nudges the victim during hitstop.
- **Ledge**: invulnerable on the first grab (longer for a long trip back, shorter at high percent), none on regrabs until you land or are hit. Grabbing an occupied ledge
  trumps the occupant. No stalling, no hogging.
- **Shield** drains, shrinks, breaks. Raising it within a few frames of a hit is a **perfect guard** (no chip, no pushback).

- **Movement** is tuned to the 2014 handheld reference at 1 of its units = 8.2 of ours: runs 11.6 to 15.8 px per tick, full hops 240 to 285,
  short hops about half that. Change these and you must re-check platform heights, up specials, camera limits and the CPU's reach.
- **Short hop or full jump** is settled up to `input.hopGrace` ticks after take-off, so an ordinary tap (about a tenth of a second) is short.
- **Air dodge**: neutral keeps your momentum and can be repeated but costs landing lag; aimed is a one-per-airtime burst that leaves you
  helpless if it ends off the roof. Helpless fighters and up specials steer at `helplessDrift` of air speed.
- **Being hit** gives back the up special and the air dodge, never a spent double jump. That is what makes edge-guarding work.
- **Taunt** (`taunt` in `global.json`): cancels after `cancel` ticks; seen through to the end it pays a little meter. The free hit it offers is the price.
- **Tech**: press Shield within `input.tech` ticks before you land. A second press within `input.techLock` ticks does not count, so mashing fails.
- **Ultimate meter** fills about 0.8 times per stock. Target: ultimates land 15 to 30% of KOs (`npm run balance` prints it).
- **KO credit** is lost once the victim has stood safely for `input.creditTicks`.

All of these are in `src/data/global.json` or the fighter files.

## Architecture

```
input/devices → InputFrame ┐
ai/cpu        → InputFrame ┴→ sim/step(world, inputs) → world + world.events → render / audio / ui
```

- **`src/sim/`** Pure, deterministic, DOM-free TypeScript. `step(world, inputs)` advances exactly one tick. No `Math.random`,
  no `Date`, no imports from outside `sim/` and `data/`. State is plain data so it can be cloned (tests, future rollback).
- **`src/data/`** JSON. `global.json` (physics, combat constants), `fighters/*.json` (stats + every move), `stages/*.json`.
- **`src/render/`** Reads the world, never writes to it. Canvas 2D. `cel.ts` is the shared ink-and-shade toolkit.
- **`src/audio/`** WebAudio synthesis only: no audio files. Entrance and goodbye timings come from `render/api.ts`, so sound follows the picture.
- **`src/ai/`** Produces an `InputFrame` like any other player. The CPU never reads the human's current input: it sees the fight late
  (26 ticks at level 1, 8 at level 9) and plans recoveries on a private copy of its own fighter run through the real sim. How hard each level
  is: `TIER` and `OFFSET` in `cpu.ts`. `sparring.ts` holds scripted beginners and one-idea players for tests and the balance tool; the game never uses them.
- **`src/input/`** `devices.ts` turns keyboards, pads and touch into `InputFrame`s. `touch.ts` is the on-screen controls. `solo.ts`: with one
  person playing, whatever they pick up takes over and both halves of the keyboard work. With two or more people, seats never move.
- **`src/settings.ts`** checks every stored setting. A new setting needs a default there, and a range if it is a number.
- **`src/ui/`** Menus (DOM). `src/game.ts` owns the loop; `src/main.ts` boots.

**Rules that keep it healthy**
- The sim talks to presentation only through state and `world.events` (cleared every tick).
- **IK rule**: attack visuals are derived from hitbox data. The animator plays the move's `anim.clip` with timings read from the
  move's own frames and solves the striking limb or prop to the live hitbox position. Change a hitbox in JSON and the drawing follows.
- Every fighter uses the same skeleton, so any fighter can perform any special (Gavel depends on this). A script that starts a second hit on
  its own (an echo, an anchor pop) reads the owner's numbers from `FIGHTERS`, not from the move in hand: a bought move is already scaled up.
- Special-move behaviour lives in `src/sim/scripts/`, looked up by the move's `script` name, with all numbers from `params`.

### Data schema (short form; types in `src/sim/types.ts`)
`hits[]`: `from,to` active frames · `x,y,r` offset from feet facing right (`x2,y2` = where it ends up) · `dmg` · `angle`
(0 forward, 90 up, 270 spike) · `kb,kbg` · `group` (each group hits a target once) · `every` (re-hit interval) · `fx` · `stun` (hitstun multiplier) ·
`link` (part of a multi-hit: no DI, later hits replace it) · `near` (blind spot: no hit closer than this).
`total` = last frame of the move. `cancel` = first frame you can act early. `landLag`, `autoCancel` for aerials.

## Art style: "ink and gel"

Reference in one line: screen-printed poster of a comic panel, lit by one low sun.

- **Outline**: `INK` (#17111f, a violet-black, never pure black). 5–6 units on the silhouette, 2.5–3 on interior lines. The
  silhouette is stroked behind all parts so limbs merge into one shape. Line weight never scales with charge or damage.
- **Colour**: flat. Every material is a pair `{base, shade}` plus an optional `{lit}` rim. No gradients on characters, ever.
- **Shadow**: hard-edged, from one light at upper left. Shade colours shift hue toward violet, they are not just darker.
- **Depth**: the play layer has ink outlines and full saturation. Backgrounds have **no ink outlines**, lower contrast, and
  step toward the sky colour with distance. If a fighter is hard to spot in a squint test, the background is wrong.
- **Ownership colour**: Fresnel navy + lamp gold; Ballast rust orange + porthole cyan; Tourbillon plum + mint; Gavel bottle
  green + crimson. Effects and projectiles always use their owner's colours.
- **Impact**: 2–3 frame flat-colour burst shapes with ink edges, then gone. Big hits get a one-frame two-tone "print" flash.
  Respect the reduced-flash option.
- **Type**: Bungee (signage) for titles, numbers and shouts; Barlow Condensed for everything you have to read.
- **The sky is the clock**: golden hour at full stocks, dusk mid-match, night on last stocks.

## Phones are a first-class target
- Touch layout: floating stick under the left thumb; Attack, Special, Jump, Shield, Grab on the right. **Swipe from Attack for an
  aimed heavy** (hold to charge), **swipe from Special to aim it**. No action may need three fingers.
- Everything must work at 667x375 landscape with safe areas: HUD on top (thumbs cover the bottom corners), tap targets 44 px or more.
- If frames run long, `game.ts` lowers the render scale. It never slows the simulation.
- Assets are inlined or same-origin. Nothing may be fetched from another host at runtime.

## Working agreements
- After a visual change, run `npm run shots` and look. After a sim or data change, run `npm test` and `npm run balance`.
- Balance target: every pairing between 40/60 and 60/40 in CPU mirrors-of-skill, KOs usually between 80% and 150%.
- Keep runtime dependencies at zero (fonts aside).
