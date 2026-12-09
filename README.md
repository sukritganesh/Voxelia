# Voxelia

A single-player voxel sandbox for the desktop browser. Explore river valleys, climb snowy ridgelines, and build in worlds made of one-metre cubes. Each world spans **4,096 × 256 × 4,096 metres** along X, Y, and Z.

![Voxelia's industrial world launcher with an isometric study of Alder Reach](docs/images/world-launcher.webp)

## Play on Linux

Download the archive for your computer from the [Voxelia v0.1.0 release](https://github.com/sukritganesh/Voxelia/releases/tag/v0.1.0). Choose **amd64** for x86-64 Intel or AMD PCs, or **arm64** for 64-bit ARM. The executable includes all game files and opens your desktop browser. Keep the launcher running while you play. Press **Ctrl+C** in its terminal to stop it.

For an x86-64 PC, run these commands in your download directory.

```sh
tar -xzf voxelia-0.1.0-linux-amd64.tar.gz
cd voxelia-0.1.0-linux-amd64
./voxelia
```

## Run from source

With Node.js 18 or newer installed, run this command from the project directory.

```sh
npm start
```

Open [Voxelia on your computer](http://127.0.0.1:4173). Choose **Alder Reach**, **Ember Mesa**, or **Frostline** and click **Launch world**. To generate another world, choose **Create world**, enter a name, and pick a terrain preset. Reusing a seed and preset reproduces the same landscape.

The game uses WebGL and a keyboard and mouse. The server listens on the loopback interface. All game code, fonts, and artwork ship in the repository, so the game also runs offline. Starting the game requires no package installation.

![First-person view from the forested bank of a river in Alder Reach](docs/images/alder-reach.webp)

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
| Select a building material | 1–9 or mouse wheel |
| Pause and release the mouse | Esc |

Aim the crosshair at a block within seven metres. The outline shows the block you can break or attach another material to. Try slot **4** for planks, **8** for bricks, or **9** to plant a wildflower. If the browser declines mouse capture, drag to look or use the arrow keys.

## Saves

Voxelia saves each block edit as you build and records your position as you play. Returning to the launcher saves your position immediately. Open the same local address in the same browser profile to continue. Clearing site data deletes those saves. If the browser denies access to local storage, the launcher indicates that worlds are available only for the current session.

## The challenge

The brief asked an AI engineering team to take a high-level game idea from an empty directory to a playable local release. It specified the world dimensions, natural materials, trees, building, and an industrial interface. The team chose the architecture, art direction, controls, and implementation. Terrain generation, first-person gameplay, and launcher artwork were developed in parallel and tested together.

A fully populated world has 4,294,967,296 block positions. The generator rebuilds nearby 16 × 16 columns of terrain on demand from the seed. The renderer meshes exposed faces and uses lower-detail landforms for the distant horizon. Trees grow from reproducible anchors so their canopies agree across chunk boundaries. Ferns, wildflowers, and dry brush occupy individual cells and let the player walk through them.

The launcher’s illustrations are seeded biome studies. In play, the WebGL renderer draws the world itself, including player edits. IndexedDB stores those edits alongside the world catalog and player positions. This first release focuses on single-player creative building.

## Development

To rebuild the Linux archives on Linux, use Go 1.27.5, Node.js 18 or newer, Bash, and GNU tar, gzip, and coreutils. Run `bash scripts/build-linux.sh` to generate both architectures and their `SHA256SUMS` file in `dist/`.

```sh
npm run check
npm test
```

The tests cover seed repeatability, world bounds, spawn safety, geology, chunk seams, collisions, block targeting, and persistence behavior. Browser acceptance checks for the first release included building a three-material pillar, reopening the world, removing its top block, reloading the page, and verifying the exposed material.

To repeat the browser building test, keep the local game running. With Node.js 20 or newer, open a second terminal and run the following commands. The test uses its own temporary browser profile.

```sh
cd qa
npm ci
npx playwright install chromium
npm test
```

| Area | Source |
| --- | --- |
| Terrain and materials | [terrain.js](src/terrain.js) |
| Movement and block editing | [game.js](src/game.js) |
| Chunk meshing and rendering | [voxel-mesh.js](src/voxel-mesh.js), [voxel-renderer.js](src/voxel-renderer.js) |
| Saved worlds | [storage.js](src/storage.js) |
| Launcher and original artwork | [app.js](src/app.js), [diorama.js](src/diorama.js), [thumbnail.js](src/thumbnail.js) |

Barlow and IBM Plex Mono are bundled under the SIL Open Font License. [Barlow license](assets/fonts/barlow-LICENSE.txt) · [IBM Plex Mono license](assets/fonts/ibm-plex-mono-LICENSE.txt)
