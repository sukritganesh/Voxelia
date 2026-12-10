import assert from 'node:assert/strict';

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
        x: 2048.5,
        y: 150,
        z: 2052.5,
        yaw: 0,
        pitch: -0.56,
        wildlife: { welcome: [] },
      });
      localStorage.setItem('voxelia.selected', JSON.stringify(id));
    });
    const launch = async () => {
      await page.reload();
      await page.waitForFunction(
        () => document.querySelector('#world-title').textContent === 'Joinery',
      );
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
      'Passed two-cell table and furnace placement, reload, removal, and TNT activation.',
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
