# How platform fighters work, and what we took from it

This is the reasoning behind the numbers in `src/data/global.json`. Facts marked with a link were read at the source.
Lines marked *(judgement)* are our own design calls, not findings. Genre games are studied for mechanics only: no names,
characters, art, music or stages come from them.

Scale used to convert: genre fighters are roughly 14–15 units tall, ours are about 120, so **1 genre unit ≈ 8.2 of ours**.

## Knockback

| Finding | Ours |
|---|---|
| Launch speed = knockback × 0.03, then loses 0.051 per frame until gone ([Knockback][kb]). Fast start, soft finish. | `drag` 0.42 px/frame² (0.051 × 8.2). |
| Hitstun = 0.4 frames per unit of knockback in most entries; the older 0.533 made matches revolve around long combos ([Hitstun][hs]). 0.4 converts to 1.63 frames per px/frame. | `stunPerLaunch` 1.6. |
| Heavier targets fly less; base knockback matters early, growth matters late ([Knockback][kb]). | Same idea, simpler formula (below). |
| The newest entry plays the start of big launches up to 6× faster, then eases to normal ([Hitstun][hs]). KOs feel violent without changing how far you go. | `launch.rush` 0.4: a light version. That speed-up belongs to the 2018 game, and the owner's reference is the 2014 one. |
| Around 80 knockback the victim tumbles (sources disagree on whether exactly 80 counts). 80 × 0.03 × 8.2 ≈ 19.7. | `tumbleAt` 18, a little earlier, so knockdowns and techs matter more. |

**Better idea than copying the formula.** The genre formula multiplies damage, percent, weight, growth and base together, so nobody
can predict what changing one number does. Ours is `launch = (kb + kbg × percent/100) × 200/(100 + weight)`: `kb` is the launch
speed at 0%, `kbg` is what 100% adds. KO distance is `launch² / (2 × drag)`. Tuning becomes arithmetic instead of guesswork.

## Survival: DI and SDI

- Holding perpendicular to the launch bends it by up to about 18° ([DI][di]). Ours: `diMax` 17.
- Moving the stick during hitstop shifts the victim slightly, an escape from multi-hits ([Hitlag][hl]). Ours: 13 px per flick, 4 flicks.
- *(judgement)* We skip launch-speed influence. Angle is something a player can see and learn; a hidden speed change is not.

## Movement

- Jumpsquat is 4 to 5 frames and universal in the Rivals games; letting go before it ends gives a short hop (search extracts of the
  [Rivals][mz] and [Rivals II][dd] wikis). Ours: 4 for everyone, so short-hop timing transfers between fighters.
- Reversing during the initial dash restarts it, which is what creates dash-dancing. Attack in the first frames of a dash gives a
  tilt, later gives a dash attack, so keyboard players can tilt without an analog walk *(judgement)*.
- Directional air dodge into the ground keeps its momentum. We keep the resulting slide as a real movement option.
- Holding down passes through platforms; a fresh tap while falling fast-falls.
- *(judgement)* 5 ticks of coyote time and a small lip-snap at roof corners. The genre rarely has them, but dropping a jump because
  you were 60 ms late is never interesting.

### Tuned to the owner's reference (2014 handheld), final patched version

Converted at 1 unit = 8.2 px. Sources: [Walk][wk], [Dash][ds], [Air speed][as], [Gravity][gr], [Falling speed][fs], [Jump][jp].

| | Reference, middle / heavy / light | Ours: Gavel / Ballast / Tourbillon |
|---|---|---|
| Run | 13.1 / 14.7 / 16.5 | 12.6 / 12.8 / 15.8 |
| Air speed | 9.4 / 8.2 / 9.0 | 9.0 / 7.2 / 9.6 |
| Gravity | 0.71 / 0.90 / 1.23 | 0.72 / 0.80 / 0.95 |
| Fall, fast fall | 12.3, 19.7 / 11.4, 18.2 / 14.4, 23.0 | 12.3, 19.6 / 12, 19 / 13.6, 21.8 |
| Full hop, short hop | 298, 144 / 271, 129 / 320, 154 | 262, 126 / 240, 116 / 285, 134 |

We sit at roughly 80 to 107% of the reference so a thumb on glass can still place a fighter. Kept as ours on purpose: directional air
dodge (the reference has only the neutral one, which we also have), wall jump and coyote time for everyone, short landing lag, a wider
tech window, 4-frame jumpsquat, and a meter for ultimates instead of a chase item (Gavel's price needs a meter).

The scale rests on fighter height; no page we could read gives that game's stage coordinates, so every converted length could be off
by the same few percent. The video the owner linked could not be opened from here (sign-in check), so nothing is measured from footage.

## No eaten inputs

- Recent entries accept inputs 9 to 10 frames before the current action ends ([Buffer][bf]). Ours: 10, and we store the stick direction
  at the moment of the press, so "up + special" still comes out as the up special if you let go of up before it fires.

## Ledges and recovery

- Regrabbing a ledge without landing or being hit gives no invulnerability, and grabbing an occupied ledge bumps the other player off
  ([Edge][ed]). Together these kill ledge stalling and ledge hogging. We use both, plus a cap of 5 grabs per airtime.
- Healthy grabs give around 63 frames of safety in recent games ([Edge][ed]). Ours: 56 at 0%, less as you
  get hurt, more after a long trip, never below 26 or above 70.
- The Rivals team nerfed recoveries that were "overly safe", and disliked a character using every resource "just to walljump … onto stage
  without committing" ([patch notes][rv]). Ours: every recovery ends in special fall, one wall jump per airtime.

## Shields

- A held shield lasts about 5.6 s in the newest entry ([Shield][sh]). Ours: 6.4 s if untouched.
- Blocking just as the shield rises, or within a 5-frame window depending on the game, costs nothing and lets you act immediately
  ([Shield][sh]). Ours: first 4 frames after a fresh press, and the attacker is held in place slightly longer.

## Impact and game feel

- Hitstop freezes both sides, scales with damage and is capped (30 frames in the genre) ([Hitlag][hl]); it has grown over the series.
  Ours: 4.4 + 0.52 × damage, capped at 19. Long enough to read, short enough not to stutter in a two-player match.
- Studies and practitioners agree feedback should make an outcome readable, and that too much of it hides the game (search extracts,
  [impact feel study][im]). So: effects last 2–3 frames, shake is proportional to launch and can be turned off, and small hits stay small.
- *(judgement)* The victim shakes, the attacker holds dead still. The eye goes to who got hurt.

## Browser specifics

- Gamepads have to be polled: read `navigator.getGamepads()` every frame rather than holding on to an old object ([MDN][gp]). We poll
  immediately before the sim ticks, so a press is never a frame late.
- Fixed 60 Hz ticks, integers and seeded randomness only, all state in plain data. That gives repeatable tests now and leaves the door
  open for rollback netcode, which needs exactly this: cheap save, load and re-simulate.

## Gaps

`dragdown.wiki` and `mizuumi.wiki` were only seen through search extracts, and the impact-feel study was not read in full.

[kb]: https://www.ssbwiki.com/Knockback
[hs]: https://www.ssbwiki.com/Hitstun
[hl]: https://www.ssbwiki.com/Hitlag
[di]: https://www.ssbwiki.com/Directional_influence
[ed]: https://www.ssbwiki.com/Edge
[sh]: https://www.ssbwiki.com/Shield
[bf]: https://www.ssbwiki.com/Buffer
[rv]: https://rivalsofaether.com/category/news/patch-notes/
[mz]: https://mizuumi.wiki/w/Rivals_of_Aether/System
[dd]: https://dragdown.wiki/wiki/RoA2/Movement
[wk]: https://www.ssbwiki.com/Walk
[ds]: https://www.ssbwiki.com/Dash
[as]: https://www.ssbwiki.com/Air_speed
[gr]: https://www.ssbwiki.com/Gravity
[fs]: https://www.ssbwiki.com/Falling_speed
[jp]: https://www.ssbwiki.com/Jump
[im]: https://arxiv.org/pdf/2011.09201
[gp]: https://developer.mozilla.org/en-US/docs/Web/API/Gamepad_API/Using_the_Gamepad_API
