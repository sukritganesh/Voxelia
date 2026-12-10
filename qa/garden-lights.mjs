import assert from 'node:assert/strict';

// Three fixed viewpoints on a small platform exercise the normal ray picker:
// looking at a wall, looking along the wall and looking down at the garden bed.
export async function verifyGardenLights(browser) {
  const context = await browser.newContext({ viewport: { width: 800, height: 600 } });
  const page = await context.newPage();
  const url = process.env.VOXELIA_URL || 'http://127.0.0.1:4173';
  const id = 'garden-light-check';
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  try {
    await page.goto(url);
    await page.locator('.world-row').first().waitFor();
    const blocks = await page.evaluate(async (id) => {
      const db = await (await import('/src/storage.js')).openWorldStorage();
      const { BLOCK } = await import('/src/terrain.js');
      await db.addWorld({ id, name: 'Garden plot', preset: 'mesa', seed: 'garden', serial: 4 });
      const floor = [];
      for (let x = 2043; x < 2056; x++)
        for (let z = 2043; z < 2056; z++) floor.push([x + ',149,' + z, BLOCK.MEADOW_TURF]);
      await db.saveEdits(id, [...floor, ['2048,151,2049', BLOCK.STONE_BRICK]]);
      localStorage.setItem('voxelia.selected', JSON.stringify(id));
      return BLOCK;
    }, id);

    async function enter(x, z, yaw, pitch) {
      await page.reload();
      await page.waitForFunction(
        () => document.querySelector('#world-title').textContent === 'Garden plot',
      );
      await page.evaluate(
        async ({ id, x, z, yaw, pitch }) => {
          const db = await (await import('/src/storage.js')).openWorldStorage();
          const { player } = await db.loadSession(id);
          await db.savePlayer(id, {
            ...player,
            x,
            y: 150,
            z,
            yaw,
            pitch,
            wildlife: { welcome: [] },
          });
        },
        { id, x, z, yaw, pitch },
      );
      await page.mouse.move(400, 300);
      await page.getByRole('button', { name: 'Launch world' }).press('Enter');
      await page.waitForFunction(() =>
        /Y \d+/.test(document.querySelector('#hud-position').textContent),
      );
    }
    async function equip(name) {
      await page.keyboard.press('e');
      await page.getByRole('button', { name: 'Equip ' + name, exact: true }).press('Enter');
      await page.keyboard.press('e');
      await page.waitForFunction(
        (name) =>
          !document.querySelector('dialog').open &&
          document.querySelector('#hud-material').textContent === name,
        name,
      );
    }
    async function expectEdits(expected) {
      await page.waitForFunction(
        async ({ id, expected }) => {
          const db = await (await import('/src/storage.js')).openWorldStorage();
          const { edits } = await db.loadSession(id);
          return Object.entries(expected).every(([key, value]) => edits[key] === value);
        },
        { id, expected },
        { timeout: 12000, polling: 150 },
      );
    }

    await enter(2048.5, 2052.5, 0, 0);
    await equip('Oil lamp');
    await page.mouse.click(400, 300, { button: 'right' });
    const lamp = '2048,151,2050',
      wall = '2048,151,2049';
    await expectEdits({ [lamp]: blocks.OIL_LAMP + 2, [wall]: blocks.STONE_BRICK });
    await enter(2045.5, 2049.5, Math.PI / 2, 0);
    await page.mouse.click(400, 300);
    await expectEdits({ [lamp]: blocks.AIR, [wall]: blocks.AIR });

    await enter(2048.5, 2052.5, 0, -0.56);
    const bed = '2048,150,2049';
    for (const [name, block] of [
      ['Torch', blocks.TORCH],
      ['Campfire', blocks.CAMPFIRE],
      ['Mountain lupine', blocks.LUPINE],
    ]) {
      await equip(name);
      await page.mouse.click(400, 300, { button: 'right' });
      await expectEdits({ [bed]: block });
      await page.mouse.click(400, 300);
      await expectEdits({ [bed]: blocks.AIR });
    }
    assert.deepEqual(errors, []);
    console.log(
      'Passed wall lamp placement, support removal after reload, and planting and lighting a garden.',
    );
  } catch (error) {
    const state = await page.evaluate(() => ({
      pose: document.querySelector('#hud-position')?.textContent,
      aim: document.querySelector('#hud-mode')?.textContent,
      dialog: document.querySelector('dialog[open]')?.textContent?.slice(0, 500),
    }));
    throw new Error('Garden checks failed at ' + JSON.stringify({ ...state, errors }), {
      cause: error,
    });
  } finally {
    await context.close();
  }
}
