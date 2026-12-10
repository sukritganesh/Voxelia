import assert from 'node:assert/strict';

export async function verifyWildlife(browser) {
  const context = await browser.newContext({ viewport: { width: 880, height: 580 } });
  try {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const id = 'wildlife-acceptance';
    await page.goto(process.env.VOXELIA_URL || 'http://127.0.0.1:4173');
    await page.locator('.world-row').first().waitFor();
    // A small observation platform keeps this view above the generated canopy.
    await page.evaluate(async (id) => {
      const { openWorldStorage } = await import('./src/storage.js');
      const { BLOCK } = await import('./src/terrain.js');
      const db = await openWorldStorage();
      await db.addWorld({
        id,
        name: 'Wildlife test',
        preset: 'highlands',
        seed: 'paddock',
        serial: 4,
        created: Date.now(),
      });
      const floor = [];
      for (let x = 2046; x <= 2050; x++)
        for (let z = 2042; z <= 2049; z++) {
          floor.push(db.saveEdit(id, [x, 195, z].join(','), BLOCK.PLANKS));
        }
      await Promise.all(floor);
      await db.savePlayer(id, {
        x: 2048.5,
        y: 196,
        z: 2047.5,
        yaw: 0,
        pitch: -Math.atan2(1.59, 2.42),
      });
      localStorage.setItem('voxelia.selected', JSON.stringify(id));
    }, id);
    const launch = async () => {
      await page.reload();
      await page.waitForFunction(
        () => document.querySelector('#world-title').textContent === 'Wildlife test',
      );
      await page.mouse.move(440, 290);
      await page.locator('#launch').press('Enter');
      await page.waitForFunction(() =>
        /Y \d+/.test(document.querySelector('#hud-position').textContent),
      );
    };
    const saved = () =>
      page.evaluate(async (id) => {
        const { openWorldStorage } = await import('./src/storage.js');
        const db = await openWorldStorage();
        return db.loadSession(id);
      }, id);
    const waitTarget = (name) =>
      page.waitForFunction(
        (name) => document.querySelector('#hud-mode').textContent.includes(name),
        name,
      );
    await launch();
    await waitTarget('Planks');
    const initial = await saved();
    await page.keyboard.press('e');
    const picker = page.getByRole('dialog', { name: 'Material palette' });
    await picker.getByRole('button', { name: 'Wildlife', exact: true }).press('Enter');
    await picker.getByRole('button', { name: 'Equip Spawn dog', exact: true }).press('Enter');
    await page.keyboard.press('e');
    await picker.waitFor({ state: 'hidden' });
    await page.mouse.down({ button: 'right' });
    await page.mouse.up({ button: 'right' });
    await waitTarget('dog · P to pester · click to dismiss');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Return to launcher' }).click();
    const spawned = (await saved()).player.wildlife.placed;
    assert.equal(spawned.length, 1);
    assert.equal(spawned[0].species, 'dog');
    await launch();
    await waitTarget('dog · P to pester · click to dismiss');
    await page.mouse.down({ button: 'left' });
    await waitTarget('Planks');
    // Holding the same click after the animal disappears must preserve the floor.
    await page.waitForTimeout(400);
    await page.mouse.up({ button: 'left' });
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Return to launcher' }).click();
    await launch();
    await waitTarget('Planks');
    const result = await saved();
    assert.equal(result.player.wildlife.placed.length, 0);
    assert.deepEqual(result.edits, initial.edits);
    assert.deepEqual(errors, []);
    console.log(
      'Passed animal placement from the palette, reload, and click-to-dismiss with the floor intact.',
    );
  } finally {
    await context.close();
  }
}
