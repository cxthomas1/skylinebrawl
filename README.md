# Skyline Brawl

A comic-book platform fighter for your browser. The skyline of Port Meridian is being auctioned off, tower by tower.
Two heroes object. Hit your rival to raise their percent, then knock them off the roof.

- 2 to 4 fighters, any mix of people and computer players on one device, or training
- Keyboard, gamepad or touch screen. A gamepad also works on a phone
- Four fighters: a lighthouse keeper who builds walls of light, a diver with an anchor on a chain, a clockmaker who
  rewinds herself, and an auctioneer who buys your moves

## Play

You need [Node](https://nodejs.org) 22.12 or newer.

```
npm start
```

It installs what it needs, starts the game and opens your browser. It also prints a second address: open that one on a
phone on the same Wi-Fi to play with touch controls.

To put it online for other people, see [docs/DEPLOY.md](docs/DEPLOY.md).

On the main menu, **Quick Fight** starts at once against the computer. **Versus** lets you choose fighters, seats and rules.
A second player joins by pressing a button on another gamepad or on the other half of the keyboard. This works on a phone
too, with a connected gamepad or keyboard. Everyone plays on the same screen: there is no online play.

The computer starts at level 1 of 9. After a match against it, the results offer the next level up or down.

## Controls

| Action | Player 1 keys | Player 2 keys | Gamepad (Xbox names) | Touch |
|---|---|---|---|---|
| Move | W A S D | Arrow keys | Left stick or d-pad | Left thumb, anywhere on the left side |
| Jump | Space or W | Right Shift or Up | X or Y | Jump |
| Attack | J or F | , | A | Tap Attack |
| Special | K or G | . | B | Tap Special, or swipe from it to aim |
| Heavy (hold to charge) | L or H | / | LB, or right stick to aim | Swipe from Attack |
| Shield | Left Shift or E | M | LT or RT | Shield |
| Grab | U or R | N | RB | Grab |
| Ultimate | I or T | B | Click the right stick | Ultimate, when it lights up |
| Taunt | C | V | Select (View, Share) | Tap your own % |
| Walk | Q | Num + | Tilt the stick a little | Push the stick a little |
| Pause | Esc | Esc | Start | Pause button |

Player 2 can also use the number pad: 0 jump, 1 attack, 2 special, 3 heavy, 4 shield, 5 grab, 6 ultimate, minus taunt.
Keyboard keys can be changed in Options.

**The basics**

- Attack and Special change with the direction you hold.
- Tap Jump for a short hop, hold it for a full jump. Jump again in the air.
- **Special up brings you home.** Jump in the air first, then hold up and press Special. An air dodge aimed with a
  direction does not: off the roof it leaves you helpless until you land.
- Shield plus a direction dodges. Grabs beat shields.
- Down throw starts combos: grab, press down, then hit them on the way up.
- Heavies finish. Save them for when the other percent is high.
- A taunt you see through to the end pays a little ultimate meter. Anyone can hit you while you do it.

**The four**

- **Fresnel**: her beam is strong only through her own pane of light, and three shots use the pane up. Break it or jump it.
- **Ballast**: huge reach, slow. Let him swing, then step in.
- **Tourbillon**: her ghost shows where Rewind will put her. Wait one step away from it, then swing.
- **Gavel**: buys your last special and hits a quarter harder with it. You are paid in ultimate meter. Grab him through his raised paddle.

## Commands

| Command | What it does |
|---|---|
| `npm start` | Play. Add `-- --no-open` to skip opening a browser, `-- --port 5180` to change the port. |
| `npm run dev` | Development server only |
| `npm run build` | Type check, then build the site into `dist/` |
| `npm run preview` | Serve the built site at http://localhost:4173 |
| `npm run build:single` | Also make `dist/skyline-brawl.html`, one file that needs no server |
| `npm run deploy` | Build and publish to your Cloudflare account |
| `npm test` | Tests |
| `npm run balance` | Computer against computer, every pairing, with win rates |
| `npm run shots` | Screenshots of the real game into `.shots/` |

## Change the balance

Every number lives in `src/data/`. No code needed.

- `fighters/*.json`: weight, speed, jumps and every move
- `global.json`: knockback, shields, dodges, ledges
- `stages/*.json`: platforms and the edges of the arena

Run `npm run dev`, open Training and edit a file. The change shows up in the running match. In a move's `hits`:

| Field | Meaning |
|---|---|
| `from`, `to` | Frames the hit is active (60 frames is one second) |
| `x`, `y`, `r` | Where the hit is and how big. `y` is negative upward. |
| `dmg` | Percent added |
| `angle` | 0 forward, 90 up, 270 down |
| `kb` | Launch speed at 0% |
| `kbg` | How much launch speed each 100% adds |

Then run `npm test` and `npm run balance`. The design and its reasons are in [CLAUDE.md](CLAUDE.md).
