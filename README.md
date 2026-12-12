# Blockbound

### Team Name
- NotYet

### Track Number & Name
- Track I: Remix the Classic

### Problem Statement Name
- Mario x Minecraft

### Idea
- Blockbound is a 2D run-and-jump platformer where the classic enemies are replaced by blocky sandbox creatures, each with its own behaviour: the Zombie chases you, the Keg creeps close and explodes, and the Skeleton keeps its distance and shoots arrows. Each one needs a different answer, so the player has to think, not just jump.
- The sandbox side is built into the platforming: you can mine blocks, build walls and bridges, craft TNT and fire arrows from what mobs drop, and use all of it to get past enemies and obstacles on the way to the flag.
- Three levels (the last ends in a three-phase boss), weather that changes as you play, a wardrobe of outfits bought with coins, an in-game guide to every mob and power-up, and keyboard, gamepad and touch controls. All art, sound and music are original and made in code.

### How to Run

**Play online**
- https://blockbound-beryl.vercel.app/ (nothing to install; works in any modern browser)

To run it on your own computer instead:

**Prerequisites**
- [Node.js](https://nodejs.org/) 22.12 or newer (built and tested on Node 24), which includes npm.
- Git.
- Any modern browser (Chrome, Edge, Firefox or Safari).

**Installation**

```bash
git clone https://github.com/tanmaykapoor5/Mario-X-MineCraft.git
```

```bash
cd Mario-X-MineCraft-
```

```bash
npm install
```

**Run the game locally**

```bash
npm run dev
```

Then open http://localhost:5173 in your browser. Press Space on the title screen to start; press 1, 2 or 3 first to choose a level, G for the guide and O for the wardrobe.

**Other commands**

| Command | What it does |
|---|---|
| `npm test` | Run the 249 automated tests (no browser needed; needs Node 22.18 or newer) |
| `npm run build` | Type-check and build a static copy into `dist/` |
| `npm run preview` | Serve the built copy at http://localhost:4173 |

---

## The game at a glance

A 2D platformer where you run, jump across platforms and avoid obstacles to reach a flag, past three mobs that each behave differently. `tests/core.test.ts` checks each of these.

| Feature | In the game |
|---|---|
| Run and jump across platforms | Classic run-and-jump physics with variable jump height, moving platforms, one-way ledges |
| Avoid obstacles | Pits, spikes, lava, a countdown clock |
| Reach the flag at the end of the level | A flag ends each of the three levels; the hero then walks into the lodge beside it |
| A mob that approaches and explodes when close | The Keg: creeps up, lights a 1.5 s fuse, and blows a hole in the level |
| A mob that chases the player | The Zombie: hunts by sight, climbs steps, jumps gaps, pounds through crates |
| A mob that shoots arrows from a distance | The Skeleton: keeps its range and fires arcing arrows after a visible draw |
| Each enemy needs a different answer | Stomp or burn the Zombie; break the Keg's line of sight; block the Skeleton's arrows with a wall |
| The sandbox twist | Mine, build, craft, and set off TNT; mobs drop materials |

## A quick tour

1. **Title.** Press G: flip through the guide to see the three mobs and their demos. Esc.
2. **Level 1.** Space to start. Take the seed, stomp the Zombie, kick the beetle's shell, mine the soil gate, bridge the gap, let the Keg blow a hole, build a wall against the Skeleton's arrows, shoot the TNT.
3. **The ending.** Reach the flag and watch the walk into the lodge.
4. **The boss.** Back on the title press 3, then Space. Fight the Warden with the flame gun and the inferno gun.

## The first ninety seconds

Level 1 opens with a guided tour, so that someone with only a couple of minutes sees everything. In order, each with an on-screen tip: coins and a prize block, the flower, the chaser, mining a soil gate, building a bridge, the blaster, the exploder guarding a wall, the bolt, the archer on a ledge, then a tube down to a coin cave. A test checks that all of these sit in the opening stretch. To see the later levels or the boss straight away, press 1, 2 or 3 on the title screen to choose the level to start on. The game always starts on Level 1 unless you do.

## Controls

| Action | Keyboard / mouse | Gamepad |
|---|---|---|
| Move | Arrow keys or A / D | D-pad or left stick |
| Jump (hold for higher) | Space, Z or K | A |
| Run | Shift, X or J | X |
| Mine (hold) | E, or left click | RB / RT |
| Build | Q or V, or right click | LB / B |
| Throw a bomb | B | LT |
| Aim with keys | Up or Down while mining or building | D-pad or stick |
| Fire the flame gun, or swing the sword at a mob in reach | F or L | Y |
| Enter a tube | Down (on top of it), or walk into a side tube | Down |
| Drop through a plank | Down + Jump | Down + A |
| Retry from checkpoint (costs a life) | R | Select |
| Pause menu | Esc or P | Start |
| Controls panel (pauses) | H | |
| Sound on / off | M | |
| Choose a block | 1 to 5, or T for the next | Left stick click |
| Crafting menu | C | Right stick click |
| Debug readout | F3 or ` | |

With the mouse, point at any tile within reach. With the keys, the target is the tile ahead; hold Up for the first block overhead (keep holding to dig a shaft upward, as far as you can reach), or Down for the tile below. Down + Build on the ground extends the floor ahead (a bridge); in the air it builds under your feet (a pillar).

On a phone or tablet, on-screen buttons appear instead. The game pauses itself if the window loses focus.

For testing, add `?level=1`, `?level=2` or `?level=3` to the address to start on that level, or `?level=test` for the movement test yard.

## What it takes from each game

From the run-and-jump classic: a score for everything you do, a clock that runs down (with a bonus for time left at the flag), a shelled mob whose shell you kick along the ground, spikes and lava, and a hidden extra life in every level.

From the block-building classic: you keep what you mine and choose what to place from a hotbar, mobs drop materials, those materials are crafted into TNT and fire arrows, TNT is placed and set off with fire, and in Level 1 day turns to night and the mobs quicken.

## Rules worth knowing

- You keep what you mine: soil, stone, brick and crate each have a slot in the hotbar (up to 30 blocks in all). Keys 1 to 4 choose which to place, 5 chooses TNT, and T steps to the next slot. If the chosen slot is empty, the next block comes from one that is not.
- Ground, steel, tubes and prize blocks cannot be mined.
- A checkpoint saves the level as it is at that moment. Losing a life rewinds the level, your coins and your blocks to the last checkpoint.
- 100 coins give an extra life, once for each hundred. Grabbing the flag pole higher gives more bonus coins.
- A lodge stands past every flag. Once the flag is taken the hero walks to its door and goes in, and the level is complete. The lodge is scenery: nothing collides with it. If something the player built blocks the walk, the level still ends after a couple of seconds.
- Checkpoints only count going forward, and each pays its points once.
- Each level has a time limit, shown top right. The last minute sounds a warning; at zero you lose a life and the clock starts again. Time left at the flag is paid as points.
- Spikes hurt like a mob does. Lava ends the attempt at once, and takes mobs that wade in too. A lava pit can be bridged.
- You have three hearts. A hit costs one and knocks you back, with a moment of safety after. Losing the last heart costs a life.

## Digging for prizes: ore, the sword and bombs

Some blocks are **ore**: dark rock shot through with gold. Mine one (or blast it) and what was buried inside comes out. Ore itself is not a building block.

| Found in ore | What it is |
|---|---|
| Sword | Twelve swings (up to 24 held). With a mob within reach in front of you, Fire swings the sword instead of shooting: it cuts down any common mob in one stroke, cuts down a Keg before it can go off (it leaves its powder), and takes two points off the boss. With nothing in reach, Fire shoots as usual, and no swing is used up |
| Bombs | Three at a time (up to 9 held). B lobs one about six tiles. It bursts on the first wall or mob it meets, breaks soil, stone, brick and crates, beats the common mobs near it, and takes two points off the boss. It hurts the thrower only at very close range, so do not throw one at a wall you are standing against |
| Other things | Ore can hold any power-up. In the Underdeep some holds a flower or an inferno gun |

Level 1 has ore with a sword just before the soil gate, and ore with bombs just before the hill of stone. Swings and bombs held are shown beside the hotbar, and are given back up with a lost life, like everything else since the last checkpoint.

## The Underdeep and its treasure

On the ridge in Level 2, a second tube is a tunnel down to **the Underdeep**: a long, hard expedition under the whole level. It is a detour, not a short cut. The way out brings you back up beside the tunnel you went down.

Down there, in order: ore with a sword, the first Stalker, ore with bombs, a curtain of stone under steel, two lava pits and a lava lake crossed by a ferry and an island, a gallery of spikes with a Keg in it, solid rock with a soft seam to tunnel through, a den of two Stalkers and a Zombie, and the hoard behind a stone door. There is one checkpoint, after the lake, and another on the ridge where the way out surfaces.

**Treasure.** Five chests are down there. Four are buried in plain stone, where nothing shows; the fifth is the hoard. A **compass** under the clock shows how many have been found, an arrow to the nearest one left, and how many tiles away it is. Within two tiles it says DIG HERE. Two of the buried chests are in the rock overhead: hold Up and Mine to dig a shaft straight up, then jump for the chest. Each chest is worth 20 coins and 1,000 points, and finding all five pays 50 coins more. Those coins count toward extra lives and, once the level is cleared, toward the wardrobe. Treasure taken since the last checkpoint is given back up with a lost life.

Level 2's clock is eight minutes, to leave time for the trip.

## The wardrobe

Press O on the title screen (or tap the line in the top right corner) for the wardrobe, where coins buy a new appearance for the hero.

- **Coins.** The coins picked up in a level go to a bank when the level is cleared; the Level Clear screen says how many. Coins from a level that is not finished are not banked, so losing lives on purpose earns nothing. The bank is separate from the coin counter in play, which still earns extra lives.
- **Four things to change,** each with a free one to start: 6 outfits (the colours of the clothes), 7 hats (cap, miner helmet, straw hat, hood, bowler, wizard hat, crown), 4 armours (none, leather, iron plate, gold plate) and 7 looks (skin and hair). Prices run from 10 to 90 coins, 645 for everything; one play of all three levels holds about 180 coins, and the Underdeep's treasure adds 150 more, so the cheap things come after a level and the dearest after a full play or two. The title screen shows how many coins are waiting.
- **Trying on.** Up and Down choose a row, Left and Right step through it, and the hero on the left wears whatever is showing, bought or not. Space buys the item if it is not owned and puts it on. Esc goes back.
- **Kept between visits** in the browser (`localStorage`, key `blockbound-wardrobe`). A missing or damaged save gives a fresh wardrobe. If the browser's storage is blocked or full, the wardrobe is held in memory until the page is closed.
- **For show only.** Nothing bought changes the rules: armour does not protect.

The hero is drawn in code from a style (colours, hat shape, armour kind), so every pose, small and grown, wears the choice. The items, prices and the rules of buying are in `src/game/wardrobe.ts`, the page in `src/game/WardrobeScene.ts`, and the drawing in `makeHeroTextures` in `src/game/art.ts`.

## Weather

The sky changes while you play. Levels 1 and 2 each have a schedule of weather that plays in order and repeats; in Level 1 rain, a storm and snow all pass over within the first two minutes. Each spell builds up over four seconds and eases off again, except that rain runs straight into a storm with no lull, thickening and darkening as it goes. A note on screen and a label under the clock say what it is.

| Weather | What you see and hear | What it changes |
|---|---|---|
| Rain | Slanting rain, splashes on the ground, a darker sky, a steady hiss | A lit fuse burns half as long again |
| Thunderstorm | Heavy rain, a much darker sky, lightning with thunder a moment behind | The same as rain |
| Snow | Drifting flakes, snow settling on the ground and melting later, a low wind | Mobs move a fifth more slowly |

Every effect helps the player or is even-handed, so a level is never harder to finish because of the sky. There is no weather under a roof: caves and the Keep stay clear. Losing a life does not rewind the weather. The rules are in `src/sim/weather.ts` (the weather at any moment is worked out from the level clock alone), the drawing in `src/game/weatherFx.ts`, and the schedules are set with `b.weather([...])` in each level file.

Fog was tried and taken out, because it did not look good. Its rule (mobs seeing less far) is still in `src/sim/weather.ts`, but no level schedules it, and a test keeps it that way.

## The guide

Press G on the title screen (or tap the line in the top right corner) for the guide: one page for each of the 19 mobs, power-ups, weapons, drops and tools, with its name, what it does, how to deal with it, and a small looping demo. Left and Right turn the page, a tap on an icon in the strip jumps to it, and Esc or G goes back. The words live in `src/game/guide.ts` and the page and demos in `src/game/GuideScene.ts`. A test fails if a mob or pickup used in a level has no entry.

The guide gives the mobs their names: the chaser is the Zombie, the exploder the Keg, the archer the Skeleton, the beetle the Shellback, and the boss the Warden. Each enemy page also says in a word what it does (chaser, exploder, archer), so the three mobs can be told apart at a glance.

## Mobs

| Mob | What it does | Answers |
|---|---|---|
| Chaser (the Zombie) | Slow but never gives up: climbs steps and two-tile walls, jumps gaps, pounds through crates | Stomp it, burn it (two flame shots), outrun it, or wall it off behind steel |
| Exploder (the Keg) | Creeps up and lights a 1.5 s fuse, then blows a hole in soil, stone, brick and crates | Back off or break its line of sight (a placed block will do) and the fuse goes out. Stomping it lights a short fuse that cannot be put out |
| Archer (the Skeleton) | Keeps its distance and fires arcing arrows after a visible draw. Drops arrows | Blocks stop arrows. Stomp it, or shoot it |
| Beetle | Walks back and forth under a shell | Stomp it and it pulls into the shell. Touch the shell to kick it: it slides, bowls over every mob in its path, and rebounds off walls. Mind it on the way back |
| Stalker | The clever one. Keeps three to four and a half tiles off, jumps a shot coming at it, steps out from under a stomp, and lunges across the gap when you turn your back, or when it has watched you for about three seconds, after a crouch that warns of it. It never lunges at a player it cannot see. Three health | Make it commit. Turn away, then stomp or cut it down while it crouches, or while it sags with its blade down after the lunge. It climbs steps and walls two tiles high, so a single block will not hold it. A second shot straight after the first lands, because it cannot jump twice running. A sword or a bomb finishes it at once |

They affect each other: a blast kills nearby mobs and sets off other exploders, a stray arrow hurts whatever it hits, and hitting a block from below knocks out the mob standing on it. Stomping several mobs without landing earns bonus coins.

## The boss

The Warden waits in the hall at the end of Level 3. It has eight points of health and three phases. In the first it lobs bombs. In the second it calls in two chasers and adds a slam: it leaps, and the landing sends a low shock wave each way along the floor, which you jump. In the third it calls in more help and adds a charge. Every attack is shown first (an arm raised, a crouch, a stamp). Stomp the crystal on its head, or shoot it: a flame shot takes one point and an inferno shot two. It is safe from harm for a moment after each hit. A charge that ends in a wall leaves it dazed and safe to touch. Bombs break crates but not steel, and a wall between you and a blast protects you. Beating it opens the gate to the flag.

## Power-ups

| Power-up | Effect |
|---|---|
| Flower | Heals one heart, up to one extra gold heart |
| Bolt | Four seconds of invisibility: mobs lose track of you, fuses go out, and nothing a mob does can hurt you. Lava, pits and the clock still can |
| Seed | Makes you big: nearly two tiles tall, able to smash bricks with your head, and the next hit shrinks you instead of costing a heart |
| Inferno gun | Twelve shots (up to 24) of a bigger, faster flame that hits twice as hard and bursts, scorching anything close by. It is used before the flame gun while it has shots |

## Crafting and TNT

Press C for the crafting menu (the game waits while it is open).

| Make | From |
|---|---|
| TNT | 1 powder + 1 crate |
| Fire arrows x4 (shots for the inferno gun) | 3 arrows |
| Crate | 2 soil |

Powder is left behind when an exploder blows; arrows are dropped by archers. TNT is placed like any block (slot 5) and does nothing until fire touches it: a flame shot, an exploder's blast, a boss bomb or another TNT. It then flashes for most of a second and goes off like an exploder, and takes three points off the boss. Mine it before it blows and you get it back.

## The flame gun

You always carry it. It holds five shots and refills one every second or so; the meter beside the counters shows them. A shot beats an archer, takes two to beat a chaser, and lights an exploder's fuse. Shots stop at walls and blocks.

## How it is put together

- `src/sim/` is the game logic with no Phaser in it: constants, the tile grid, player movement, moving platforms, the camera, the level builder, and `world.ts`, which ties them together with the rules (coins, prizes, mining, building, tubes, checkpoints, lives, the flag). It runs at a fixed 60 steps per second, so play is identical on any screen refresh rate, and it can be tested from the command line.
- `src/game/` is the Phaser layer: art drawn in code (`art.ts`), sound and music synthesised with Web Audio (`audio.ts`), a pixel font, input and touch buttons, and three scenes (title, play, HUD). It draws the state between two simulation steps and snaps positions to whole screen pixels.
- `src/levels/` holds the levels, laid out in code; `index.ts` lists them in order.
- `src/sim/enemy.ts` holds the mob AI and `src/sim/body.ts` the walking-and-falling physics they share.
- `tests/` covers the movement rules (speeds, jump heights, coyote time, jump buffer, one-way platforms, corner correction, gap crossing) and the world rules (coins, prizes, mining, building, bridges, tubes, checkpoints, lives, the flag, moving platforms). It also covers the mobs and power-ups, and checks that every object in every level is validly placed. Three fuzz tests play random input in random terrain (one mining and building, one among mobs) and check that nothing ever ends up inside a wall.

Movement values are in `src/sim/constants.ts`, in pixels per frame on a 16 px tile grid.

## How it is tested

- `tests/playthrough.test.ts` has an automated player (`tests/bot.ts`) walk every level from start to flag, and out of each underground room, using only the real controls. It does this as the small hero and as the big one. Mobs are made to ignore it, so it proves the course can be finished, not that the fights can be won.
- `tests/regressions.test.ts` holds one test for each fault found in review, so none can return.
- Four fuzz tests play random input for thousands of frames and check that nothing ends up inside a wall and no count goes out of range.
- `tests/levels.test.ts` checks that every object in every level is placed somewhere valid.

Not covered by any test: how the game sounds, how it feels at full speed, a real gamepad, and a real phone.

## Test hook

In development (or with `?test` in the address of a built copy), `window.__game` lets a script drive the game: `state()`, `world()`, `run(frames, buttons)` and `teleport(tx, ty)`.
