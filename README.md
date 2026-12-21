# Jungle Hoppers

A 3D cartoon action platformer for iPhone and iPad. Hopper, a grown-up in a furry coat, is lost in a
tiger-ruled jungle with a trained shepherd dog. 1–4 players, each on their own device, in the same room.

This repository currently holds **Levels 1–4** of 22: Jungle Edge, The Mangrove Front, The Bamboo Road and The Canopy Outpost.
Level 1 is laid out by hand; later levels are assembled from tested pieces in `src/levels/kit.ts`, and a robot player
walks every level from start to boss in the test suite.

- Design: `docs/superpowers/specs/2026-12-20-jungle-hoppers-design.md`
- Build plan for Level 1: `docs/superpowers/plans/2026-12-20-level-1-vertical-slice.md`

## Run it

```
npm install
npm run dev        # play in a desktop browser at the address it prints; add ?debug=1 for keyboard controls
npm test           # game rules, level checks and a robot player that finishes the level
npm run build && npm run preview   # the real build, at http://localhost:4173
npm run e2e        # browser test with touch emulation (needs the preview running)
```

Keyboard with `?debug=1`: WASD move, Q/E turn the camera, Space hop, J hit, K slide, L grab, H dog.

## Playing together

One player taps **Start a Room** and reads out the 4-letter code; the others tap **Join a Room** and type it.
All devices need to be on the same Wi-Fi and online (a free public service introduces the devices to each other).

## Where things are

| Folder | What is in it |
|---|---|
| `src/core` | The game rules, with no graphics: movement, fighting, enemies, the dog, the boss, the world, saving |
| `src/levels` | Level layouts as data |
| `src/render` | Cartoon characters built from rounded shapes, animation playback, scenery, camera and lights (Three.js) |
| `src/net` | Rooms: messages, the host and guest roles, the device-to-device connection |
| `src/audio` | Music and sound effects generated in code, and Hopper's voice lines |
| `src/ui`, `src/input` | Menus, HUD and touch controls |
| `tools/mocap` | Turns motion-capture recordings into the game's animation file |
| `tools/voice` | Generates Hopper's spoken lines |

## Motion capture

Hopper's movements come from the Carnegie Mellon University Graphics Lab Motion Capture Database
(mocap.cs.cmu.edu), in the BVH conversion by Bruce Hahne, which is free for any use. The recordings used are in
`tools/mocap/raw` with the original notice in `CMU-LICENSE.txt`. The CMU database was created with funding from
NSF EIA-0196217. Four-legged animals and the slide are animated in code.

To re-bake after changing `tools/mocap/clips.json`: `npm run bake:mocap` (add `-- --src <path to a full copy of the
library>` to pull in recordings that are not yet in `tools/mocap/raw`).
