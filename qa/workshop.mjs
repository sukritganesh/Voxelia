import assert from 'node:assert/strict';
import { BLOCK } from '../src/terrain.js';
import { architectureVariant } from '../src/architecture-catalog.js';

// Aim into the same platform cell after each menu or reload. Use the normal
// mouse and keyboard handlers for edits; inspect storage to verify both halves.
export async function verifyWorkshop(browser) {
  const context = await browser.newContext({ viewport: { width: 880, height: 600 } });
  const page = await context.newPage(),
    errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const url = process.env.VOXELIA_URL || 'http://127.0.0.1:4173';
  try {
    await page.goto(url);
    await page.locator('.world-row').first().waitFor();
    await page.evaluate(async () => {
      const db = await (await import('/src/storage.js')).openWorldStorage();
      const { BLOCK } = await import('/src/terrain.js');
      const id = 'workshop-check',
        floor = [];
      for (let x = 2043; x <= 2053; x++)
        for (let z = 2043; z <= 2055; z++) floor.push([[x, 149, z].join(','), BLOCK.PLANKS]);
      await db.addWorld({ id, name: 'Joinery', preset: 'mesa', seed: 'workshop', serial: 4 });
      await db.saveEdits(id, floor);
      await db.savePlayer(id, {
        // From here the crosshair can reach the south door's hinge in both states.
        x: 2048.945,
        y: 150,
        z: 2052.5,
        yaw: 0,
        pitch: -0.56,
        wildlife: { welcome: [] },
      });
      localStorage.setItem('voxelia.selected', JSON.stringify(id));
    });
    const launch = async (pitch) => {
      await page.reload();
      await page.waitForFunction(
        () => document.querySelector('#world-title').textContent === 'Joinery',
      );
      if (pitch !== undefined) {
        // Set the next spawn's sightline before entering. This selects a known
        // door half without coupling a timed keyboard turn to the frame rate.
        await page.evaluate(async (pitch) => {
          const db = await (await import('/src/storage.js')).openWorldStorage();
          const { player } = await db.loadSession('workshop-check');
          await db.savePlayer('workshop-check', { ...player, pitch });
        }, pitch);
      }
      await page.mouse.move(440, 300);
      await page.getByRole('button', { name: 'Launch world' }).press('Enter');
      await page.waitForFunction(() =>
        /Y \d+/.test(document.querySelector('#hud-position').textContent),
      );
    };
    const equip = async (name) => {
      await page.keyboard.press('e');
      const btn = page.getByRole('button', { name: 'Equip ' + name, exact: true });
      await btn.press('Enter');
      await page.keyboard.press('e');
      await page.waitForFunction(
        (n) =>
          !document.querySelector('dialog').open &&
          document.querySelector('#hud-material').textContent === n,
        name,
      );
    };
    const editsAre = async (expected) => {
      await page.waitForFunction(
        async (expected) => {
          const db = await (await import('/src/storage.js')).openWorldStorage();
          const { edits } = await db.loadSession('workshop-check');
          return Object.entries(expected).every(([key, id]) => edits[key] === id);
        },
        expected,
        { timeout: 18000, polling: 180 },
      );
    };
    await launch();
    await equip('Wooden table');
    await page.mouse.click(440, 300, { button: 'right' });
    await editsAre({ '2048,150,2049': 66, '2047,150,2049': 70 });
    await launch();
    await page.mouse.click(440, 300);
    await editsAre({ '2048,150,2049': 0, '2047,150,2049': 0 });
    await equip('Wood-fired furnace');
    await page.mouse.click(440, 300, { button: 'right' });
    await editsAre({ '2048,150,2049': 54, '2048,151,2049': 58 });
    await page.mouse.click(440, 300);
    await editsAre({ '2048,150,2049': 0, '2048,151,2049': 0 });

    const lower = '2048,150,2049',
      upper = '2048,151,2049';
    const doorState = (open) => ({
      [lower]: architectureVariant(BLOCK.OAK_DOOR, { rotation: 2, open }),
      [upper]: architectureVariant(BLOCK.OAK_DOOR, { rotation: 2, open, upper: true }),
    });
    const rightClick = () => page.mouse.click(440, 300, { button: 'right' });
    await equip('Oak panel door');
    await rightClick();
    await editsAre(doorState(false));
    await rightClick(); // open using the lower half
    await editsAre(doorState(true));
    await launch(0); // eye height now intersects the upper half
    await page.locator('#hud-mode').filter({ hasText: 'right-click to close' }).waitFor();
    await rightClick();
    await editsAre(doorState(false));
    await page.mouse.click(440, 300); // remove using the upper half
    await editsAre({ [lower]: 0, [upper]: 0 });
    await launch(-0.56);
    await equip('Steel deck hatch');
    await rightClick();
    await editsAre({ [lower]: architectureVariant(BLOCK.STEEL_TRAPDOOR, { rotation: 2 }) });
    await rightClick();
    await editsAre({
      [lower]: architectureVariant(BLOCK.STEEL_TRAPDOOR, { rotation: 2, open: true }),
    });
    await page.mouse.click(440, 300);
    await editsAre({ [lower]: 0 });
    await equip('Barrel roof tile stairs');
    await rightClick();
    await editsAre({ [lower]: BLOCK.BARREL_TILE_STAIRS });
    await page.mouse.click(440, 300);
    await editsAre({ [lower]: 0 });
    await equip('TNT');
    await page.mouse.click(440, 300, { button: 'right' });
    await editsAre({ '2048,150,2049': 72 });
    await page.keyboard.press('r');
    await editsAre({ '2048,150,2049': 73 });
    await editsAre({ '2048,150,2049': 0, '2048,149,2049': 0, '2045,149,2049': 12 });
    await page.waitForFunction(() => {
      const suit = document.querySelector('#hud-integrity');
      const z = document.querySelector('#hud-position').textContent.match(/Z (\d+)/);
      return !suit.hidden && z && Number(z[1]) > 2052;
    });
    assert.deepEqual(errors, []);
    console.log(
      'Passed table and furnace placement, door hinge controls and reload, trapdoors, roof stairs, removal, and TNT activation.',
    );
  } catch (error) {
    const state = await page.evaluate(async () => {
      const db = await (await import('/src/storage.js')).openWorldStorage();
      const { edits, player } = await db.loadSession('workshop-check');
      return {
        pose: document.querySelector('#hud-position').textContent,
        aim: document.querySelector('#hud-mode').textContent,
        modal: document.querySelector('dialog[open] h2')?.textContent,
        player: player && [player.x, player.y, player.z, player.pitch],
        edits: Object.entries(edits)
          .filter(([, id]) => id !== 12)
          .slice(0, 16),
      };
    });
    throw new Error('Workshop check failed at ' + JSON.stringify(state), { cause: error });
  } finally {
    await context.close();
  }
}
