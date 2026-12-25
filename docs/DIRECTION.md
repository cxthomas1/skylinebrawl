# Direction: plays and reads like handheld Smash, looks like ours

The owner's reference is *Super Smash Bros. for Nintendo 3DS* (2014) and its director's UI work. We take the **conventions, feel
and clarity**. We do not take characters, names, logos, icons, artwork, music, sound, stages or exact screen layouts.

## Where the line is
| We take | We never take | Our version |
|---|---|---|
| Menu of big tiles, each its own shape, colour and icon, sized by importance | Their tile arrangement, their logo, their icons | Tiles cut like **Port Meridian rooftops** and auction lots |
| A token that marks each player's pick | The white-glove hand, round chips | A **bidding paddle** with P1 to P4 on it. Picking = the paddle slams down |
| A banner across the screen when everyone has picked | "Ready to fight" wording and artwork | **"BIDDING OPEN"** ribbon |
| Percent damage, stock icons, shield bubble, ledge rules, smash-style charge attacks | Names: Smash, Final Smash, Smash Ball, Omega, Amiibo | Heavies, Ultimates, Lots |
| Countdown, end call, sudden death, results by rank | Announcer lines, victory fanfares | "Going once, going twice, BRAWL!", **SOLD!**, **FINAL BID** (sudden death) |
| Dark outline around fighters with a thickness option | Character designs | Ink-and-gel cel shading, 2D |

## UI principles (apply to every screen)
1. **Size is importance.** The thing most people want is by far the largest and is already selected.
2. **You can use it without reading.** Every tile differs in shape, colour *and* icon. Colour means the same thing everywhere.
3. **One press to anything common.** A match is at most three presses from the title. Rules are on the select screen, not in a submenu.
4. **Nothing waits.** Input works from the first frame of a transition. Transitions 120-180 ms, never blocking.
5. **Everything answers.** Move, confirm, back and refuse each have a sound and a visible reaction within one frame.
6. **Thick, plain, high contrast.** White label with thick ink edge on a flat colour. One short helper line at the bottom for the selected item.
7. **No walls of text.** Move lists and bios are one press away, never on the select screen by default.
8. **Same thing by touch.** Every tile is its own button; no separate mobile menu.

## Colour code
BRAWL ember red `#e8412f` · QUICK FIGHT lamp gold `#ffc233` · TRAINING harbour blue `#2f6fd6` · HOW TO PLAY mint `#35c08a` ·
OPTIONS slate `#6b6780`. Players: P1 red `#ff4d4d`, P2 blue `#3d8bff`, P3 yellow `#ffc21f`, P4 green `#35c25a`, CPU grey `#8d8a9c`.
Menus sit on **warm white paper** `#fff8ea` with a huge, very faint skyline and slow diagonal stripes, so the tiles are the picture.

## Screens
**Title**: logo, one live match behind, "Press anything" / "Tap to start".

**Main menu** (tiles interlock with thin gaps, thick ink borders, white inner flash on focus):
- **BRAWL**, about 45% of the width and 75% of the height: a stepped art-deco tower block leaning right; icon = crossed paddle and anchor.
- **QUICK FIGHT**, a round lamp: one press starts a match against a random CPU at your last level with your last fighter.
- **TRAINING**, a wide slab with one swept end; icon = sandbag on a hook.
- **HOW TO PLAY**, a tall ticket with a notched edge; icon = open book.
- **OPTIONS**, a small tag; icon = valve wheel.

**Fighter select**: rules bar on top (Back · `STOCK 3` / `TIME 2:00` · stage). Fighter tiles in the middle, big portraits edge to edge on
their owner colours. **Four player panels** along the bottom: header shows P1 / CPU Lv.5 / — and cycles when pressed; the panel fills with
the chosen fighter's portrait, name and colour. Any mix of people and CPUs, 2 to 4 fighters. When all are picked, the BIDDING OPEN ribbon
sweeps across: confirm again to start. Pressing colour changes palette live. Move list is one button away.

**Versus card**: up to four tall colour panels with portraits and names and the stage name, about 1.4 s, any press skips it.

**HUD**: percent is the hero. Digits big with a thick edge, white → yellow → orange → red → deep crimson, shake on hit. Under it a small
portrait, name and stock icons (each fighter's own head). Two to four cards, evenly spaced: bottom on desktop, top on phones.
Timer top right on desktop, top centre on phones.

**Pause**: the fight stays visible; free camera pan and zoom; Resume is the big tile.

**Results**: the winner strikes a pose in a full-height panel with a huge name; everyone else gets a rank column (2nd, 3rd, 4th). One page of
numbers, one more press for details. **Rematch** is preselected.

**Options**: includes outline thickness (Thick / Thin / Off).

## Checked facts about the reference (sources in docs/RESEARCH.md)
- CPU levels run **1 to 9**, usual default 3; the level sits where a person's name would be and shifts from cool to hot colours. We do the same.
- Time matches default to 2:00. Stock defaults to 3.
- The opening count and the last five seconds are huge numerals at **top centre**, each bigger than the last at the end.
- Damage colour is darkest at about 200% (ours: 150% crimson, 200% near-black crimson).
- Off-screen bubble: constant size with an arrow. Title screen runs demo fights behind the logo.
- The handheld shows damage on its lower screen and leaves the fight clear. We have one screen, so cards stay small and see-through where fighters pass.
- Fighters lost off the top sometimes fly into the distance or hit the "glass". Ours: a far twinkle over the skyline, or a splat on the lens.
- Finishers there come from a chase item. Ours come from a meter because Gavel's price needs one. This is a knowing difference.
- Directional air dodge, wall jumps for all and short landing lag are ours, kept because they suit touch screens.

## Rules for four fighters
Nothing may assume two players: HUD cards, results columns, camera framing, markers, CPU targeting, music intensity.

## Text that must fit (Bungee is wide)
TOURBILLON is about 7.1 em. Fit names to their box: about 49 px at most on a phone results panel, 19-20 px in a four-player panel.
