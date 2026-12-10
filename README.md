# Voxelia

A single-player voxel sandbox for the desktop browser. Explore river valleys, climb snowy ridgelines, and build with one-metre cubes. New worlds span **10²⁰ × 2,048 × 10²⁰ metres** along X, Y and Z. The Lake Tahoe Basin starter recreates a surveyed landscape at that same metre scale.

![View across Emerald Bay and Fannette Island from the playable Tahoe world](docs/images/tahoe-basin.webp)

## Play on Linux

The latest stable Linux release is v0.3.0. To try the expanded worlds and Lake Tahoe preview, run this branch from source or build its Linux archives using the instructions below. For the stable release, choose **amd64** for x86-64 Intel or AMD PCs, or **arm64** for 64-bit ARM. The executable includes all game files and opens your desktop browser. [Voxelia v0.3.0 downloads and release notes](https://github.com/sukritganesh/Voxelia/releases/tag/v0.3.0)

For an x86-64 PC, run these commands in your download directory.

```sh
tar -xzf voxelia-0.3.0-linux-amd64.tar.gz
cd voxelia-0.3.0-linux-amd64
./voxelia
```

Keep the launcher running while you play. Press **Ctrl+C** in its terminal to stop it. When upgrading, stop the old launcher first and use the same browser profile and local address to continue your saved worlds.

## Run from source

With Node.js 18 or newer installed, run this command from the project directory.

```sh
npm start
```

Open [Voxelia on your computer](http://127.0.0.1:4173). Select **Lake Tahoe Basin → Launch world** to explore the survey. For a procedural landscape, choose **Create world**, enter a name, and pick a preset. The shoreline defaults to 64 metres above the floor. Raise it for deeper underground builds. The seed, preset and sea level reproduce the same landscape. The three classic starters and previously saved worlds retain their original 4,096 × 256 × 4,096 geography.

### Explore Lake Tahoe

Press **M** to open the world atlas, select a landmark on the relief map, and choose **Travel here**. Start at the overlook above Emerald Bay, walk the shore at Sand Harbor, or visit Freel Peak to look back across the basin. The same panel accepts exact signed X and Z coordinates for travel anywhere in an expanded world.

The mapped area is roughly 49 × 78 km, including the entire Lake Tahoe watershed and the Upper Truckee headwaters. A 32 m regional elevation grid, 4 m airborne lidar inset around Emerald Bay, and multibeam sonar supply the shape of the basin. The deepest modeled water column is 499 m. Voxel trees and surface materials are generated. Beyond the survey, the terrain transitions into the seeded world. The height grids ship with the game and load when you enter a Tahoe world. [Data sources, coverage and accuracy](docs/tahoe-survey.md)

The game uses WebGL and a keyboard and mouse. The server listens on the loopback interface. All game code, fonts, and artwork ship in the repository, so the game also runs offline. Starting the game requires no package installation.

![Third-person view of the surveyor approaching a cat, a sheep and a dog in Alder Reach](docs/images/wildlife.webp)

Cats pause to look around, dogs wag their tails, and sheep dip their heads to graze. Each animal fits inside a one-metre cube. Press **V** to see the 1.76-metre surveyor. The camera draws closer when you back against a wall.

## Controls

| Action | Input |
| --- | --- |
| Walk | W, A, S, D |
| Look | Mouse or arrow keys |
| Jump or swim up | Space |
| Sprint | Shift while walking |
| Toggle creative flight | F |
| Ascend or descend in flight | Space or Shift |
| Break or place a block | Left or right mouse button |
| Dismiss the animal under the crosshair | Left mouse button |
| Spawn an animal with its tool equipped | Right mouse button on clear ground |
| Prime the TNT under the crosshair | R |
| Select a hotbar slot | 1–9 or mouse wheel |
| Open the material palette | E |
| Open the world atlas in an expanded world | M |
| Switch between first and third person | V |
| Pause and release the mouse | Esc |

Aim the crosshair at a block within seven metres. The outline shows the block you can break or attach another material to. To climb a one-block bank from the water, swim toward it while holding **Space**. If the browser declines mouse capture, drag to look or use the arrow keys.

Press **E**, choose one of the nine hotbar slots, then click a material to equip it. Search by name or filter by category. Under **Tools**, equip a cat, dog, or sheep and right-click a clear patch of ground. Each animal gets a coat from its species’ palette. Left-click an animal to make it disappear.

### Build a workshop

Under **Furniture**, choose an anvil, outhouse toilet, wood-fired furnace, wooden chair, or wooden table. Face the direction you want to build. The furnace needs two clear cells vertically, and the table needs two horizontally. Breaking either half removes the whole piece. To clear space with TNT, place it, aim at it, and press **R**. The striped block flashes briefly before clearing nearby blocks. Adjacent TNT starts its own countdown.

![Anvil, outhouse toilet, lit furnace, chair and table built beside a river at dusk](docs/images/riverside-workshop.webp)

### Water and lava

Equip **Water** or **Lava** under **Tools** and right-click to place a source. Left-click with a liquid tool to remove the source. Liquids fall into open cells first, then spread across the ground in thinning steps. Water runs up to six cells on level ground and carries swimmers downstream. You can swim against the current. Lava moves more slowly and spreads up to three cells. Water reaching a lava source makes **obsidian**. Water reaching flowing lava makes **stone**. A lavafall pouring into water leaves a **basalt** plug.

## Graphics

Open **Settings → Graphics quality** in the launcher or pause menu. **Balanced** is the default. **Performance** reduces render resolution and view distance for lower-power computers. **High** increases view distance and traces sunlight through nearby terrain and player-built blocks. Adding a roof or removing a wall changes the shadows beneath it. The top-right counter shows frames per second and can be toggled in Settings.

All three modes use WebGL. The browser selects the graphics adapter, including integrated graphics. High uses a shader to trace sunlight up to 18 metres and falls back to Balanced on devices that cannot run it.

### Set the time

In a world, open **Esc → Settings → World clock**. Set dawn, day, dusk and night lengths independently in seconds. Drag **Time of day** to hold a particular moment, or switch **Advance time automatically** back on. The sun moves across the sky and nearby shadows follow it in High graphics.

## Saves

Voxelia saves block edits, liquids, placed and dismissed animals, the world clock, player position, camera mode, and hotbar assignments per world. Worlds created with v0.1.0 open with their original blocks and the default hotbar. Open the same local address in the same browser profile to continue. Clearing site data deletes those saves. If the browser denies access to local storage, the launcher indicates that worlds are available only for the current session.

## The challenge

The brief asked an AI engineering team to take a high-level game idea from an empty directory to a playable local release. It specified the world dimensions, natural materials, trees, building, and an industrial interface. The team chose the architecture, art direction, controls, and implementation. Terrain generation, first-person gameplay, and launcher artwork were developed in parallel and tested together.

The expanded world addresses every horizontal metre from −50,000,000,000,000,000,000 through +49,999,999,999,999,999,999. Exact integer addresses identify blocks and edits. Movement, collision and graphics run in a small moving coordinate frame. Each nearby 16 × 16 chunk describes deep rock, soil and water as intervals and stores vegetation separately. The mesher visits surface bands and edited cells, including underground construction. Distant mountains use a coarser height mesh.

The launcher shows a shaded relief map of the actual Tahoe data and seeded illustrations for procedural presets. IndexedDB stores edits under absolute cell addresses. Expanded worlds read a three-by-three neighbourhood of 512-metre save regions as you travel, so distant buildings stay on disk. Manually placed and dismissed animals share a per-world player record whose size grows with the collection.

To measure procedural generation on your computer, run `node --expose-gc scripts/bench-terrain.mjs`. On the development machine, generating an 81-chunk square used 124,416 bytes of typed arrays both at spawn and near the world edge, plus about 420–575 KiB of JavaScript heap. The benchmark excludes meshes, the browser, and GPU memory. The two Tahoe elevation grids together add about 13 MiB when decoded.

## Development

To rebuild the Linux archives on Linux, use Go 1.27.5, Node.js 18 or newer, Bash, and GNU tar, gzip, and coreutils. Run `bash scripts/build-linux.sh` to generate both architectures and their `SHA256SUMS` file in `dist/`.

```sh
npm run check
npm test
```

Unit tests cover generation, chunk seams, movement, camera collisions and reach, save compatibility, and animal size and roaming. Browser tests build and edit a pillar across reloads, swim out of an authored pool, switch cameras, equip a material, and check the FPS display. Other browser checks place and drain sources, spawn and dismiss animals, remove multi-cell furniture, trigger TNT, and reopen two worlds with different clock settings. Rendering tests sample the sunlight and shadows as blocks and the position of the sun change.

To repeat the browser checks, keep the local game running. With Node.js 20 or newer, open a second terminal and run the following commands. The tests use their own temporary browser profile.

```sh
cd qa
npm ci
npx playwright install chromium
npm test
```

| Area | Source |
| --- | --- |
| Seeded terrain and stable save-file material IDs | [terrain.js](src/terrain.js) |
| Exact addresses and regional save keys | [world-coordinates.js](src/world-coordinates.js), [edit-regions.js](src/edit-regions.js) |
| Tahoe survey, reconstruction and landmarks | [tahoe-terrain.js](src/tahoe-terrain.js), [build-tahoe.py](scripts/build-tahoe.py), [world-atlas.js](src/world-atlas.js) |
| Material selection and surface patterns | [material-picker.js](src/material-picker.js), [material-patterns.js](src/material-patterns.js) |
| Movement, block editing and camera collision | [game.js](src/game.js), [camera.js](src/camera.js) |
| Animal roaming, articulated models and mesh batching | [actors.js](src/actors.js), [actor-models.js](src/actor-models.js), [actor-mesh.js](src/actor-mesh.js) |
| Chunk meshing, graphics profiles and sunlight tracing | [voxel-mesh.js](src/voxel-mesh.js), [voxel-renderer.js](src/voxel-renderer.js), [voxel-shadows.js](src/voxel-shadows.js) |
| Flow, currents, and cooling | [fluids.js](src/fluids.js), [fluid-catalog.js](src/fluid-catalog.js) |
| Furniture geometry and multi-cell footprints | [workshop.js](src/workshop.js) |
| Time progression and lighting | [world-clock.js](src/world-clock.js) |
| Saved worlds | [storage.js](src/storage.js) |
| Launcher and original artwork | [app.js](src/app.js), [diorama.js](src/diorama.js), [thumbnail.js](src/thumbnail.js) |

Barlow and IBM Plex Mono are bundled under the SIL Open Font License. [Barlow license](assets/fonts/barlow-LICENSE.txt) · [IBM Plex Mono license](assets/fonts/ibm-plex-mono-LICENSE.txt)
