import assert from 'node:assert/strict';
import { verifyLighting } from './lighting.mjs';
import { verifyAirfieldLighting } from './airfield-lighting.mjs';

// A small authored pool gives both versions the same one-metre bank. Everything
// below runs in an isolated browser profile and uses ordinary gameplay input.
export async function preparePool(page, address) {
  await page.goto(address);
  await page.locator('.world-row').first().waitFor();
  await page.evaluate(async () => {
    const { openWorldStorage } = await import('./src/storage.js');
    const { BLOCK } = await import('./src/terrain.js');
    const db = await openWorldStorage();
    const id = 'pool-acceptance';
    await db.addWorld({
      id,
      serial: 4,
      name: 'Pool test',
      preset: 'highlands',
      seed: 'shore',
      created: Date.now(),
    });
    const edits = [];
    for (let x = 2046; x < 2051; x++) {
      for (let z = 2038; z < 2053; z++) {
        for (let y = 190; y <= 195; y++) {
          const block = z <= 2046 || y === 190 ? BLOCK.STONE : y === 195 ? BLOCK.AIR : BLOCK.WATER;
          edits.push(db.saveEdit(id, `${x},${y},${z}`, block));
        }
      }
    }
    await Promise.all(edits);
    await db.savePlayer(id, { x: 2048.5, y: 193, z: 2049.5, yaw: 0, pitch: -0.1 });
    localStorage.setItem('voxelia.selected', JSON.stringify(id));
  });
  await page.reload();
  await page.waitForFunction(
    () => document.querySelector('#world-title').textContent === 'Pool test',
  );
}

export async function testBank(page, timeout = 15_000) {
  await page.getByRole('button', { name: 'Launch world' }).click();
  await page.waitForFunction(() =>
    /Y \d+/.test(document.querySelector('#hud-position').textContent),
  );
  await page.keyboard.down('w');
  await page.keyboard.down('Space');
  try {
    await page.waitForFunction(
      () => {
        const match = document
          .querySelector('#hud-position')
          .textContent.match(/Y (\d+)\s+Z (\d+)/);
        return match && Number(match[1]) >= 195 && Number(match[2]) < 2046;
      },
      null,
      { timeout },
    );
  } finally {
    await page.keyboard.up('Space');
    await page.keyboard.up('w');
  }
}

export async function verifySandbox(browser) {
  const context = await browser.newContext({ viewport: { width: 880, height: 580 } });
  try {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const url = process.env.VOXELIA_URL || 'http://127.0.0.1:4173';
    await preparePool(page, url);
    await testBank(page);
    await page.keyboard.press('l');
    await page.waitForFunction(() =>
      document.querySelector('#hud-mode').textContent.includes('FLASHLIGHT'),
    );
    const fps = page.locator('#hud-fps');
    assert.match(await fps.innerText(), /\d+ FPS/);
    const rect = await fps.boundingBox();
    assert.ok(rect && rect.x > 600 && rect.y < 45, 'FPS is in the upper right');

    await page.keyboard.press('v');
    await page.waitForFunction(
      () => document.querySelector('#view-label').textContent === 'First person',
    );
    await page.keyboard.press('e');
    const palette = page.getByRole('dialog', { name: 'Material palette' });
    await palette.waitFor();
    await page.keyboard.press('3');
    await palette.getByRole('searchbox', { name: 'Search materials' }).fill('basalt');
    await palette.getByRole('button', { name: 'Equip Basalt', exact: true }).click();
    assert.equal(
      await palette.getByRole('button', { name: 'Slot 3, Basalt' }).getAttribute('aria-pressed'),
      'true',
    );
    await page.keyboard.press('4');
    await palette.getByRole('searchbox').fill('sandstone');
    await palette.getByRole('button', { name: 'Equip Sandstone', exact: true }).click();
    assert.equal(
      await palette.getByRole('button', { name: 'Slot 4, Sandstone' }).getAttribute('aria-pressed'),
      'true',
    );
    await page.keyboard.press('3');
    await page.keyboard.press('e');
    await page.waitForFunction(
      () =>
        !document.querySelector('dialog').open &&
        document.querySelector('#hud-material').textContent === 'Basalt',
    );
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Material palette', exact: true }).click();
    await palette.waitFor();
    await palette.getByRole('button', { name: 'Equip Basalt', exact: true }).click();
    await palette.getByRole('button', { name: 'Done', exact: true }).click();
    await page.getByRole('dialog', { name: 'World paused' }).waitFor();
    await page.getByRole('button', { name: 'Settings', exact: true }).last().click();
    const quality = page.getByLabel('Graphics quality');
    await quality.selectOption('performance');
    assert.equal(await quality.inputValue(), 'performance');
    await quality.selectOption('high');
    assert.equal(await quality.inputValue(), 'high');
    const speed = page.getByRole('slider', { name: 'Flight speed' });
    assert.equal(await speed.inputValue(), '11');
    await speed.press('End');
    assert.equal(await speed.getAttribute('aria-valuetext'), '80 metres per second');
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await page.getByRole('button', { name: 'Resume world' }).click();
    await page.waitForFunction(() => !document.querySelector('dialog').open);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Return to launcher' }).click();
    await page.reload();
    assert.equal(
      await page.evaluate(() => JSON.parse(localStorage.getItem('voxelia.settings')).flightSpeed),
      80,
    );
    await page.waitForFunction(
      () => document.querySelector('#world-title').textContent === 'Pool test',
    );
    await page.getByRole('button', { name: 'Launch world' }).click();
    await page.waitForFunction(
      () =>
        document.querySelector('#view-label').textContent === 'First person' &&
        document.querySelector('#hud-material').textContent === 'Basalt',
    );
    assert.equal(
      await page.locator('.hot-slot.active').getAttribute('aria-label'),
      'Slot 3, Basalt',
    );
    assert.match(await page.locator('#hud-mode').textContent(), /FLASHLIGHT/);
    await page.keyboard.press('l');
    await page.waitForFunction(
      () => !document.querySelector('#hud-mode').textContent.includes('FLASHLIGHT'),
    );
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Return to launcher' }).click();
    await verifyLighting(page);
    await verifyAirfieldLighting(page);
    assert.deepEqual(errors, []);
    console.log(
      'Passed pool exit, FPS, both camera modes, palette assignment, graphics profiles, and saved loadout.',
    );
  } finally {
    await context.close();
  }
}
