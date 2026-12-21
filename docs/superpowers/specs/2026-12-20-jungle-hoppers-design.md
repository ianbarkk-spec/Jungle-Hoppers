# Jungle Hoppers — Design

Date: 2026-12-20

## Intent

A 3D, third-person, cartoon-style action platformer for iPhone and iPad. A grown-up
called Hopper is lost in a scary jungle ruled by tigers and fights up through 22
levels, each ending in a giant tiger boss, with a trained shepherd dog at their
side. Up to 4 people play together, each on their own device. Human movement
comes from real, openly licensed motion capture.

The owner wants a game they can actually play with friends on their phones soon,
and put in the App Store later.

## Goals

- Playable in iOS Safari from a link, installable with "Add to Home Screen".
- 1–4 player co-op, each player on their own iPhone or iPad, joined by room code.
- 22 levels, about 10 minutes each, medium difficulty, each ending in a boss.
- Human characters animated from real motion capture.
- Touch-screen controls only.
- Progress is saved on the device.

## Non-goals (for now)

- App Store build. Planned later by wrapping the same web game; nothing in this
  design should block that, but nothing is built for it yet.
- Keyboard, mouse and gamepad support beyond what is needed for testing.
- Player-versus-player modes.
- Accounts, cloud saves, leaderboards.

## Audience

Builder's call, not confirmed: players may include children of about 7 and up
alongside adults. Scary means spooky and tense, never gory, and medium
difficulty is tuned so a 7-year-old with a helper can finish a level.

## Anti-goals

- Real Nazi symbols, slogans or salutes (see Villain).
- An imitation of a real actor's voice (see Audio).
- Gore. Scary means dark, tense and startling; beaten enemies pop into a puff of small pieces.
- Any art, music, characters or level layouts copied from an existing game.

## Approaches considered

1. **Web game (chosen first step).** Runs in Safari, installs to the home
   screen, friends join with a room code. Can be built and tested entirely from
   a Linux machine and played the same day. Not in the App Store.
2. **Native App Store app.** Most official, but needs a Mac, a paid Apple
   developer account and review, and cannot be built or tested in the
   environment this project is being developed in.
3. **Web game now, App Store later (chosen).** Build approach 1; later wrap the
   same web build as an app. Picked by the owner: playable now, App Store kept
   open.

## What the owner decided

- 3D, camera behind the player, cartoon look (changed on 2026-12-21 from the first choice of blocky toys, after
  the 8-year-old play-tester said it looked like Minecraft or Roblox), some areas bright and some dark.
- Hopper is a grown-up, has no other name, wears a furry coat, and the player
  picks how Hopper looks.
- Companion: a highly trained shepherd dog.
- Story: Hopper is lost in the jungle. Tigers are the bad guys. Tone is scary.
- Moves: run, hop (hold for higher), swing, climb, swim, slide; full fighting
  with fists, feet and weapons. New moves are earned along the way.
- Enemies are scary animals. 5 hearts. Medium difficulty.
- Levels have a main path plus areas to explore and secret spots; about 10
  minutes each. Places include swamp, treetops, caves, temple, volcano and a
  coral reef, among others.
- Every boss is a giant tiger. The final boss is the story's villain, a Hitler
  tiger, with Nazi tiger minions.
- Pickups buy weapons and other useful things.
- Hopper talks, in a deep, gravelly voice.
- Music is original.
- iPhone and iPad, touch screen, up to 4 players each on their own device.
- The game saves. On winning: Start Over or Main Menu.
- Web game now, App Store later.

## Changes asked for by the owner on 2026-12-21, after playing Level 1

- Level 1 took two players about 2 minutes. Levels must be much longer: tiger traps (barriers that open only
  when every wave of enemies in them is beaten) now gate the path, and bosses get half again as much health
  per extra player.
- The hop is instant on press, higher the longer the button is held, with a little forgiveness either side of
  an edge or a landing, and cartoon squash and stretch.
- The game is now also a third-person shooter. Players and the tiger army carry wooden blasters that fire
  wood pellets (toy-like versions of Second World War rifles, never real guns). Pellets are visible and can
  be dodged; the player's aim snaps to an enemy that is roughly ahead. Punching, kicking and the stick remain.
- The tiger army is the centre of the story from Level 1 on, not from Level 8: uniformed tiger soldiers under
  the Tiger Tyrant, called Clawdolf in the game, fight the players in battles styled on that war (trenches,
  bunkers, watchtowers, supply dumps). The story is plainly good against evil and should be moving.
- Unchanged anti-goals: an invented claw emblem instead of real Nazi symbols, slogans or salutes; no gore;
  nothing copied from an existing game.

## Builder's calls (not yet confirmed by the owner unless noted)

### Technology

- **Three.js** (MIT) for rendering, **Vite** for the build, plain TypeScript, no
  game engine. Output is a static site.
- **Hosting:** GitHub Pages from this repository, which is already public, so
  the code and the game are visible to anyone with the link. Turning Pages on
  is done with the owner's go-ahead at the end of build step 1. It is a static
  site, so any static host works.
- **Installable:** web app manifest and a service worker so it launches full
  screen from the home screen and works after first load.
- **Multiplayer:** peer-to-peer over WebRTC data channels using **PeerJS** (MIT)
  and its free public connection broker. The player who creates the room is the
  host and owns the truth about enemies, the boss, pickups and level state.
  Other players send their own inputs and positions. Room code is 4 letters.
  If the host leaves, the session ends and everyone keeps their own saved
  progress. Risk: the free broker can be unavailable; fallback is a small relay
  server, which would need hosting.
- **Performance target:** 30 fps or better on an iPhone from the last five
  years with 4 players. Blocky geometry, instanced meshes, baked-style lighting
  with one shadow light, fog to limit draw distance.

### Characters and motion capture

- All characters are built in code from smooth rounded shapes (balls, capsules,
  cones) attached rigidly to each bone, with big heads and eyes, banded cartoon
  shading and a dark outline. No skinned meshes, so motion capture applies
  directly. Scenery is rounded too: round trunks, puffy leaf clumps, soft-edged
  ground and rock, grass tufts and flowers; never a visible block grid.
- **Motion capture source:** the CMU Graphics Lab Motion Capture Database in the
  BVH conversion by Bruce Hahne (2,548 clips), free for any use. Confirmed
  available. A build script picks clips, trims them, makes loops seamless,
  reduces frame rate and writes compact animation files that ship with the game.
- Clips confirmed to exist: walk, run, jump, climb, ladder climb, hang and
  swing, swimming, punch, boxing, kicks, swordplay, throw, duck, roll, crawl,
  fall.
- No capture exists for sliding; that pose is made by hand.
- **Upright tiger soldiers** (the minions) use the human skeleton and human
  capture: marching, boxing, weapon swings.
- **Four-legged animals** (the dog, wild tigers, bosses, other jungle animals)
  have no open capture data. Their movement is made in code: leg cycles, body
  bounce, pounce arcs.
- Player appearance: pick skin tone, hair, coat colour and one of a few body
  shapes. The furry coat is always worn and gains a tiger-stripe trophy patch
  per boss beaten.

### Controls (touch)

- Left thumb: virtual stick to move.
- Right thumb drag on empty screen: turn the camera.
- Right-side buttons: Hop (hold to charge), Attack (tap for combo, hold for
  heavy), Slide/Dodge, Grab (vines, ledges, pickups), Dog (context command).
- Swimming, climbing and swinging reuse the same stick and buttons.

### Health, failure, saving

- 5 hearts. Losing all sends the player back to the last checkpoint.
- In co-op a downed player can be revived by a teammate or by their dog; if
  everyone is down, the group restarts from the checkpoint.
- Boss fights have a checkpoint at the door.
- Save is on the device: levels unlocked, glow-bugs, weapons, moves, dog tricks,
  appearance, secrets found. Each player keeps their own save; in co-op, the
  host's unlocked levels decide which levels can be played.

### Co-op rules

- A guest who joins a level beyond their own save borrows every move that
  level needs for the session, so no level has to be passable without its
  moves.
- Glow-bugs and relics are shared: when anyone picks one up, every player in
  the room gets it in their own save.
- Everyone present when a boss falls keeps its move and stripe trophy, and the
  next level unlocks in their own save.
- A player can join or rejoin a level in progress with the room code; the host
  sends them the current state. Guests who drop out (phone locked, call, app
  switch) rejoin the same way.
- If the host's device is interrupted, the game pauses for everyone for up to
  60 seconds and resumes if the host returns; otherwise the session ends and
  progress up to the last checkpoint is kept in each save.
- Decided by the owner: friends play in the same room on the same Wi-Fi.
  The free broker alone is enough; no relay (TURN) service is set up. Devices
  still need internet access to reach the broker when joining. Play from
  different places is not supported for now.

### The dog

- Each player has their own shepherd. It follows, attacks what the player
  attacks, and has tricks bought or earned: fetch (bring a far pickup), dig
  (uncover secrets), bite and hold (pin an enemy), track (point to the nearest
  secret), revive (drag a downed player to safety).
- The dog cannot die; when hurt it retreats and returns after a short rest.

### Economy and rewards

- **Glow-bugs** are money, found along the path and in larger amounts in
  secrets.
- **Camp** between levels is the shop: weapons (stick, boomerang, slingshot,
  spear, machete, torch), heart refills, dog tricks.
- **Each boss gives:** one new move, a stripe trophy for the coat, and the key
  to the next level.
- **Each level hides 3 relics.** Finding all 66 unlocks a different final scene.

### Villain

- The final boss is a tiger dictator drawn as an obvious Hitler parody
  (moustache marking, side-swept fur, shouting speeches), leading uniformed
  tiger soldiers who march upright. They are unmistakably the villains.
- They wear an invented claw emblem. No swastikas, SS runes, real slogans or
  salutes, so the game is not blocked by app stores or by law in some countries.
- The soldiers first appear around level 8 and become the main enemy in the
  last third of the game.

### Audio

- Music is composed for the game and generated in code (drums, low flutes,
  drones) with layers that build when enemies are close. One theme per biome
  plus a boss theme and a final-boss theme.
- Sound effects are synthesised in code.
- Hopper's voice: short spoken lines in an original deep, slow, gravelly voice,
  with subtitles. Produced with open-source speech synthesis lowered and
  roughened. Risk: synthetic speech may sound robotic; if it does not sound
  good, fall back to growled non-word sounds plus subtitles.

### Levels

Levels are described as data (pieces, enemies, pickups, checkpoints, secrets)
and built at load time, so adding a level does not mean new engine code. Each
level teaches or leans on one move and its boss tests that move.

| # | Place | Boss (giant tiger) | Move earned |
|---|---|---|---|
| 1 | Jungle edge, where Hopper wakes up lost | Old Scar, a one-eyed tiger | Long leap (running hop that clears wide gaps) |
| 2 | Mangrove swamp | Mud tiger that hides under the water | Swim dash |
| 3 | Bamboo thicket | Twin tigers that attack from both sides | Slide kick |
| 4 | Vine canopy | Leaping tiger fought while swinging | Swing launch |
| 5 | River rapids | Tiger on a raft of logs | Dive |
| 6 | Waterfall caves | Pale blind cave tiger that hunts by sound | Wall climb |
| 7 | Mushroom hollow | Spore tiger that makes fake copies of itself | Ground pound |
| 8 | First tiger army outpost | Drill-sergeant tiger and his squad | Block and parry |
| 9 | Night jungle | Black tiger seen only by its eyes | Torch throw |
| 10 | Ruined temple | Stone tiger idol that comes alive | Double hop |
| 11 | Carnivorous garden | Tiger wrapped in biting plants | Spin attack |
| 12 | Coral reef | Tiger-shark, striped and finned | Fast swim |
| 13 | Sunken shipwreck | Armoured diver tiger | Underwater strike |
| 14 | Cliff villages and rope bridges | Tiger archer captain | Zip-line |
| 15 | Storm treetops | Lightning-struck tiger | Glide with coat |
| 16 | Tar pits and bone yard | Sabre-tooth tiger | Heavy throw |
| 17 | Tiger army rail yard | Tiger on an armoured train | Grapple with dog |
| 18 | Frozen mountain pass | Snow tiger | Ice slide |
| 19 | Volcano rim | Lava tiger | Fire-proof dash |
| 20 | Tiger army fortress walls | Tank-commander tiger | Counter-attack |
| 21 | Fortress dungeons | The dictator's two bodyguards | Team finisher |
| 22 | The dictator's hall | The tiger dictator, three stages | — |

Ordinary enemies are scary animals fitting each place (snakes, spiders, bats,
crocodiles, piranhas, wild boar, eels, vultures, wild tigers) and, from level 8,
tiger soldiers.

### Ending

Beating level 22 plays a short ending and shows Start Over or Main Menu.
Start Over begins the story again from level 1 and keeps appearance, relics
found and stripe trophies; moves, weapons and glow-bugs reset.

### Save durability

Safari and the home-screen app keep separate storage on iOS, and Safari can
clear storage for sites left unused. The first screen therefore asks the player
to add the game to the home screen before starting. A save code that can be
copied out and typed back in is added in build step 2.

## Build order

This is several projects done in sequence. Each ends in something playable.

1. **Level 1, complete.** Movement on touch controls, motion-capture pipeline
   and Hopper's core animations, camera, combat, the dog, ordinary enemies,
   Old Scar boss, hearts and checkpoints, glow-bugs, saving, sound and music for
   the first biome, room-code co-op for up to 4, home-screen install.
   From the start Hopper can run, hop (hold for higher), climb, swing, swim,
   slide, punch and kick. One weapon, a stick, is found inside the level. The
   dog follows and attacks, with no extra tricks yet. Glow-bugs are collected
   and banked; there is nothing to spend them on until step 2.
   The owner plays it on real devices and gives feedback before anything else.
2. **Camp, shop, moves and levels 2–4.**
3. **Levels 5–9**, including the first tiger soldiers.
4. **Levels 10–15**, including swimming-heavy reef and shipwreck.
5. **Levels 16–21.**
6. **Level 22, endings, relic ending, polish and balance.**
7. **Later, separately:** App Store wrap.

## Testing

- Game rules (health, combat, economy, save, host and guest message handling)
  have automated tests.
- A headless browser test loads the game with touch emulation, plays the start
  of level 1, and runs a two-client co-op session.
- Real iPhone and iPad behaviour (feel of the controls, frame rate, audio
  starting, home-screen install, joining over mobile data versus Wi-Fi) can
  only be checked by the owner on real devices; step 1 ends with that check.

## Left to the builder

- Exact clip choices from the capture library and how they are blended.
- Level layouts, enemy placement and numbers, boss attack patterns.
- Weapon stats, prices, glow-bug amounts.
- Network message format and update rates.
- File and module layout.
