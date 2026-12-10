import assert from 'node:assert/strict';

export async function verifyFieldTools(browser) {
  const context = await browser.newContext({ viewport: { width: 900, height: 620 } });
  const page = await context.newPage(),
    errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  try {
    await page.goto(process.env.VOXELIA_URL || 'http://127.0.0.1:4173');
    await page.locator('.world-row').first().waitFor();
    await page.evaluate(async () => {
      const db = await (await import('/src/storage.js')).openWorldStorage();
      const { BLOCK } = await import('/src/terrain.js');
      const id = 'field-tools-check',
        floor = [];
      for (let x = 2041; x <= 2055; x++)
        for (let z = 2030; z <= 2055; z++) floor.push([[x, 149, z].join(','), BLOCK.PLANKS]);
      await db.addWorld({
        id,
        name: 'Timber dock',
        preset: 'mesa',
        seed: 'field-tools',
        serial: 4,
      });
      await db.saveEdits(id, floor);
      await db.savePlayer(id, {
        x: 2048.5,
        y: 150,
        z: 2052.5,
        yaw: 0,
        pitch: -0.58,
        wildlife: { welcome: [] },
        hotbar: [
          BLOCK.FIRE,
          BLOCK.DYNAMITE,
          BLOCK.RPG,
          BLOCK.FRAG_GRENADE,
          BLOCK.INCENDIARY_GRENADE,
        ],
      });
      localStorage.setItem('voxelia.selected', JSON.stringify(id));
    });
    await page.reload();
    await page.waitForFunction(
      () => document.querySelector('#world-title').textContent === 'Timber dock',
    );
    await page.mouse.move(450, 310);
    await page.locator('#launch').press('Enter');
    const mode = page.locator('#hud-mode');
    await mode.filter({ hasText: 'Planks' }).waitFor();
    await page.mouse.click(450, 310, { button: 'right' });
    const burning = async () => {
      const db = await (await import('/src/storage.js')).openWorldStorage();
      return (await db.loadPlayer('field-tools-check'))?.fires?.length;
    };
    await page.waitForFunction(burning);
    await page.keyboard.press('b');
    await page.waitForFunction(async () => {
      const db = await (await import('/src/storage.js')).openWorldStorage();
      return (await db.loadPlayer('field-tools-check')).fires.length === 0;
    });
    assert.match(await page.locator('#notice').textContent(), /Extinguished 1 burning tile/);
    await page.keyboard.press('2');
    await page.keyboard.press('BracketRight');
    await mode.filter({ hasText: 'Power 4/5' }).waitFor();
    await page.mouse.click(450, 310);
    await page.waitForFunction(async () => {
      const db = await (await import('/src/storage.js')).openWorldStorage();
      const { edits } = await db.loadSession('field-tools-check');
      return (
        Object.entries(edits).filter(([key, id]) => key.includes(',149,') && id === 0).length >= 5
      );
    });
    assert.deepEqual(errors, []);
    console.log(
      'Passed lighting, emergency extinguishing, throw power, and fused dynamite in play.',
    );
  } finally {
    await context.close();
  }
}
