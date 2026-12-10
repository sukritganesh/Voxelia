import assert from 'node:assert/strict';

// A two-metre drop connects the source shelf to a ten-block channel. Author the
// empty channel once, then place and drain each liquid with ordinary player input.
export async function verifyFluids(browser) {
  const context = await browser.newContext({ viewport: { width: 820, height: 550 } });
  try {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(process.env.VOXELIA_URL || 'http://127.0.0.1:4173');
    await page.locator('.world-row').first().waitFor();
    await page.evaluate(async () => {
      const { openWorldStorage } = await import('/src/storage.js');
      const { BLOCK } = await import('/src/terrain.js');
      const db = await openWorldStorage();
      const id = 'sluice-test';
      await db.addWorld({
        id,
        serial: 4,
        name: 'Sluice',
        preset: 'highlands',
        seed: 'flow',
        created: Date.now(),
      });
      const work = [];
      for (let x = 2047; x <= 2057; x++)
        for (let z = 2047; z <= 2049; z++) {
          work.push(db.saveEdit(id, `${x},189,${z}`, BLOCK.STONE));
          if (x === 2047 || x === 2057 || z !== 2048) {
            for (let y = 190; y <= 192; y++)
              work.push(db.saveEdit(id, `${x},${y},${z}`, BLOCK.STONE));
          }
        }
      work.push(db.saveEdit(id, '2048,191,2048', BLOCK.STONE));
      await Promise.all(work);
      await db.savePlayer(id, {
        x: 2048.5,
        y: 194.2,
        z: 2048.5,
        pitch: -1.54,
        yaw: 0,
        flying: true,
      });
      localStorage.setItem('voxelia.selected', JSON.stringify(id));
      localStorage.setItem(
        'voxelia.settings',
        JSON.stringify({ quality: 'performance', coordinates: true }),
      );
    });
    await page.reload();
    await page.waitForFunction(
      () => document.querySelector('#world-title').textContent === 'Sluice',
    );
    await page.mouse.move(410, 275);
    await page.locator('#launch').press('Enter');
    await page.waitForFunction(() =>
      document.querySelector('#hud-mode').textContent.includes('Stone'),
    );
    const db = await page.evaluateHandle(async () =>
      (await import('/src/storage.js')).openWorldStorage(),
    );
    async function waitCell(x, y, id) {
      const key = `${x},${y},2048`;
      const deadline = Date.now() + 30_000;
      for (;;) {
        const actual = await db.evaluate(
          async (db, k) => (await db.loadSession('sluice-test')).edits[k],
          key,
        );
        if (actual === id) return;
        assert.ok(Date.now() < deadline, `Expected material ${id} at ${key}, found ${actual}.`);
        await new Promise((resolve) => setTimeout(resolve, 160));
      }
    }
    async function equip(name) {
      await page.keyboard.press('e');
      const palette = page.getByRole('dialog', { name: 'Material palette' });
      await palette.getByRole('button', { name: `Equip ${name}`, exact: true }).press('Enter');
      await page.keyboard.press('e');
      await palette.waitFor({ state: 'hidden' });
    }
    const click = async (button) => {
      await page.mouse.down({ button });
      await page.mouse.up({ button });
    };
    const ids = await page.evaluate(async () => (await import('/src/terrain.js')).BLOCK);
    await equip('Water');
    await click('right');
    await waitCell(2048, 192, ids.WATER);
    await waitCell(2049, 191, ids.WATER_FALL);
    await waitCell(2055, 190, ids.WATER_FLOW_6);
    const edits = await db.evaluate(async (db) => (await db.loadSession('sluice-test')).edits);
    assert.equal(edits['2056,190,2048'], undefined);
    await click('left');
    await waitCell(2048, 192, ids.AIR);
    await waitCell(2055, 190, ids.AIR);
    await equip('Lava');
    await click('right');
    await waitCell(2049, 191, ids.LAVA_FALL);
    await waitCell(2052, 190, ids.LAVA_FLOW_3);
    assert.equal(
      await db.evaluate(async (db) => (await db.loadSession('sluice-test')).edits['2053,190,2048']),
      ids.AIR,
    );
    assert.deepEqual(errors, []);
    console.log(
      'Passed source placement, waterfall, six-cell water runout, drainage, and three-cell lava runout.',
    );
  } finally {
    await context.close();
  }
}
