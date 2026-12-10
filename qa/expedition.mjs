import assert from 'node:assert/strict';

export async function verifyExpedition(browser) {
  const context = await browser.newContext({ viewport: { width: 880, height: 600 } });
  const page = await context.newPage(),
    errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const button = (name) => page.getByRole('button', { name, exact: true });
  const hud = page.locator('#hud-position'),
    mode = page.locator('#hud-mode');
  const key = '2048,150,2051';
  const click = (button = 'right') => page.mouse.click(440, 300, { button });
  const equip = async (name) => {
    await page.keyboard.press('e');
    await button('Equip ' + name).press('Enter');
    await page.keyboard.press('e');
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    await page.locator('#hud-material').filter({ hasText: name }).waitFor();
  };
  const launch = async () => {
    await page.reload();
    await page.locator('#world-title').filter({ hasText: 'Expedition yard' }).waitFor();
    await page.mouse.move(440, 300);
    await button('Launch world').press('Enter');
    await hud.filter({ hasText: /Y 150/ }).waitFor();
  };
  try {
    await page.goto(process.env.VOXELIA_URL || 'http://127.0.0.1:4173');
    await page.locator('.world-row').first().waitFor();
    const ids = await page.evaluate(async () => {
      const db = await (await import('/src/storage.js')).openWorldStorage();
      const { BLOCK } = await import('/src/terrain.js');
      const id = 'expedition-check',
        edits = [];
      for (let x = 2044; x <= 2053; x++)
        for (let z = 2036; z <= 2055; z++) edits.push([[x, 149, z].join(','), BLOCK.PLANKS]);
      for (let z = 2037; z <= 2050; z++) edits.push([[2048, 150, z].join(','), BLOCK.RAIL]);
      edits.push(['2049,150,2051', BLOCK.FENCE]);
      await db.addWorld({
        id,
        name: 'Expedition yard',
        preset: 'mesa',
        seed: 'workshop',
        serial: 4,
      });
      await db.saveEdits(id, edits);
      await db.savePlayer(id, {
        x: 2048.5,
        y: 150,
        z: 2052.5,
        yaw: 0,
        pitch: -0.98,
        wildlife: { welcome: [] },
      });
      localStorage.setItem('voxelia.selected', JSON.stringify(id));
      return BLOCK;
    });
    const waitForEdit = (id) =>
      page.waitForFunction(
        async ([key, id]) => {
          const db = await (await import('/src/storage.js')).openWorldStorage();
          const { edits } = await db.loadSession('expedition-check');
          return edits[key] === id;
        },
        [key, id],
        { polling: 180 },
      );

    await launch();
    await hud.filter({ hasText: 'Wind toward' }).waitFor();
    await page.keyboard.press('h');
    await page.locator('#hud-collapse[aria-expanded="false"]').waitFor();
    assert.equal(await hud.isVisible(), false);
    await page.keyboard.press('h');
    await hud.waitFor();

    await page.keyboard.press('Escape');
    await button('Settings').last().click();
    await page.getByLabel('World wind').uncheck();
    await button('Done').click();
    await button('Resume world').click();
    await hud.filter({ hasText: 'Wind off' }).waitFor();

    await equip('Wooden sign');
    await click();
    await mode.filter({ hasText: 'right-click to write' }).waitFor();
    await click();
    const editor = page.getByRole('dialog', { name: 'Edit sign' });
    await editor.waitFor();
    const message = 'Northbound\nDepot 7';
    await editor.getByRole('textbox').fill(message);
    await button('Save sign').click();
    await editor.waitFor({ state: 'hidden' });
    await page.waitForFunction(
      async ([key, msg]) => {
        const db = await (await import('/src/storage.js')).openWorldStorage();
        return (await db.loadPlayer('expedition-check'))?.signs?.some(
          ([k, text]) => k === key && text === msg,
        );
      },
      [key, message],
    );
    await launch();
    await hud.filter({ hasText: 'Wind off' }).waitFor();
    await page.keyboard.press('g');
    await editor.waitFor();
    assert.equal(await editor.getByRole('textbox').inputValue(), message);
    await button('Cancel').click();
    await click('left');
    await waitForEdit(ids.AIR);

    await equip('Cedar fence');
    await click();
    await waitForEdit(ids.FENCE);
    await click('left');
    await waitForEdit(ids.AIR);

    await equip('Plain rail');
    await click();
    await waitForEdit(ids.RAIL);
    await equip('Steel tub cart');
    await click();
    await mode.filter({ hasText: 'Ride Steel tub cart' }).waitFor();
    await page.keyboard.press('g');
    await mode.filter({ hasText: 'W/S drive' }).waitFor();
    await page.keyboard.down('w');
    await hud.filter({ hasText: /Z 204[0-9]\b/ }).waitFor();
    await page.keyboard.up('w');
    await page.keyboard.press('g');
    await page.waitForFunction(async () => {
      const db = await (await import('/src/storage.js')).openWorldStorage();
      const carts = (await db.loadPlayer('expedition-check'))?.minecarts;
      return carts?.items?.length === 1 && carts.items[0].z < 2050 && carts.rider === null;
    });
    assert.deepEqual(errors, []);
    console.log(
      'Passed sign editing and reload, adjacent fence and rail placement, riding a cart, wind settings and HUD collapse.',
    );
  } catch (error) {
    const state = await page.evaluate(() => ({
      hud: document.querySelector('#hud-position')?.textContent,
      mode: document.querySelector('#hud-mode')?.textContent,
      dialog: document.querySelector('dialog[open] h2')?.textContent,
      notice: document.querySelector('#notice')?.textContent,
    }));
    throw new Error(error.message + '\n' + JSON.stringify({ ...state, errors }), { cause: error });
  } finally {
    await context.close();
  }
}
