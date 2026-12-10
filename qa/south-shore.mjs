import assert from 'node:assert/strict';
import { join } from 'node:path';

// Visit the built-in Tahoe world using a fresh storage profile. The four pins
// exercise travel, regional paging, native landmarks and the town vehicle seed.
export async function verifySouthShore(browser) {
  const context = await browser.newContext({ viewport: { width: 1100, height: 720 } });
  const page = await context.newPage();
  const errors = [];
  page.setDefaultTimeout(55_000);
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('response', (response) => {
    if (response.url().includes('/assets/tahoe/') && response.status() >= 400)
      errors.push(response.url());
  });
  const hud = page.locator('#hud-position');
  const mode = page.locator('#hud-mode');
  const travel = async (name, x, z) => {
    await page.keyboard.press('m');
    await page.getByRole('dialog', { name: 'World atlas' }).waitFor();
    await page.locator('button.map-entry').filter({ hasText: name }).press('Enter');
    assert.deepEqual(
      [await page.locator('#travel-x').inputValue(), await page.locator('#travel-z').inputValue()],
      [String(x), String(z)],
    );
    await page.waitForFunction(() => document.querySelector('.atlas-town')?.naturalWidth > 1024);
    await page.getByRole('button', { name: 'Travel here' }).press('Enter');
    await hud.filter({ hasText: new RegExp('X ' + x + '\\s+Y \\d+\\s+Z ' + z + '\\b') }).waitFor();
  };
  const still = async (name) => {
    if (!process.env.VOXELIA_SHORE_PREVIEW) return;
    await page.keyboard.press('h');
    await page.locator('#hud-collapse[aria-expanded="false"]').waitFor();
    // Let the chunk builder fill the near field on software WebGL too.
    await page.evaluate(
      () =>
        new Promise((resolve) => {
          let n = 0;
          function step() {
            if (++n === 70) resolve();
            else requestAnimationFrame(step);
          }
          requestAnimationFrame(step);
        }),
    );
    await page.screenshot({ path: join(process.env.VOXELIA_SHORE_PREVIEW, name + '.png') });
    await page.keyboard.press('h');
  };
  try {
    await page.goto(process.env.VOXELIA_URL || 'http://127.0.0.1:4173');
    await page.getByRole('button', { name: /Lake Tahoe Basin/ }).click();
    assert.ok(
      await page
        .locator('.survey-key')
        .evaluate(
          (key) =>
            key.getBoundingClientRect().bottom <=
            key.parentElement.getBoundingClientRect().bottom + 1,
        ),
    );
    await page.locator('#launch').press('Enter');
    await hud.filter({ hasText: /Y \d+/ }).waitFor();

    await travel('Tahoe Keys Marina', 5784, 16061);
    const water = await page.evaluate(async () => {
      const { loadTahoeSurvey } = await import('/src/tahoe-terrain.js');
      const { sample, town } = await loadTahoeSurvey();
      const dock = town.column(5784, 16061, sample(5784, 16061));
      return {
        dock: dock.building?.top,
        water: dock.waterLevel,
        depth: town.waterfront.waterDepth(5784, 16061),
      };
    });
    assert.ok(water.dock > water.water && water.depth > 0);
    await still('voxelia-keys-marina');

    await travel('Heavenly Village', 10902, 13572);
    await still('voxelia-heavenly-village');

    await travel('Lakeview Commons', 8011, 15015);
    await still('voxelia-lakeview-commons');

    await travel('South Lake Tahoe · The Y', 5710, 18580);
    await page.keyboard.down('s');
    try {
      await mode.filter({ hasText: 'Drive Touring sedan' }).waitFor();
    } finally {
      await page.keyboard.up('s');
    }
    await page.keyboard.press('g');
    await mode.filter({ hasText: 'W/S drive' }).waitFor();
    await page.keyboard.down('w');
    try {
      await page.waitForFunction(() => {
        const m = document.querySelector('#hud-position').textContent.match(/Z (\d+)/);
        return m && Number(m[1]) < 18577;
      });
    } finally {
      await page.keyboard.up('w');
    }
    await page.keyboard.press('g');
    await mode.filter({ hasText: 'W/S drive' }).waitFor({ state: 'hidden' });

    await page.keyboard.press('e');
    const palette = page.getByRole('dialog', { name: 'Material palette' });
    await palette.waitFor();
    for (const name of [
      'Compact hatchback',
      'Touring sedan',
      'Estate wagon',
      'Crew pickup',
      'Trail SUV',
      'Panel van',
      'Village shuttle',
    ])
      assert.equal(
        await palette.getByRole('button', { name: 'Equip ' + name, exact: true }).count(),
        1,
      );
    await palette
      .getByRole('button', { name: 'Equip Village shuttle', exact: true })
      .press('Enter');
    await page.keyboard.press('e');
    await page.locator('#hud-material').filter({ hasText: 'Village shuttle' }).waitFor();

    assert.deepEqual(errors, []);
    console.log(
      'Passed South Lake Tahoe atlas travel, canal landing, Heavenly Village, Lakeview Commons, driving a parked sedan and equipping a town shuttle.',
    );
  } catch (error) {
    const state = await page.evaluate(() => ({
      hud: document.querySelector('#hud-position')?.textContent,
      mode: document.querySelector('#hud-mode')?.textContent,
      notice: document.querySelector('#notice')?.textContent,
      dialog: document.querySelector('dialog[open] h2')?.textContent,
    }));
    throw new Error(error.message + '\n' + JSON.stringify({ ...state, errors }), { cause: error });
  } finally {
    await context.close();
  }
}
